// 自动记忆测试：验证提取/去重/重试/降级/模拟场景全流程。

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { AutoMemory, createAutoMemory } from "../src/autoMemory.js";
import { loadMemory } from "../src/memory.js";
import type { LLM, LLMContent, LLMResponse } from "../src/llm.js";

// ============================================================
// 工具函数
// ============================================================

function mockLLM(memoryText: string): LLM {
  return {
    model: "mock",
    async generate(): Promise<LLMResponse> {
      return { candidates: [{ content: { parts: [{ text: memoryText }] } }] };
    },
    async generateStream() {
      return asyncGen();
    },
  } as unknown as LLM;
}

/** 创建会失败指定次数的 mock LLM。 */
function mockFailingLLM(failCount: number, finalText: string): LLM {
  let attempts = 0;
  return {
    model: "mock-failing",
    async generate(): Promise<LLMResponse> {
      attempts++;
      if (attempts <= failCount) {
        throw new Error(`模拟网络错误 #${attempts}`);
      }
      return { candidates: [{ content: { parts: [{ text: finalText }] } }] };
    },
    async generateStream() {
      return asyncGen();
    },
  } as unknown as LLM;
}

/** 创建始终失败的 mock LLM（触发降级）。 */
function mockAlwaysFailingLLM(): LLM {
  return {
    model: "mock-always-fail",
    async generate(): Promise<LLMResponse> {
      throw new Error("始终失败");
    },
    async generateStream() {
      return asyncGen();
    },
  } as unknown as LLM;
}

async function* asyncGen(): AsyncGenerator<LLMResponse> {
  yield { candidates: [{ content: { parts: [{ text: "" }] } }] };
}

function makeHistory(rounds: number): LLMContent[] {
  const h: LLMContent[] = [];
  for (let i = 0; i < rounds; i++) {
    h.push({ role: "user", parts: [{ text: `第 ${i + 1} 轮问题` }] });
    h.push({ role: "model", parts: [{ text: `第 ${i + 1} 轮回答` }] });
  }
  return h;
}

async function withTempDir<T>(fn: (dir: string, memFile: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "auto-memory-"));
  const memFile = path.join(dir, "memory.md");
  process.env.AGENT_MEMORY_FILE = memFile;
  try {
    return await fn(dir, memFile);
  } finally {
    delete process.env.AGENT_MEMORY_FILE;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

// ============================================================
// 基础功能测试
// ============================================================

test("AutoMemory: 对话轮数不足跳过", async () => {
  const am = new AutoMemory(mockLLM("不应被调用"));
  await am.extractAndSave(makeHistory(1), 1);
});

test("AutoMemory: 提取新记忆并保存", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const llm = mockLLM("- 用户偏好使用 TypeScript\n- 项目采用微服务架构");
    const am = new AutoMemory(llm);
    await am.extractAndSave(makeHistory(3), 3);

    const saved = await loadMemory();
    assert.ok(saved.includes("TypeScript"));
    assert.ok(saved.includes("微服务架构"));
  });
});

test("AutoMemory: 过滤无效内容", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const llm = mockLLM("- 暂无\n- 没有值得记录\n- 短\n- 这是有效信息");
    const am = new AutoMemory(llm);
    await am.extractAndSave(makeHistory(3), 3);

    const saved = await loadMemory();
    assert.ok(!saved.includes("暂无"));
    assert.ok(!saved.includes("没有值得记录"));
    assert.ok(!saved.includes("- 短\n"));
    assert.ok(saved.includes("这是有效信息"));
  });
});

test("AutoMemory: 去重已有记忆", async () => {
  await withTempDir(async (_dir, memFile) => {
    await fs.mkdir(path.dirname(memFile), { recursive: true });
    await fs.writeFile(memFile, "- (2026-07-01) 用户偏好使用 TypeScript\n", "utf-8");

    const llm = mockLLM("- 用户偏好使用 TypeScript\n- 新发现：用户喜欢简洁代码风格");
    const am = new AutoMemory(llm);
    await am.extractAndSave(makeHistory(3), 3);

    const saved = await loadMemory();
    const tsCount = (saved.match(/TypeScript/g) || []).length;
    assert.equal(tsCount, 1, "不应重复");
    assert.ok(saved.includes("简洁代码风格"));
  });
});

test("AutoMemory: 提取失败不影响主流程", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const llm = mockAlwaysFailingLLM();
    const am = new AutoMemory(llm);
    // 不应抛错
    await am.extractAndSave(makeHistory(3), 3);
  });
});

test("AutoMemory: disabled 时跳过", async () => {
  let called = false;
  const llm = {
    model: "mock",
    async generate() { called = true; return { candidates: [] }; },
    async generateStream() { return asyncGen(); },
  } as unknown as LLM;
  const am = new AutoMemory(llm, false);
  await am.extractAndSave(makeHistory(3), 3);
  assert.equal(called, false);
});

test("AutoMemory: 空提取结果不创建文件", async () => {
  await withTempDir(async (_dir, memFile) => {
    const am = new AutoMemory(mockLLM(""));
    await am.extractAndSave(makeHistory(3), 3);
    let exists = true;
    try { await fs.stat(memFile); } catch { exists = false; }
    assert.equal(exists, false);
  });
});

test("AutoMemory: 对话历史格式化包含工具调用", async () => {
  await withTempDir(async (_dir, _memFile) => {
    let capturedPrompt = "";
    const llm = {
      model: "mock",
      async generate(_contents: LLMContent[]) {
        capturedPrompt = _contents[0]?.parts?.[0]?.text ?? "";
        return { candidates: [{ content: { parts: [{ text: "- 用户使用 React" }] } }] };
      },
      async generateStream() { return asyncGen(); },
    } as unknown as LLM;

    const am = new AutoMemory(llm);
    const history: LLMContent[] = [
      { role: "user", parts: [{ text: "读取文件" }] },
      { role: "model", parts: [{ functionCall: { name: "readFile", args: { path: "test.ts" } } }] },
      { role: "user", parts: [{ functionResponse: { name: "readFile", response: { output: "内容" } } }] },
      { role: "model", parts: [{ text: "已读取" }] },
    ];
    await am.extractAndSave(history, 3);
    assert.ok(capturedPrompt.includes("readFile"));
    assert.ok(capturedPrompt.includes("test.ts"));
    assert.ok(capturedPrompt.includes("内容"));
  });
});

// ============================================================
// 重试机制测试
// ============================================================

test("AutoMemory: 第1次失败，第2次成功", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const llm = mockFailingLLM(1, "- 重试后成功提取的记忆");
    const am = new AutoMemory(llm);
    await am.extractAndSave(makeHistory(3), 3);

    const saved = await loadMemory();
    assert.ok(saved.includes("重试后成功提取"), "重试后应成功提取");
  });
});

test("AutoMemory: 第2次失败，第3次成功", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const llm = mockFailingLLM(2, "- 多次重试后成功");
    const am = new AutoMemory(llm);
    await am.extractAndSave(makeHistory(3), 3);

    const saved = await loadMemory();
    assert.ok(saved.includes("多次重试后成功"));
  });
});

test("AutoMemory: 3次全部失败触发降级", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const llm = mockFailingLLM(3, "不应被调用");
    const am = new AutoMemory(llm);
    // 对话中没有降级触发词，降级也为空 → 不抛错
    await am.extractAndSave(makeHistory(3), 3);
  });
});

// ============================================================
// 降级提取测试
// ============================================================

test("AutoMemory: 降级提取用户明确说'记住'的内容", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const llm = mockAlwaysFailingLLM();
    const am = new AutoMemory(llm);
    const history: LLMContent[] = [
      { role: "user", parts: [{ text: "记住：我偏好使用 React + TypeScript" }] },
      { role: "model", parts: [{ text: "好的，已记住" }] },
      { role: "user", parts: [{ text: "约定：所有组件用 PascalCase 命名" }] },
      { role: "model", parts: [{ text: "明白了" }] },
      { role: "user", parts: [{ text: "再帮我创建个登录页" }] },
      { role: "model", parts: [{ text: "已创建登录页" }] },
    ];
    await am.extractAndSave(history, 3);

    const saved = await loadMemory();
    assert.ok(saved.includes("React"), "应提取 React 偏好");
    assert.ok(saved.includes("TypeScript"), "应提取 TypeScript 偏好");
    assert.ok(saved.includes("PascalCase"), "应提取 PascalCase 约定");
  });
});

test("AutoMemory: 降级提取用户'偏好使用'的内容", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const llm = mockAlwaysFailingLLM();
    const am = new AutoMemory(llm);
    const history: LLMContent[] = [
      { role: "user", parts: [{ text: "我偏好使用 SQLite 而非 PostgreSQL" }] },
      { role: "model", parts: [{ text: "好的" }] },
      { role: "user", parts: [{ text: "决定：使用 monorepo 架构" }] },
      { role: "model", parts: [{ text: "收到" }] },
      { role: "user", parts: [{ text: "创建数据库" }] },
      { role: "model", parts: [{ text: "已创建" }] },
    ];
    await am.extractAndSave(history, 3);

    const saved = await loadMemory();
    assert.ok(saved.includes("SQLite"), "应提取 SQLite 偏好");
    assert.ok(saved.includes("monorepo"), "应提取 monorepo 决策");
  });
});

test("AutoMemory: 降级无匹配内容为空", async () => {
  await withTempDir(async (_dir, memFile) => {
    const llm = mockAlwaysFailingLLM();
    const am = new AutoMemory(llm);
    // 对话中无任何降级触发词
    const history = makeHistory(3);
    await am.extractAndSave(history, 3);

    let exists = true;
    try { await fs.stat(memFile); } catch { exists = false; }
    assert.equal(exists, false, "无匹配内容不应创建文件");
  });
});

// ============================================================
// 模拟对话场景：端到端测试
// ============================================================

test("模拟场景：完整开发对话 → 验证记忆提取全流程", async () => {
  await withTempDir(async (_dir, _memFile) => {
    const fr = (name: string, id: string, output: string): LLMContent => ({
      role: "user",
      parts: [{ functionResponse: { name, id, response: { ok: true, output } } }],
    });

    // 模拟一段真实的 Agent 开发对话
    const history: LLMContent[] = [
      // 第1轮：用户表达偏好
      {
        role: "user",
        parts: [{ text: "帮我创建一个用户管理系统，记住：我偏好使用 React + TypeScript，后端用 Go 写 API" }],
      },
      {
        role: "model",
        parts: [{ text: "好的，我会使用 React + TypeScript 前端和 Go 后端来构建用户管理系统。" }],
      },
      {
        role: "model",
        parts: [{ functionCall: { name: "updatePlan", args: { todos: [{ content: "创建前端项目", status: "pending" }] } } }],
      },
      { role: "user", parts: [{ functionResponse: { name: "updatePlan", response: { ok: true, output: "计划已更新" } } }] },

      // 第2轮：用户指定约定
      {
        role: "user",
        parts: [{ text: "约定：所有 API 路由用 /api/v1/ 前缀，返回值统一用 { code: 0, data: ... } 格式" }],
      },
      {
        role: "model",
        parts: [{ text: "明白了，API 路由统一使用 /api/v1/ 前缀，响应格式为 { code: 0, data: ... }。" }],
      },
      {
        role: "model",
        parts: [{ functionCall: {
          name: "writeFile",
          args: { path: "routes/user.go", content: "package routes\n..." },
        } }],
      },
      fr("writeFile", "call_1", "文件已创建"),
      fr("writeFile", "call_2", "文件已创建"),

      // 第3轮：用户做出决策
      {
        role: "user",
        parts: [{ text: "决定：用 SQLite 做数据库（本地开发方便），ORM 用 GORM，不要用原生 SQL" }],
      },
      {
        role: "model",
        parts: [{ text: "好的，使用 SQLite + GORM，避免手写 SQL。" }],
      },
      {
        role: "model",
        parts: [{ functionCall: { name: "writeFile", args: { path: "models/user.go", content: "package models\n..." } } }],
      },
      fr("writeFile", "call_3", "文件已创建"),

      // 第4轮：用户表达习惯
      {
        role: "user",
        parts: [{ text: "偏好使用中文注释，代码中用中文写 docstring" }],
      },
      {
        role: "model",
        parts: [{ text: "已创建用户模型，使用中文注释，后续代码都会遵循这个习惯。" }],
      },
    ];

    // 模拟 LLM 返回的提取结果
    const llm = mockLLM(
      "- 用户偏好使用 React + TypeScript 做前端开发\n" +
      "- 后端使用 Go 语言编写 API\n" +
      "- API 路由统一使用 /api/v1/ 前缀\n" +
      "- 响应格式统一为 { code: 0, data: ... }\n" +
      "- 使用 SQLite 作为本地数据库\n" +
      "- ORM 选用 GORM，避免手写 SQL\n" +
      "- 代码注释和文档使用中文\n",
    );

    const am = new AutoMemory(llm);
    await am.extractAndSave(history, 4);

    const saved = await loadMemory();

    // 验证所有关键记忆都被提取
    assert.ok(saved.includes("React"), "应提取 React 偏好");
    assert.ok(saved.includes("TypeScript"), "应提取 TypeScript 偏好");
    assert.ok(saved.includes("Go"), "应提取 Go 后端偏好");
    assert.ok(saved.includes("/api/v1/"), "应提取 API 前缀约定");
    assert.ok(saved.includes("SQLite"), "应提取 SQLite 决策");
    assert.ok(saved.includes("GORM"), "应提取 GORM 决策");
    assert.ok(saved.includes("中文") || saved.includes("注释"), "应提取中文注释习惯");

    // 验证记忆文件格式正确
    const lines = saved.split("\n").filter(Boolean);
    for (const line of lines) {
      assert.ok(line.startsWith("- ("), `每行应以日期开头: ${line}`);
      assert.ok(line.includes(") "), `日期后应有 ")" 和后缀: ${line}`);
    }

    console.log("模拟场景记忆提取结果:\n" + saved);
  });
});

// ============================================================
// 去重精确性测试
// ============================================================

test("AutoMemory: 语义相似去重", async () => {
  await withTempDir(async (_dir, memFile) => {
    await fs.mkdir(path.dirname(memFile), { recursive: true });
    await fs.writeFile(memFile, "- (2026-07-01) 用户偏好使用 React 和 TypeScript\n", "utf-8");

    // 新记忆语义相同但表述不同
    const llm = mockLLM("- 用户喜欢用 React 和 TypeScript 开发\n- 新发现：用户喜欢简洁代码");
    const am = new AutoMemory(llm);
    await am.extractAndSave(makeHistory(3), 3);

    const saved = await loadMemory();
    const reactCount = (saved.match(/React/g) || []).length;
    assert.equal(reactCount, 1, "React 偏好不应重复出现");
    assert.ok(saved.includes("简洁代码"), "新记忆应被保留");
  });
});

// ============================================================
// createAutoMemory 工厂函数测试
// ============================================================

test("createAutoMemory: 创建实例", () => {
  const llm = mockLLM("");
  const am = createAutoMemory(llm);
  assert.ok(am instanceof AutoMemory);
});

test("createAutoMemory: 禁用参数", () => {
  const am = createAutoMemory(mockLLM(""), false);
  assert.ok(am instanceof AutoMemory);
});
test("autoMemory writes to the project file when getFile returns one (per-project)", async () => {
  const { createAutoMemory } = await import("../src/autoMemory.js");
  const { loadMemory } = await import("../src/memory.js");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "am-proj-"));
  const projFile = path.join(dir, "proj.md");
  const globalFile = path.join(dir, "global.md");
  process.env.AGENT_MEMORY_FILE = globalFile; // 全局兜底文件
  try {
    // 假 LLM：提取出一条记忆
    const llm = {
      model: "m",
      async generateStream() { return (async function* () {})(); },
      async generate() { return { candidates: [{ content: { parts: [{ text: "- 用户偏好 TypeScript" }] } }] }; },
    } as unknown as import("../src/llm.js").LLM;
    const am = createAutoMemory(llm, true, () => projFile); // 指向项目文件
    const history = [
      { role: "user" as const, parts: [{ text: "以后都用 TypeScript" }] },
      { role: "model" as const, parts: [{ text: "好的" }] },
      { role: "user" as const, parts: [{ text: "继续" }] },
      { role: "model" as const, parts: [{ text: "完成" }] },
    ];
    await am.extractAndSave(history, 2);
    const proj = await loadMemory(projFile);
    const glob = await loadMemory(globalFile);
    assert.ok(proj.includes("TypeScript"), "自动记忆应写进项目文件");
    assert.ok(!glob.includes("TypeScript"), "不应漏进全局文件");
  } finally {
    delete process.env.AGENT_MEMORY_FILE;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

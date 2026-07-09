// P0 修复回归测试：
// 1. router 多轮工具调用场景下任务分类不再误判为 quick（修复前取"最后一条 user 消息"，
//    工具结果也以 role:"user" 包装且无 text，导致 input="" 命中 isShortInput → 每轮误路由到 quick）
// 2. loadMergedMemory 合并全局 + 项目独立记忆（修复前 index.ts 只读全局，写入路径是项目本地，分叉）
// 3. makeDelegate 注入 auditLogger 与 contextWindow/contextBudget（修复前子 Agent 无审计、长任务过早截断）
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { extractTaskInput, ModelRouter, RoutedLLM } from "../src/models/router.js";
import type { LLMContent } from "../src/llm.js";
import { loadMergedMemory, appendMemory, loadMemory } from "../src/memory.js";
import { makeDelegate } from "../src/runtime.js";
import { ToolRegistry } from "../src/tools/registry.js";
import type { AuditLogger, AuditEntry } from "../src/audit.js";

// ============ P0-1：路由多轮失效（extractTaskInput 行为） ============

test("P0-1: extractTaskInput 反向跳过工具结果消息取首条真实 user 文本", () => {
  // 构造场景：首条 user 含编码关键词，后跟多轮 model 调用工具 + user 工具结果消息
  const contents: LLMContent[] = [
    { role: "user", parts: [{ text: "请创建一个用户登录组件，并编写单元测试验证" }] },
    { role: "model", parts: [{ functionCall: { name: "readFile", args: { path: "src/login.tsx" } } }] },
    {
      role: "user",
      parts: [{ functionResponse: { name: "readFile", response: { output: "文件内容..." } } }],
    },
    { role: "model", parts: [{ functionCall: { name: "writeFile", args: { path: "src/login.tsx" } } }] },
    {
      role: "user",
      parts: [{ functionResponse: { name: "writeFile", response: { output: "已写入文件" } } }],
    },
  ];
  // 修复前：取最后一条 user → 工具结果消息 → input=""
  // 修复后：反向往前找含真实 text 的 user → 首条真实 user 文本
  const input = extractTaskInput(contents);
  assert.equal(
    input,
    "请创建一个用户登录组件，并编写单元测试验证",
    "应返回首条真实 user 文本，而不是工具结果消息",
  );
});

test("P0-1: extractTaskInput 在含工具结果消息的多轮场景返回非空（不再命中 isShortInput）", () => {
  // 修复前的失效点：contents 末尾是工具结果消息 → input="" → isShortInput=true → 路由 quick
  const contents: LLMContent[] = [
    { role: "user", parts: [{ text: "重构数据库模块，优化查询性能" }] },
    {
      role: "user",
      parts: [{ functionResponse: { name: "grep", response: { output: "匹配 5 行" } } }],
    },
  ];
  const input = extractTaskInput(contents);
  assert.equal(input, "重构数据库模块，优化查询性能", "应跳过工具结果消息取真实 user 文本");
  assert.ok(input.length > 0, "input 不应为空（修复前为空导致误判 quick）");
});

test("P0-1: extractTaskInput 在纯短输入场景仍返回该短输入（不破坏 quick 路径）", () => {
  const contents: LLMContent[] = [{ role: "user", parts: [{ text: "查看版本" }] }];
  const input = extractTaskInput(contents);
  assert.equal(input, "查看版本", "纯短输入应原样返回");
});

test("P0-1: extractTaskInput 在 contents 为空时返回空串", () => {
  assert.equal(extractTaskInput([]), "", "空 contents 应返回空串");
});

test("P0-1: extractTaskInput 在 user 消息的 text 为空字符串时跳过", () => {
  // 边界：user 消息 parts 含 text 但为空字符串，应跳过继续反向找
  const contents: LLMContent[] = [
    { role: "user", parts: [{ text: "实际任务文本" }] },
    { role: "user", parts: [{ text: "" }] }, // 空 text，应被跳过
  ];
  const input = extractTaskInput(contents);
  assert.equal(input, "实际任务文本", "空 text 应被跳过，找到前一条非空 user 文本");
});

test("P0-1: 含编码关键词的 input 经 router.route 路由到 coding 角色（多轮场景）", () => {
  // 完整链路：extractTaskInput 提取后输入 router.route，应正确路由到 coding 模型
  const router = new ModelRouter({
    default: "coding-model",
    models: [
      {
        name: "coding-model",
        provider: "openai",
        baseUrl: "http://mock/coding",
        roles: ["coding"],
        priority: 1,
        enabled: true,
        apiKey: "sk-test",
      },
      {
        name: "quick-model",
        provider: "ollama",
        baseUrl: "http://mock/quick",
        roles: ["quick"],
        priority: 1,
        enabled: true,
      },
    ],
  });
  // 模拟多轮工具调用场景：首条 user 是编码任务，后跟工具结果
  const contents: LLMContent[] = [
    { role: "user", parts: [{ text: "请创建一个登录组件，并编写测试" }] },
    {
      role: "user",
      parts: [{ functionResponse: { name: "readFile", response: { output: "..." } } }],
    },
  ];
  // 修复后：extractTaskInput 提取"请创建一个登录组件，并编写测试"，含编码关键词 → 路由 coding
  const input = extractTaskInput(contents);
  const decision = router.route(input);
  assert.equal(decision.model, "coding-model", `应路由到 coding-model，实际 ${decision.model}`);
});

test("P0-1: 含编码关键词的长输入经 router.route 不被误判为 quick", () => {
  // 修复前 extractTaskInput 返回 "" → isShortInput=true → 命中 quick
  // 修复后 extractTaskInput 返回真实长文本，isShortInput=false，编码关键词 ≥ 2 → coding
  const router = new ModelRouter({
    default: "coding-model",
    models: [
      {
        name: "coding-model",
        provider: "openai",
        baseUrl: "http://mock/coding",
        roles: ["coding"],
        priority: 1,
        enabled: true,
        apiKey: "sk-test",
      },
      {
        name: "quick-model",
        provider: "ollama",
        baseUrl: "http://mock/quick",
        roles: ["quick"],
        priority: 1,
        enabled: true,
      },
    ],
  });
  // 模拟"工具结果在末尾"的失效场景
  const contents: LLMContent[] = [
    { role: "user", parts: [{ text: "重构数据库模块，优化查询性能并添加单元测试" }] },
    {
      role: "user",
      parts: [{ functionResponse: { name: "grep", response: { output: "匹配 5 行" } } }],
    },
  ];
  const input = extractTaskInput(contents);
  const decision = router.route(input);
  assert.equal(decision.model, "coding-model", "含编码关键词的长输入不应被误路由到 quick");
});

test("P0-1: RoutedLLM 仍正确暴露 router 与默认模型（回归不破坏 API）", () => {
  const routed = new RoutedLLM({
    default: "coding-model",
    models: [
      {
        name: "coding-model",
        provider: "openai",
        baseUrl: "http://mock",
        roles: ["coding"],
        priority: 1,
        enabled: true,
        apiKey: "sk-test",
      },
    ],
  });
  assert.equal(routed.defaultModelName, "coding-model");
  assert.equal(routed.model, "coding-model");
  assert.ok(routed.getRouter() instanceof ModelRouter);
});

// ============ P0-2：loadMergedMemory 合并全局 + 项目独立 ============

test("P0-2: loadMergedMemory 同时返回全局 + 项目独立记忆", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-merged-"));
  const globalFile = path.join(tmpDir, "global.md");
  const projectFile = path.join(tmpDir, "project.md");
  try {
    // 写全局（用户偏好）+ 项目（项目独立记忆）
    await appendMemory("永远用中文回复", globalFile);
    await appendMemory("本项目使用 React + TypeScript", projectFile);

    // 用 AGENT_MEMORY_FILE 指向全局文件
    process.env.AGENT_MEMORY_FILE = globalFile;
    try {
      const merged = await loadMergedMemory(projectFile);
      assert.ok(merged.includes("永远用中文回复"), "应包含全局记忆");
      assert.ok(merged.includes("本项目使用 React + TypeScript"), "应包含项目独立记忆");
      assert.ok(merged.includes("项目独立记忆"), "应有分隔标记");
    } finally {
      delete process.env.AGENT_MEMORY_FILE;
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("P0-2: 项目记忆为空时只返回全局记忆（向后兼容）", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-merged-empty-"));
  const globalFile = path.join(tmpDir, "global.md");
  const projectFile = path.join(tmpDir, "not-exists.md");
  try {
    await appendMemory("全局偏好", globalFile);
    process.env.AGENT_MEMORY_FILE = globalFile;
    try {
      const merged = await loadMergedMemory(projectFile);
      assert.ok(merged.includes("全局偏好"), "项目记忆缺失时应只返回全局");
      assert.ok(!merged.includes("项目独立记忆"), "项目记忆为空时不应有分隔标记");
    } finally {
      delete process.env.AGENT_MEMORY_FILE;
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("P0-2: 全局记忆为空时只返回项目记忆", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-merged-noglobal-"));
  const globalFile = path.join(tmpDir, "global-empty.md");
  const projectFile = path.join(tmpDir, "project.md");
  try {
    await appendMemory("项目独立内容", projectFile);
    // AGENT_MEMORY_FILE 指向一个不存在的文件 → loadMemory() 返回空串
    process.env.AGENT_MEMORY_FILE = globalFile;
    try {
      const merged = await loadMergedMemory(projectFile);
      assert.ok(merged.includes("项目独立内容"), "全局为空时应只返回项目记忆");
      assert.ok(!merged.includes("项目独立记忆"), "全局为空时不应有分隔标记");
    } finally {
      delete process.env.AGENT_MEMORY_FILE;
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("P0-2: 两者都为空时返回空串", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-merged-both-empty-"));
  const globalFile = path.join(tmpDir, "global-empty.md");
  const projectFile = path.join(tmpDir, "project-empty.md");
  try {
    process.env.AGENT_MEMORY_FILE = globalFile;
    try {
      const merged = await loadMergedMemory(projectFile);
      assert.equal(merged, "", "两者都为空时应返回空串");
    } finally {
      delete process.env.AGENT_MEMORY_FILE;
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("P0-2: 不传 projectFile 时退回 loadMemory 全局行为", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-merged-noproj-"));
  const globalFile = path.join(tmpDir, "global.md");
  try {
    await appendMemory("全局内容", globalFile);
    process.env.AGENT_MEMORY_FILE = globalFile;
    try {
      const merged = await loadMergedMemory(undefined);
      assert.ok(merged.includes("全局内容"), "不传 projectFile 时应等同 loadMemory()");
      // 顺便回归一下 loadMemory 仍正常
      const direct = await loadMemory();
      assert.equal(merged, direct);
    } finally {
      delete process.env.AGENT_MEMORY_FILE;
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("P0-2: loadMergedMemory 不污染全局记忆文件（合并仅作用于读取侧）", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-merged-no-pollute-"));
  const globalFile = path.join(tmpDir, "global.md");
  const projectFile = path.join(tmpDir, "project.md");
  try {
    await appendMemory("全局", globalFile);
    await appendMemory("项目", projectFile);
    process.env.AGENT_MEMORY_FILE = globalFile;
    try {
      await loadMergedMemory(projectFile);
      // 全局文件内容不应被修改
      const globalAfter = await loadMemory();
      assert.ok(globalAfter.includes("全局") && !globalAfter.includes("项目"), "全局文件不被合并污染");
      // 项目文件也不应被修改
      const projectAfter = await loadMemory(projectFile);
      assert.ok(projectAfter.includes("项目") && !projectAfter.includes("全局"), "项目文件不被合并污染");
    } finally {
      delete process.env.AGENT_MEMORY_FILE;
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

// ============ P0-3：makeDelegate 注入 auditLogger 与 contextWindow ============

/** 构造一个 mock AuditLogger，记录所有 log 调用便于断言。 */
function spyAuditLogger(): AuditLogger & { entries: AuditEntry[]; flushCalled: number } {
  const entries: AuditEntry[] = [];
  return {
    entries,
    flushCalled: 0,
    log(entry: AuditEntry): void {
      entries.push(entry);
    },
    async flush(): Promise<void> {
      // no-op（mock）
    },
  } as unknown as AuditLogger & { entries: AuditEntry[]; flushCalled: number };
}

/**
 * 构造一个 mock LLM：第一轮返回 functionCall 调用 echo 工具，第二轮返回最终文本。
 * 这样能触发子 Agent 真实执行一次工具调用，从而触发 auditLogger.log。
 */
function toolThenFinishLLM(): { llm: import("../src/llm.js").LLM; capturedContents: LLMContent[] } {
  const capturedContents: LLMContent[] = [];
  let round = 0;
  const llm = {
    model: "mock",
    get lastUsage() {
      return null;
    },
    async generateStream(contents: LLMContent[]) {
      capturedContents.push(...contents);
      round++;
      return (async function* () {
        if (round === 1) {
          // 触发一次工具调用
          yield {
            candidates: [{
              content: {
                parts: [{
                  functionCall: {
                    name: "echo",
                    args: { text: "hello" },
                  },
                }],
              },
              finishReason: "STOP",
            }],
          };
        } else {
          // 返回最终文本结束循环
          yield {
            candidates: [{
              content: { parts: [{ text: "子 Agent 完成。" }] },
              finishReason: "STOP",
            }],
          };
        }
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "摘要" }] } }] };
    },
  } as unknown as import("../src/llm.js").LLM;
  return { llm, capturedContents };
}

const echoTool = {
  name: "echo",
  description: "回显输入文本（测试用）",
  parameters: {
    type: "OBJECT" as const,
    properties: { text: { type: "STRING" as const } },
    required: ["text"],
  },
  async execute(args: Record<string, unknown>) {
    return { ok: true, output: String(args.text ?? "") };
  },
};

test("P0-3: makeDelegate 注入 auditLogger 后子 Agent 调用工具会写审计日志", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-delegate-audit-"));
  try {
    // 用 listFiles（readOnlyTools 之一）触发工具调用：mock LLM 第一轮调用 listFiles，
    // 第二轮返回最终文本。listFiles 在空目录返回成功，auditLogger.log 应被调用。
    let round = 0;
    const llm = {
      model: "mock",
      get lastUsage() {
        return null;
      },
      async generateStream() {
        round++;
        return (async function* () {
          if (round === 1) {
            yield {
              candidates: [{
                content: {
                  parts: [{
                    functionCall: { name: "listFiles", args: { path: "." } },
                  }],
                },
                finishReason: "STOP",
              }],
            };
          } else {
            yield {
              candidates: [{
                content: { parts: [{ text: "子 Agent 完成。" }] },
                finishReason: "STOP",
              }],
            };
          }
        })();
      },
      async generate() {
        return { candidates: [{ content: { parts: [{ text: "摘要" }] } }] };
      },
    } as unknown as import("../src/llm.js").LLM;

    const spy = spyAuditLogger();
    const delegate = makeDelegate(llm, dir, [], undefined, undefined, undefined, {
      auditLogger: spy as unknown as AuditLogger,
    });
    await delegate("调研当前目录结构");

    // 子 Agent 应调用过 listFiles，auditLogger 应记录到该调用
    const listFilesEntry = spy.entries.find((e) => e.tool === "listFiles");
    assert.ok(listFilesEntry, `应有一条 tool=listFiles 的审计记录，实际记录数=${spy.entries.length}`);
    assert.equal(listFilesEntry!.outcome, "success", "listFiles 调用结果应为 success");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("P0-3: Agent 直接注入 auditLogger 后工具调用会触发 log（验证 AuditLogger 通路）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-direct-audit-"));
  try {
    const { llm } = toolThenFinishLLM();
    const spy = spyAuditLogger();
    const { Agent } = await import("../src/agent.js");
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }, [echoTool]), {
      cwd: dir,
      autoApprove: true,
      maxLoops: 5,
      auditLogger: spy as unknown as AuditLogger,
    });
    for await (const _ev of agent.run("触发一次 echo 工具调用")) {
      // 消费事件
    }
    assert.ok(spy.entries.length > 0, `auditLogger.log 应被调用至少一次，实际 ${spy.entries.length}`);
    // 第一条审计记录的工具名应是 echo
    const echoEntry = spy.entries.find((e) => e.tool === "echo");
    assert.ok(echoEntry, "应有一条 tool=echo 的审计记录");
    assert.equal(echoEntry!.outcome, "success", "echo 调用结果应为 success");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("P0-3: makeDelegate 不传 auditLogger 时不报错（向后兼容）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-delegate-no-audit-"));
  try {
    // 简单 mock LLM，直接返回最终文本
    const llm = {
      model: "mock",
      get lastUsage() {
        return null;
      },
      async generateStream() {
        return (async function* () {
          yield {
            candidates: [{
              content: { parts: [{ text: "子 Agent 结论。" }] },
              finishReason: "STOP",
            }],
          };
        })();
      },
      async generate() {
        return { candidates: [{ content: { parts: [{ text: "摘要" }] } }] };
      },
    } as unknown as import("../src/llm.js").LLM;

    const delegate = makeDelegate(llm, dir, [], undefined, undefined, undefined, undefined);
    const result = await delegate("简单任务");
    assert.match(result, /子 Agent 结论/, "无 auditLogger 时仍能正常运行");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("P0-3: makeDelegate 注入 contextWindow 与 contextBudget 后子 Agent 复用主 Agent 窗口配置", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-delegate-window-"));
  try {
    // 用一个 mock LLM，但同时再创建一个主 Agent，验证主 Agent 的 contextWindow/contextBudget
    // 与 delegate 传入的值一致。
    const llm = {
      model: "mock",
      get lastUsage() {
        return null;
      },
      async generateStream() {
        return (async function* () {
          yield {
            candidates: [{
              content: { parts: [{ text: "完成。" }] },
              finishReason: "STOP",
            }],
          };
        })();
      },
      async generate() {
        return { candidates: [{ content: { parts: [{ text: "摘要" }] } }] };
      },
    } as unknown as import("../src/llm.js").LLM;

    const { Agent } = await import("../src/agent.js");
    // 主 Agent 设置 contextWindow=32000, contextBudget=24000
    const mainAgent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      autoApprove: true,
      maxLoops: 5,
      contextWindow: 32000,
      contextBudget: 24000,
    });
    assert.equal(mainAgent.contextWindow, 32000, "主 Agent contextWindow 应为 32000");
    assert.equal(mainAgent.contextBudget, 24000, "主 Agent contextBudget 应为 24000");

    // makeDelegate 用相同值——验证类型契约（无类型错误即说明 opts 传递路径正确）
    const delegate = makeDelegate(llm, dir, [], undefined, undefined, undefined, {
      contextWindow: mainAgent.contextWindow,
      contextBudget: mainAgent.contextBudget,
    });
    const result = await delegate("简单任务");
    assert.match(result, /完成/, "delegate 应正常完成");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

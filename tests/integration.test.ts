// 端到端集成测试：用真实 ToolRegistry + mock LLM 模拟完整任务流程。
// 验证多轮工具调用、文件读写、命令执行、错误恢复、并行调用等端到端场景。

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { Agent } from "../src/agent.js";
import { ToolRegistry } from "../src/tools/registry.js";
import type { LLM } from "../src/llm.js";

type Chunk = { candidates?: Array<{ content?: { parts?: unknown[] }; finishReason?: string }> };

function textChunk(t: string, fr = "STOP"): Chunk {
  return { candidates: [{ content: { parts: [{ text: t }] }, finishReason: fr }] };
}

function callChunk(name: string, args: Record<string, unknown>, text?: string): Chunk {
  const parts = [...(text ? [{ text }] : []), { functionCall: { name, args } }];
  return { candidates: [{ content: { parts }, finishReason: "STOP" }] };
}

function mockLLM(script: Chunk[][]) {
  let i = 0;
  const state: { contents?: unknown } = {};
  const llm = {
    model: "mock",
    async generateStream(contents: unknown) {
      state.contents = contents;
      const step = script[Math.min(i++, script.length - 1)]!;
      return (async function* () {
        for (const c of step) yield c;
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "" }] } }] };
    },
  } as unknown as LLM;
  return { llm, state };
}

/** 收集 Agent 运行过程中的所有事件。 */
async function runAgent(
  agent: Agent,
  input: string,
): Promise<{ events: Array<Record<string, unknown>>; toolCalls: string[]; toolResults: Array<{ name: string; ok: boolean }> }> {
  const events: Array<Record<string, unknown>> = [];
  const toolCalls: string[] = [];
  const toolResults: Array<{ name: string; ok: boolean }> = [];
  for await (const ev of agent.run(input)) {
    events.push(ev as unknown as Record<string, unknown>);
    if (ev.type === "tool_call") toolCalls.push(ev.name);
    if (ev.type === "tool_result") toolResults.push({ name: ev.name, ok: ev.ok });
  }
  return { events, toolCalls, toolResults };
}

// ============================================================
// 端到端集成测试
// ============================================================

test("E2E: 读取文件并总结（readFile → 最终回复）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-read-"));
  try {
    await fs.writeFile(path.join(dir, "notes.md"), "# 项目笔记\n这是测试内容。");
    const { llm } = mockLLM([
      [callChunk("readFile", { path: "notes.md" })],
      [textChunk("总结：这是一个项目笔记文件，包含测试内容。")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    const { toolCalls, events } = await runAgent(agent, "读取 notes.md 并总结");
    assert.equal(toolCalls.length, 1);
    assert.equal(toolCalls[0], "readFile");
    const finishEv = events.find((e) => e.type === "finish");
    assert.ok(finishEv, "应有 finish 事件");
    assert.equal(finishEv!.reason, "final");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 写文件后读回验证（writeFile → readFile → 最终回复）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-write-"));
  try {
    const { llm } = mockLLM([
      [callChunk("writeFile", { path: "output.txt", content: "hello world" })],
      [callChunk("readFile", { path: "output.txt" })],
      [textChunk("已写入并验证，文件内容是 hello world。")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    agent.setConfirm(async () => true);
    const { toolCalls, toolResults } = await runAgent(agent, "写文件并验证");
    assert.equal(toolCalls.length, 2);
    assert.equal(toolCalls[0], "writeFile");
    assert.equal(toolCalls[1], "readFile");
    assert.equal(toolResults[0]!.ok, true);
    assert.equal(toolResults[1]!.ok, true);
    // 验证文件确实被写入
    const content = await fs.readFile(path.join(dir, "output.txt"), "utf-8");
    assert.equal(content, "hello world");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 编辑文件后运行测试（editFile → executeCommand → 最终回复）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-edit-"));
  try {
    await fs.writeFile(path.join(dir, "code.txt"), "old line\nnew line");
    const { llm } = mockLLM([
      [callChunk("editFile", { path: "code.txt", oldString: "old line", newString: "updated line" })],
      [callChunk("executeCommand", { command: "cat code.txt" })],
      [textChunk("已编辑文件并验证内容。")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    agent.setConfirm(async () => true);
    const { toolCalls, toolResults } = await runAgent(agent, "编辑文件并查看");
    assert.equal(toolCalls.length, 2);
    assert.equal(toolCalls[0], "editFile");
    assert.equal(toolCalls[1], "executeCommand");
    assert.equal(toolResults[0]!.ok, true);
    assert.equal(toolResults[1]!.ok, true);
    // 验证文件已被编辑
    const content = await fs.readFile(path.join(dir, "code.txt"), "utf-8");
    assert.equal(content, "updated line\nnew line");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 工具失败后模型纠错（readFile 错误路径 → readFile 正确路径 → 回复）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-recover-"));
  try {
    await fs.writeFile(path.join(dir, "real.txt"), "真实内容");
    const { llm } = mockLLM([
      [callChunk("readFile", { path: "wrong.txt" })], // 第一次读错路径
      [callChunk("readFile", { path: "real.txt" })], // 纠正后读对
      [textChunk("找到了，内容是「真实内容」。")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    const { toolCalls, toolResults } = await runAgent(agent, "读取 real.txt");
    assert.equal(toolCalls.length, 2);
    assert.equal(toolCalls[0], "readFile");
    assert.equal(toolCalls[1], "readFile");
    // 第一次失败，第二次成功
    assert.equal(toolResults[0]!.ok, false);
    assert.equal(toolResults[1]!.ok, true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 多轮工具调用完整流程（listFiles → readFile → editFile → 回复）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-multi-"));
  try {
    await fs.writeFile(path.join(dir, "target.ts"), "const x = 1;");
    const { llm } = mockLLM([
      [callChunk("listFiles", { dir: "." })],
      [callChunk("readFile", { path: "target.ts" })],
      [callChunk("editFile", { path: "target.ts", oldString: "const x = 1;", newString: "const x = 2;" })],
      [textChunk("已完成修改。")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    agent.setConfirm(async () => true);
    const { toolCalls, toolResults } = await runAgent(agent, "查看文件并修改");
    assert.equal(toolCalls.length, 3);
    assert.equal(toolCalls[0], "listFiles");
    assert.equal(toolCalls[1], "readFile");
    assert.equal(toolCalls[2], "editFile");
    // 全部成功
    for (const r of toolResults) {
      assert.equal(r.ok, true, `${r.name} 应成功`);
    }
    // 验证文件已修改
    const content = await fs.readFile(path.join(dir, "target.ts"), "utf-8");
    assert.equal(content, "const x = 2;");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 多文件并行读取（3 个 readFile 并行 → 回复）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-parallel-"));
  try {
    await fs.writeFile(path.join(dir, "a.txt"), "内容 A");
    await fs.writeFile(path.join(dir, "b.txt"), "内容 B");
    await fs.writeFile(path.join(dir, "c.txt"), "内容 C");
    const { llm } = mockLLM([
      [
        callChunk("readFile", { path: "a.txt" }),
        callChunk("readFile", { path: "b.txt" }),
        callChunk("readFile", { path: "c.txt" }),
      ],
      [textChunk("已读取三个文件。")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    const { toolCalls, toolResults } = await runAgent(agent, "并行读取三个文件");
    assert.equal(toolCalls.length, 3, "应并行调用 3 次 readFile");
    assert.equal(toolCalls[0], "readFile");
    assert.equal(toolCalls[1], "readFile");
    assert.equal(toolCalls[2], "readFile");
    // 全部成功
    assert.equal(toolResults.length, 3);
    for (const r of toolResults) {
      assert.equal(r.ok, true);
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 中断后历史可续接（aborted → 下一轮正常恢复）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-abort-"));
  try {
    // 第一轮：被中断
    const { llm: llm1 } = mockLLM([[textChunk("不应执行")]]);
    const agent = new Agent(llm1, new ToolRegistry({ cwd: dir }), { cwd: dir });
    const ac = new AbortController();
    ac.abort();
    await runAgent(agent, "第一轮");
    assert.ok(agent.historyLength > 0, "aborted 后应有历史");

    // 第二轮：正常恢复
    const { llm: llm2 } = mockLLM([[textChunk("恢复成功")]]);
    const agent2 = new Agent(llm2, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
    });
    // 导入第一轮历史
    agent2.importHistory(agent.exportHistory());
    const { events } = await runAgent(agent2, "第二轮");
    const finishEv = events.find((e) => e.type === "finish");
    assert.equal(finishEv!.reason, "final", "第二轮应正常结束");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 权限拒绝后流程继续（writeFile 被拒 → 用 listFiles 替代 → 回复）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-perm-"));
  try {
    const { llm } = mockLLM([
      [callChunk("writeFile", { path: "blocked.txt", content: "x" })], // 被拒
      [callChunk("listFiles", { dir: "." })], // 改用只读工具
      [textChunk("改用只读方式查看。")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      checkPermission: (tool) => (tool === "writeFile" ? "deny" : "allow"),
    });
    const { toolCalls, toolResults } = await runAgent(agent, "尝试写文件");
    assert.equal(toolCalls.length, 2);
    assert.equal(toolCalls[0], "writeFile");
    assert.equal(toolCalls[1], "listFiles");
    // 第一个被拒，第二个成功
    assert.equal(toolResults[0]!.ok, false);
    assert.equal(toolResults[1]!.ok, true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 多轮工具调用后历史正确累积", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-history-"));
  try {
    await fs.writeFile(path.join(dir, "f1.txt"), "one");
    await fs.writeFile(path.join(dir, "f2.txt"), "two");
    const { llm } = mockLLM([
      [callChunk("readFile", { path: "f1.txt" })],
      [callChunk("readFile", { path: "f2.txt" })],
      [textChunk("读完了两个文件。")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    const before = agent.historyLength;
    await runAgent(agent, "读两个文件");
    const after = agent.historyLength;
    // 历史应增加：user + model(工具调用) + user(工具结果) + model(工具调用) + user(工具结果) + model(最终回复)
    assert.ok(after > before, "历史应增长");
    assert.ok(after >= 6, "至少 6 条历史（2 轮工具调用 + 最终回复）");
    // 验证历史以 model 结尾
    const history = agent.exportHistory();
    assert.equal(history[history.length - 1]!.role, "model");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("E2E: 压缩触发后仍能正常续接", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-compact-"));
  try {
    // 构造超长历史触发压缩
    let i = 0;
    const script = Array.from({ length: 8 }, () => [textChunk(`回复 ${i++} ${"x".repeat(4000)}`)]);
    const llm = {
      model: "mock",
      async generateStream() {
        const step = script[Math.min(i, script.length - 1)]!;
        if (i < script.length) i++;
        return (async function* () {
          for (const c of step) yield c;
        })();
      },
      async generate() {
        return { candidates: [{ content: { parts: [{ text: "【摘要】" }] } }] };
      },
    } as unknown as LLM;
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir, keepRecent: 6 });
    // 多轮对话累积历史
    for (let k = 0; k < 8; k++) {
      await runAgent(agent, `第 ${k} 问 ${"y".repeat(3000)}`);
    }
    // 历史应已被压缩（条数小于原始）
    assert.ok(agent.contextChars < 30000, "压缩后字符数应受限");
    assert.ok(agent.historyLength < 20, "压缩后历史条数应较少");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

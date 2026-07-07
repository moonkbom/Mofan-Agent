import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { Agent } from "../src/agent.js";
import { ToolRegistry } from "../src/tools/registry.js";
import type { LLM } from "../src/llm.js";
import type { Tool, ToolResult } from "../src/tools/types.js";

type Chunk = { candidates?: Array<{ content?: { parts?: unknown[] }; finishReason?: string }> };

function textChunk(t: string): Chunk {
  return { candidates: [{ content: { parts: [{ text: t }] }, finishReason: "STOP" }] };
}
function callChunk(name: string, args: Record<string, unknown>, text?: string): Chunk {
  const parts = [...(text ? [{ text }] : []), { functionCall: { name, args } }];
  return { candidates: [{ content: { parts }, finishReason: "STOP" }] };
}

function mockLLM(script: Chunk[][]) {
  let i = 0;
  const state: { system?: string; contents?: unknown } = {};
  const llm = {
    model: "mock",
    async generateStream(contents: unknown, _d: unknown, sys?: string) {
      state.system = sys;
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

test("approval denial skips a mutating tool", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-appr-"));
  try {
    const f = path.join(dir, "t.txt");
    await fs.writeFile(f, "keep");
    const { llm } = mockLLM([
      [callChunk("writeFile", { path: "t.txt", content: "changed" })],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    agent.setConfirm(async () => false);
    for await (const _ of agent.run("改文件")) {
      /* drain */
    }
    assert.equal(await fs.readFile(f, "utf-8"), "keep");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("approval accept applies the tool", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-appr2-"));
  try {
    const { llm } = mockLLM([
      [callChunk("writeFile", { path: "t.txt", content: "hello" })],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    agent.setConfirm(async () => true);
    for await (const _ of agent.run("写文件")) {
      /* drain */
    }
    assert.equal(await fs.readFile(path.join(dir, "t.txt"), "utf-8"), "hello");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("checkPermission deny blocks a mutating tool", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-perm-deny-"));
  try {
    const f = path.join(dir, "t.txt");
    await fs.writeFile(f, "keep");
    const { llm } = mockLLM([
      [callChunk("writeFile", { path: "t.txt", content: "changed" })],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      checkPermission: () => "deny",
    });
    for await (const _ of agent.run("改文件")) {
      /* drain */
    }
    assert.equal(await fs.readFile(f, "utf-8"), "keep");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("checkPermission allow bypasses the confirm prompt", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-perm-allow-"));
  try {
    const { llm } = mockLLM([
      [callChunk("writeFile", { path: "t.txt", content: "hello" })],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      checkPermission: () => "allow",
    });
    agent.setConfirm(async () => false); // 会拒绝，但 allow 规则应绕过确认
    for await (const _ of agent.run("写文件")) {
      /* drain */
    }
    assert.equal(await fs.readFile(path.join(dir, "t.txt"), "utf-8"), "hello");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("memory is injected into the system prompt", async () => {
  const { llm, state } = mockLLM([[textChunk("ok")]]);
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), {
    cwd: process.cwd(),
    memory: "偏好：一律用中文",
  });
  for await (const _ of agent.run("hi")) {
    /* drain */
  }
  assert.ok(state.system?.includes("偏好：一律用中文"));
});

test("run stops immediately when the abort signal is set", async () => {
  const { llm, state } = mockLLM([[textChunk("should-not-run")]]);
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  const ac = new AbortController();
  ac.abort();
  const events: string[] = [];
  for await (const ev of agent.run("hi", ac.signal)) {
    events.push(ev.type);
  }
  // 已中止：不应调用模型，直接产出 notice + finish(aborted)
  assert.equal(state.system, undefined);
  assert.ok(events.includes("finish"));
});

test("compact() summarizes older history into fewer entries", async () => {
  // 专用 mock：generate 返回摘要文本
  let i = 0;
  const script = [[textChunk("回复一")], [textChunk("回复二")], [textChunk("回复三")], [textChunk("回复四")], [textChunk("回复五")]];
  const llm = {
    model: "mock",
    async generateStream() {
      const step = script[Math.min(i++, script.length - 1)]!;
      return (async function* () {
        for (const c of step) yield c;
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "【摘要】" }] } }] };
    },
  } as unknown as LLM;
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd(), keepRecent: 6 });
  for (let k = 0; k < 5; k++) {
    for await (const _ of agent.run(`第 ${k} 问`)) {
      /* drain */
    }
  }
  const before = agent.historyLength;
  const r = await agent.compact();
  assert.equal(r.before, before);
  assert.ok(r.after < r.before, "压缩后应更少");
  assert.ok(r.after >= 2, "至少保留摘要对");
});

test("history carries across turns", async () => {
  const { llm, state } = mockLLM([[textChunk("first")], [textChunk("second")]]);
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  for await (const _ of agent.run("问题一")) {
    /* drain */
  }
  for await (const _ of agent.run("问题二")) {
    /* drain */
  }
  const s = JSON.stringify(state.contents);
  assert.ok(s.includes("问题一"));
  assert.ok(s.includes("问题二"));
});

// ============================================================
// S1-2: 历史增量 token 计数测试
// ============================================================

test("S1-2: clearHistory 后 contextChars 归零", async () => {
  const { llm } = mockLLM([[textChunk("hi")]]);
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  for await (const _ of agent.run("你好")) {
    /* drain */
  }
  assert.ok(agent.contextChars > 0, "run 后应有字符");
  agent.clearHistory();
  assert.equal(agent.contextChars, 0, "清空后应归零");
  assert.equal(agent.historyLength, 0);
});

test("S1-2: importHistory 后 contextChars 正确重算", async () => {
  const { llm } = mockLLM([[textChunk("hi")]]);
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  // 手工构造一段历史并导入
  const fakeHistory = [
    { role: "user" as const, parts: [{ text: "问题 A" }] },
    { role: "model" as const, parts: [{ text: "回答 A 比较长一些" }] },
  ];
  agent.importHistory(fakeHistory);
  // 期望字符数 ≈ "问题 A" + "回答 A 比较长一些" 的长度
  const expected = "问题 A".length + "回答 A 比较长一些".length;
  assert.equal(agent.contextChars, expected, "导入后应全量重算字符数");
});

test("S1-2: 多轮 run 后 contextChars 增量累加正确", async () => {
  const { llm } = mockLLM([[textChunk("回复一")], [textChunk("回复二")]]);
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  for await (const _ of agent.run("问题一")) {
    /* drain */
  }
  const charsAfter1 = agent.contextChars;
  for await (const _ of agent.run("问题二")) {
    /* drain */
  }
  const charsAfter2 = agent.contextChars;
  // 第二轮后字符数应大于第一轮（增量累加）
  assert.ok(charsAfter2 > charsAfter1, "多轮后字符数应递增");
  // 验证近似值：应包含两轮的 user+model 文本
  const expectedMin = "问题一".length + "回复一".length + "问题二".length + "回复二".length;
  assert.ok(charsAfter2 >= expectedMin, `字符数 ${charsAfter2} 应 >= ${expectedMin}`);
});

test("S1-2: compact 后 contextChars 正确更新（小于压缩前）", async () => {
  let i = 0;
  const script = Array.from({ length: 6 }, () => [textChunk(`回复 ${i++}`)]);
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
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd(), keepRecent: 6 });
  // 故意构造超长历史以触发压缩
  for (let k = 0; k < 6; k++) {
    const longText = "x".repeat(5000);
    for await (const _ of agent.run(`第 ${k} 问 ${longText}`)) {
      /* drain */
    }
  }
  const beforeCompact = agent.contextChars;
  const r = await agent.compact();
  const afterCompact = agent.contextChars;
  assert.ok(r.after < r.before, "压缩后条数应减少");
  assert.ok(afterCompact < beforeCompact, `压缩后字符数 ${afterCompact} 应小于压缩前 ${beforeCompact}`);
  assert.ok(afterCompact > 0, "压缩后仍应有字符（保留摘要+近期）");
});

// ============================================================
// S1-7: finishReason 透传测试
// ============================================================

test("S1-7: final 分支的 finish 事件携带 finishReason", async () => {
  // 模型返回带 finishReason 的响应
  const llm = {
    model: "mock",
    async generateStream() {
      return (async function* () {
        yield { candidates: [{ content: { parts: [{ text: "done" }] }, finishReason: "STOP" }] };
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "" }] } }] };
    },
  } as unknown as LLM;

  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  let capturedFinish: { reason: string; finishReason?: string } | null = null;
  for await (const ev of agent.run("hi")) {
    if (ev.type === "finish") {
      capturedFinish = { reason: ev.reason, finishReason: ev.finishReason };
    }
  }
  assert.ok(capturedFinish, "应有 finish 事件");
  assert.equal(capturedFinish!.reason, "final");
  assert.equal(capturedFinish!.finishReason, "STOP", "应透传 finishReason=STOP");
});

test("S1-7: 非 STOP finishReason（如 MAX_TOKENS）也透传", async () => {
  const llm = {
    model: "mock",
    async generateStream() {
      return (async function* () {
        yield { candidates: [{ content: { parts: [{ text: "截断" }] }, finishReason: "MAX_TOKENS" }] };
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "" }] } }] };
    },
  } as unknown as LLM;

  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  let capturedFinishReason: string | undefined;
  for await (const ev of agent.run("hi")) {
    if (ev.type === "finish") {
      capturedFinishReason = ev.finishReason;
    }
  }
  assert.equal(capturedFinishReason, "MAX_TOKENS", "应透传 finishReason=MAX_TOKENS");
});

// ============================================================
// S1-6: 历史落库语义对齐测试
// ============================================================

test("S1-6: error 时保留已完成回合（补 model 占位后落库）", async () => {
  // 模拟：第一轮正常调用工具，第二轮 generateStream 抛错
  let callCount = 0;
  const llm = {
    model: "mock",
    async generateStream() {
      callCount++;
      if (callCount === 1) {
        // 第一轮：调用 listFiles
        return (async function* () {
          yield callChunk("listFiles", { dir: "." });
        })();
      }
      // 第二轮：抛错
      throw new Error("网络超时");
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "" }] } }] };
    },
  } as unknown as LLM;

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-err-"));
  try {
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    const events: string[] = [];
    for await (const ev of agent.run("列文件")) {
      events.push(ev.type);
    }

    // 验证：error 事件已产出
    assert.ok(events.includes("finish"), "应有 finish 事件");
    // 验证：历史已落库（不是空的），且以 model 结尾（error 占位消息）
    assert.ok(agent.historyLength > 0, "error 后应保留已完成回合");
    const history = agent.exportHistory();
    const last = history[history.length - 1]!;
    assert.equal(last.role, "model", "历史应以 model 结尾（error 占位）");
    const text = last.parts?.[0]?.text ?? "";
    assert.ok(text.includes("出错") || text.includes("模型调用出错"), "占位消息应含错误说明");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("S1-6: error 后下一轮可正常续接（历史以 model 结尾）", async () => {
  // 模拟：第一轮 generateStream 抛错，第二轮正常返回
  let callCount = 0;
  const llm = {
    model: "mock",
    async generateStream() {
      callCount++;
      if (callCount === 1) {
        throw new Error("首次调用失败");
      }
      return (async function* () {
        yield textChunk("恢复成功");
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "" }] } }] };
    },
  } as unknown as LLM;

  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });

  // 第一轮：error
  for await (const _ of agent.run("第一次提问")) {
    /* drain */
  }
  const historyAfterError = agent.exportHistory();
  assert.ok(historyAfterError.length >= 2, "error 后应有 user + model 占位");
  assert.equal(historyAfterError[historyAfterError.length - 1]!.role, "model");

  // 第二轮：正常恢复
  for await (const _ of agent.run("第二次提问")) {
    /* drain */
  }
  const historyAfterRecover = agent.exportHistory();
  // 第二轮应能正常续接（user-model 交替合法）
  assert.ok(historyAfterRecover.length > historyAfterError.length, "第二轮应追加新内容");
  // 验证最后一条是 model（正常回复）
  const last = historyAfterRecover[historyAfterRecover.length - 1]!;
  assert.equal(last.role, "model", "恢复后应以 model 结尾");
});

test("S1-6: aborted 后历史以 model 结尾可安全续接", async () => {
  const { llm } = mockLLM([[textChunk("should-not-run")]]);
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  const ac = new AbortController();
  ac.abort();
  for await (const _ of agent.run("hi", ac.signal)) {
    /* drain */
  }
  // 验证：历史已落库，以 model 结尾
  const history = agent.exportHistory();
  assert.ok(history.length >= 2, "aborted 后应有 user + model 占位");
  const last = history[history.length - 1]!;
  assert.equal(last.role, "model", "aborted 后应以 model 结尾");
});

// ============================================================
// S1-1: 并行工具执行测试
// ============================================================

/** 构造一个带延迟的 mock 工具，用于验证并行执行。 */
function makeDelayTool(name: string, delayMs: number, output: string): Tool {
  return {
    name,
    description: `测试用延迟工具，延迟 ${delayMs}ms`,
    parameters: {
      type: "OBJECT",
      properties: {
        tag: { type: "STRING", description: "标记" },
      },
      required: ["tag"],
    },
    async execute(args: Record<string, unknown>): Promise<ToolResult> {
      const tag = String(args.tag ?? "");
      await new Promise((r) => setTimeout(r, delayMs));
      return { ok: true, output: `${name}:${tag}:${output}` };
    },
  };
}

test("S1-1: 多个独立工具调用并行执行（总耗时接近单个而非多个之和）", async () => {
  // 三个工具各延迟 200ms，并行总耗时应接近 200ms，串行会是 600ms
  const mergedReg = new ToolRegistry({ cwd: process.cwd() }, [
    makeDelayTool("slowA", 200, "a-done"),
    makeDelayTool("slowB", 200, "b-done"),
    makeDelayTool("slowC", 200, "c-done"),
  ]);

  const { llm } = mockLLM([
    [
      callChunk("slowA", { tag: "1" }),
      callChunk("slowB", { tag: "2" }),
      callChunk("slowC", { tag: "3" }),
    ],
    [textChunk("全部完成")],
  ]);

  const agent = new Agent(llm, mergedReg, { cwd: process.cwd() });
  const start = Date.now();
  for await (const _ of agent.run("并行执行三个慢工具")) {
    /* drain */
  }
  const elapsed = Date.now() - start;
  // 并行执行：总耗时应接近 200ms（含模型调用开销，放宽到 500ms）
  // 串行执行会是 600ms+，所以 < 500ms 可确认是并行的
  assert.ok(elapsed < 500, `并行执行总耗时 ${elapsed}ms 应小于 500ms（串行需 600ms+）`);
});

test("S1-1: 并行调用的结果按原始顺序回传", async () => {
  // 三个工具延迟不同，验证结果仍按调用顺序回传
  const mergedReg = new ToolRegistry({ cwd: process.cwd() }, [
    makeDelayTool("fast", 10, "fast-out"),
    makeDelayTool("medium", 80, "medium-out"),
    makeDelayTool("slow", 150, "slow-out"),
  ]);

  const { llm } = mockLLM([
    [
      callChunk("fast", { tag: "f" }),
      callChunk("medium", { tag: "m" }),
      callChunk("slow", { tag: "s" }),
    ],
    [textChunk("done")],
  ]);

  const agent = new Agent(llm, mergedReg, { cwd: process.cwd() });
  const toolResults: Array<{ name: string; output: string }> = [];
  for await (const ev of agent.run("并行执行")) {
    if (ev.type === "tool_result") {
      toolResults.push({ name: ev.name, output: ev.output });
    }
  }
  // 验证结果按原始调用顺序回传：fast, medium, slow
  assert.equal(toolResults.length, 3);
  assert.equal(toolResults[0]!.name, "fast");
  assert.equal(toolResults[1]!.name, "medium");
  assert.equal(toolResults[2]!.name, "slow");
  assert.equal(toolResults[0]!.output, "fast:f:fast-out");
  assert.equal(toolResults[1]!.output, "medium:m:medium-out");
  assert.equal(toolResults[2]!.output, "slow:s:slow-out");
});

test("S1-1: functionCall.id 透传到 functionResponse 实现精确配对", async () => {
  // 验证带 id 的并行调用，响应中 id 正确透传
  const mergedReg = new ToolRegistry({ cwd: process.cwd() }, [
    makeDelayTool("toolX", 10, "x-out"),
    makeDelayTool("toolY", 10, "y-out"),
  ]);

  // 自定义 callChunk 支持 id
  function callChunkWithId(name: string, id: string, args: Record<string, unknown>): Chunk {
    const parts = [{ functionCall: { name, args, id } }];
    return { candidates: [{ content: { parts }, finishReason: "STOP" }] };
  }

  const { llm, state } = mockLLM([
    [
      callChunkWithId("toolX", "id-x-001", { tag: "1" }),
      callChunkWithId("toolY", "id-y-002", { tag: "2" }),
    ],
    [textChunk("done")],
  ]);

  const agent = new Agent(llm, mergedReg, { cwd: process.cwd() });
  for await (const _ of agent.run("带 id 的并行调用")) {
    /* drain */
  }

  // 验证历史中 functionResponse 带 id 且与 functionCall.id 配对
  const s = JSON.stringify(state.contents);
  assert.ok(s.includes('"id":"id-x-001"'), "toolX 的响应应带 id=id-x-001");
  assert.ok(s.includes('"id":"id-y-002"'), "toolY 的响应应带 id=id-y-002");
});

test("S1-1: 拒绝的工具不阻塞其他工具的并行执行", async () => {
  // 一个工具被拒绝，其他工具仍并行执行
  const mergedReg = new ToolRegistry({ cwd: process.cwd() }, [
    makeDelayTool("allowed1", 100, "a1-out"),
    makeDelayTool("rejectedTool", 10, "r-out"),
    makeDelayTool("allowed2", 100, "a2-out"),
  ]);

  const { llm } = mockLLM([
    [
      callChunk("allowed1", { tag: "1" }),
      callChunk("rejectedTool", { tag: "2" }),
      callChunk("allowed2", { tag: "3" }),
    ],
    [textChunk("done")],
  ]);

  const agent = new Agent(llm, mergedReg, {
    cwd: process.cwd(),
    checkPermission: (tool) => (tool === "rejectedTool" ? "deny" : "allow"),
  });

  const start = Date.now();
  const toolResults: Array<{ name: string; ok: boolean }> = [];
  for await (const ev of agent.run("混合执行")) {
    if (ev.type === "tool_result") {
      toolResults.push({ name: ev.name, ok: ev.ok });
    }
  }
  const elapsed = Date.now() - start;

  // 三个调用，rejectedTool 被拒，allowed1 和 allowed2 并行执行
  assert.equal(toolResults.length, 3);
  // 结果按原始顺序回传
  assert.equal(toolResults[0]!.name, "allowed1");
  assert.equal(toolResults[0]!.ok, true);
  assert.equal(toolResults[1]!.name, "rejectedTool");
  assert.equal(toolResults[1]!.ok, false);
  assert.equal(toolResults[2]!.name, "allowed2");
  assert.equal(toolResults[2]!.ok, true);
  // 并行执行：总耗时应接近 100ms（放宽到 400ms）
  assert.ok(elapsed < 400, `并行执行总耗时 ${elapsed}ms 应小于 400ms`);
});

// ── 卡死探测（loopGuard）────────────────────────────────────────

test("loop guard stops repeated identical tool calls with stuck reason", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-stuck-"));
  try {
    await fs.writeFile(path.join(dir, "a.txt"), "内容");
    // 模型每轮都用完全相同的参数读同一个文件（典型无限循环）。
    const { llm } = mockLLM([
      [callChunk("readFile", { path: "a.txt" })],
      [callChunk("readFile", { path: "a.txt" })],
      [callChunk("readFile", { path: "a.txt" })],
      [callChunk("readFile", { path: "a.txt" })],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    let finish: { reason: string; stuckReason?: string } | null = null;
    for await (const ev of agent.run("查看文件")) {
      if (ev.type === "finish") finish = { reason: ev.reason, stuckReason: ev.stuckReason };
    }
    assert.ok(finish, "应产出 finish 事件");
    assert.equal(finish!.reason, "stuck");
    assert.equal(finish!.stuckReason, "repeated_tool_calls");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("loop guard does not flag a normal edit-then-verify cycle", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-notstuck-"));
  try {
    await fs.writeFile(path.join(dir, "t.txt"), "v0");
    // 正常工作流：每次写入内容不同（签名不同），中间的验证读取虽相同也不该误判。
    const { llm } = mockLLM([
      [callChunk("writeFile", { path: "t.txt", content: "v1" })],
      [callChunk("readFile", { path: "t.txt" })],
      [callChunk("writeFile", { path: "t.txt", content: "v2" })],
      [callChunk("readFile", { path: "t.txt" })],
      [callChunk("writeFile", { path: "t.txt", content: "v3" })],
      [callChunk("readFile", { path: "t.txt" })],
      [textChunk("完成")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    agent.setConfirm(async () => true);
    let finish: { reason: string } | null = null;
    for await (const ev of agent.run("反复修改并验证")) {
      if (ev.type === "finish") finish = { reason: ev.reason };
    }
    assert.equal(finish!.reason, "final");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("loopGuard:false disables stuck detection (falls back to max_loops)", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-noguard-"));
  try {
    await fs.writeFile(path.join(dir, "a.txt"), "内容");
    const { llm } = mockLLM([[callChunk("readFile", { path: "a.txt" })]]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      loopGuard: false,
      maxLoops: 5,
    });
    let finish: { reason: string } | null = null;
    for await (const ev of agent.run("查看文件")) {
      if (ev.type === "finish") finish = { reason: ev.reason };
    }
    assert.equal(finish!.reason, "max_loops");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ── 多模态图片附件 ──────────────────────────────────────────────

test("run() attaches image parts as inlineData on the user message", async () => {
  const { llm, state } = mockLLM([[textChunk("我看到了图片")]]);
  const agent = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  const img = { mimeType: "image/png", data: "aGVsbG8=" };
  for await (const _ of agent.run("看看这张截图", undefined, [img])) {
    /* drain */
  }
  const contents = state.contents as Array<{ role: string; parts: Array<Record<string, unknown>> }>;
  const userMsg = contents.find((c) => c.role === "user");
  assert.ok(userMsg, "应有用户消息");
  const inline = userMsg!.parts.find((p) => p.inlineData) as { inlineData: { mimeType: string; data: string } } | undefined;
  assert.ok(inline, "用户消息应包含 inlineData 图片部件");
  assert.equal(inline!.inlineData.mimeType, "image/png");
  assert.equal(inline!.inlineData.data, "aGVsbG8=");
});

// ── 额外高风险工具需审批（mutatingTools）─────────────────────────

test("mutatingTools marks a custom tool as approval-required", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-mut-"));
  try {
    let ran = false;
    const clickTool = {
      name: "computerClick",
      description: "模拟点击",
      parameters: { type: "OBJECT" },
      async execute() { ran = true; return { ok: true, output: "clicked" }; },
    } as unknown as Tool;
    const reg = new ToolRegistry({ cwd: dir });
    reg.register(clickTool);
    const { llm } = mockLLM([
      [callChunk("computerClick", { x: 10, y: 20 })],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, reg, { cwd: dir, mutatingTools: ["computerClick"] });
    let asked = false;
    agent.setConfirm(async () => { asked = true; return false; }); // 拒绝
    for await (const _ of agent.run("点一下")) {
      /* drain */
    }
    assert.equal(asked, true, "自定义高风险工具应触发执行前确认");
    assert.equal(ran, false, "被拒绝后不应执行");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ── 子 Agent 独立上下文窗口（delegate 用主模型真实窗口做压缩）─────────────
test("Agent adopts injected contextWindow (0 when omitted = char fallback)", () => {
  const { llm } = mockLLM([[textChunk("ok")]]);
  const withWin = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd(), contextWindow: 262144 });
  assert.equal(withWin.contextWindow, 262144); // 子 Agent 就是这样带真实窗口构造的
  const noWin = new Agent(llm, new ToolRegistry({ cwd: process.cwd() }), { cwd: process.cwd() });
  assert.equal(noWin.contextWindow, 0); // 不传则退回 24k 字符兜底（改进前子 Agent 的状态）
});

test("makeDelegate runs a sub-agent with injected window opts, returns its result", async () => {
  const { makeDelegate } = await import("../src/runtime.js");
  const { llm } = mockLLM([[textChunk("子任务完成")]]);
  const delegate = makeDelegate(llm, process.cwd(), [], undefined, undefined, undefined, { contextWindow: 262144, contextBudget: 300000 });
  const out = await delegate("调研一下这个目录");
  assert.equal(out, "子任务完成");
});

// ── 「只逛不干」探测（no_progress）──────────────────────────────
test("no-progress guard: many command/read rounds without editing → stuck", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-noprog-"));
  try {
    await fs.writeFile(path.join(dir, "a.txt"), "x");
    // 造 30 轮各不相同的 executeCommand（ls 不同路径），一次都不写文件——不会被“重复循环”抓到，但应被“只逛不干”抓到。
    const script = [];
    for (let i = 0; i < 30; i++) script.push([callChunk("executeCommand", { command: "ls dir" + i })]);
    script.push([textChunk("done")]);
    const { llm } = mockLLM(script);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir });
    let finish = null;
    for await (const ev of agent.run("到处看看")) {
      if (ev.type === "finish") finish = { reason: ev.reason, stuckReason: ev.stuckReason };
    }
    assert.equal(finish.reason, "stuck");
    assert.equal(finish.stuckReason, "no_progress");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("no-progress guard does NOT fire when the agent edits files along the way", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-prog-"));
  try {
    // 每隔几轮就写一次文件（有真实进展），不该被误判空转。
    const script = [];
    for (let i = 0; i < 30; i++) {
      script.push([callChunk("executeCommand", { command: "ls " + i })]);
      if (i % 4 === 0) script.push([callChunk("writeFile", { path: "f" + i + ".txt", content: "c" + i })]);
    }
    script.push([textChunk("完成")]);
    const { llm } = mockLLM(script);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir, maxLoops: 100 });
    agent.setConfirm(async () => true);
    let finish = null;
    for await (const ev of agent.run("边看边写")) { if (ev.type === "finish") finish = ev.reason; }
    assert.equal(finish, "final");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ── 「打转」探测（thrash）：反复改同一文件 / 反复跑同一失败命令 ──────────
test("thrash guard: editing the same file too many times → stuck", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-thrash-"));
  try {
    await fs.writeFile(path.join(dir, "a.ts"), "x");
    // 每轮都改同一个文件（内容各不同，绕过“重复签名”），穿插一次构建——应被“打转”抓到（同文件改 8 次）。
    const script = [];
    for (let i = 0; i < 10; i++) {
      script.push([callChunk("editFile", { path: "a.ts", oldString: "v" + i, newString: "w" + i })]);
      script.push([callChunk("executeCommand", { command: "build" + i })]);
    }
    script.push([textChunk("done")]);
    const { llm } = mockLLM(script);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir, maxLoops: 100 });
    agent.setConfirm(async () => true);
    let finish = null;
    for await (const ev of agent.run("反复改同一文件")) { if (ev.type === "finish") finish = { reason: ev.reason, sr: ev.stuckReason }; }
    assert.equal(finish.reason, "stuck");
    assert.equal(finish.sr, "thrash");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("thrash guard: running the same failing command too many times → stuck", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-thrash2-"));
  try {
    // 反复跑同一条命令（同参）5 次 → 应被抓到。中间穿插不同读取避免命中回合窗口检测。
    const script = [];
    for (let i = 0; i < 6; i++) {
      script.push([callChunk("executeCommand", { command: "npm run build" })]);
      script.push([callChunk("readFile", { path: "f" + i })]);
    }
    script.push([textChunk("done")]);
    const { llm } = mockLLM(script);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), { cwd: dir, maxLoops: 100 });
    let finish = null;
    for await (const ev of agent.run("反复跑构建")) { if (ev.type === "finish") finish = { reason: ev.reason, sr: ev.stuckReason }; }
    assert.equal(finish.reason, "stuck");
    assert.equal(finish.sr, "thrash");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

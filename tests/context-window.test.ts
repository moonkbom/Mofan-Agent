// 按模型窗口 + 真实 token 用量触发自动压缩（对标 Claude Code auto-compact）。
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { Agent } from "../src/agent.js";
import { ToolRegistry } from "../src/tools/registry.js";
import type { LLM } from "../src/llm.js";

function usageLLM(promptTokens: number | null) {
  const state: { summarizeInstruction?: string; generateCalls: number } = { generateCalls: 0 };
  const llm = {
    model: "mock",
    get lastUsage() {
      return promptTokens == null
        ? null
        : { promptTokens, completionTokens: 10, totalTokens: promptTokens + 10 };
    },
    async generateStream() {
      return (async function* () {
        yield { candidates: [{ content: { parts: [{ text: "好的。" }] }, finishReason: "STOP" }] };
      })();
    },
    async generate(_c: unknown, _d: unknown, sys?: string) {
      state.generateCalls++;
      state.summarizeInstruction = sys;
      return { candidates: [{ content: { parts: [{ text: "【结构化摘要】用户诉求：测试。" }] } }] };
    },
  } as unknown as LLM;
  return { llm, state };
}

async function runOnce(agent: Agent, input: string): Promise<string[]> {
  const events: string[] = [];
  for await (const ev of agent.run(input)) events.push(ev.type);
  return events;
}

test("token 用量超过窗口比例时触发压缩，且用结构化摘要模板", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-ctxwin-"));
  try {
    const { llm, state } = usageLLM(950); // 950 > 1000 * 0.9 → 每次调用后都算"超"
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      autoApprove: true,
      contextWindow: 1000,
      contextBudget: 100_000_000, // 字符路径永不触发，确保走 token 路径
    });
    // 攒历史：压缩要求历史长于保留后缀（KEEP_RECENT=20 条），每轮产生 user+model 2 条。
    for (let i = 0; i < 11; i++) await runOnce(agent, `第 ${i} 轮`);
    assert.ok(agent.historyLength >= 22, `历史应攒够，实际 ${agent.historyLength}`);
    assert.equal(agent.contextTokens, 950, "应记录真实 prompt token 数");

    const events = await runOnce(agent, "再来一轮");
    assert.ok(events.includes("compacted"), `应产出 compacted 事件，实际 ${events.join(",")}`);
    assert.equal(state.generateCalls > 0, true, "应调用了摘要生成");
    assert.match(state.summarizeInstruction ?? "", /结构化摘要/, "摘要指令应是结构化模板");
    assert.match(state.summarizeInstruction ?? "", /尚未解决的问题/, "模板应包含待办小节");
    // 压缩后 token 计数已清零，等待下一次真实调用刷新
    const hist = agent.exportHistory();
    const joined = JSON.stringify(hist);
    assert.match(joined, /结构化摘要/, "压缩摘要应写入历史");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("服务器不报 usage 时退回字符预算触发", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-ctxchar-"));
  try {
    const { llm } = usageLLM(null); // lastUsage = null
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      autoApprove: true,
      contextWindow: 1_000_000, // 窗口设了但没有真实用量 → 应走字符兜底
      contextBudget: 50, // 极小，很快触发
    });
    for (let i = 0; i < 11; i++) await runOnce(agent, `第 ${i} 轮消息，故意写长一点凑字符数`);
    const events = await runOnce(agent, "再来");
    assert.ok(events.includes("compacted"), `字符兜底应触发压缩，实际 ${events.join(",")}`);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("窗口未设置且未超字符预算时不压缩", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-ctxnone-"));
  try {
    const { llm } = usageLLM(950);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      autoApprove: true,
      contextBudget: 100_000_000, // 未设 contextWindow → token 路径关闭；字符又远不够
    });
    for (let i = 0; i < 3; i++) {
      const events = await runOnce(agent, `第 ${i} 轮`);
      assert.ok(!events.includes("compacted"), "不该压缩");
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("isTransient: DeepSeek governor 限流当作可重试，真密钥失效不重试", async () => {
  const { isTransient } = await import("../src/llm.js");
  assert.equal(isTransient(new Error("HTTP 401 Authorization Required：Authentication Fails (governor)")), true);
  assert.equal(isTransient(new Error("HTTP 429 rate limit")), true);
  assert.equal(isTransient(new Error("Authentication Fails, Your api key: ****y123 is invalid")), false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { loadAgentDefsFrom, findAgentDef, resolveTools } from "../src/agents.js";
import { makeDelegate } from "../src/runtime.js";
import { ToolRegistry } from "../src/tools/registry.js";
import type { LLM } from "../src/llm.js";

test("parse agent defs (frontmatter + tools) with later dir override", async () => {
  const d1 = await fs.mkdtemp(path.join(os.tmpdir(), "agent-defs1-"));
  const d2 = await fs.mkdtemp(path.join(os.tmpdir(), "agent-defs2-"));
  try {
    await fs.writeFile(path.join(d1, "worker.md"), "---\nname: worker\ndescription: 原始\ntools: read\n---\n干活方式一");
    await fs.writeFile(path.join(d2, "worker.md"), "---\nname: worker\ndescription: 覆盖\ntools: all\n---\n干活方式二");
    const defs = await loadAgentDefsFrom([d1, d2]);
    const w = findAgentDef(defs, "WORKER");
    assert.ok(w);
    assert.equal(w!.description, "覆盖");
    assert.equal(w!.tools, "all");
    assert.ok(w!.prompt.includes("干活方式二"));
  } finally {
    await fs.rm(d1, { recursive: true, force: true });
    await fs.rm(d2, { recursive: true, force: true });
  }
});

test("resolveTools maps read / all / list, always excluding delegate", () => {
  const read = resolveTools("read").map((t) => t.name);
  assert.ok(read.includes("readFile"));
  assert.ok(!read.includes("writeFile"));

  const all = resolveTools("all").map((t) => t.name);
  assert.ok(all.includes("writeFile"));
  assert.ok(all.includes("executeCommand"));
  assert.ok(!all.includes("delegate")); // 不递归

  const subset = resolveTools("readFile, grep").map((t) => t.name).sort();
  assert.deepEqual(subset, ["grep", "readFile"]);
});

function callChunk(name: string, args: Record<string, unknown>) {
  return { candidates: [{ content: { parts: [{ functionCall: { name, args } }] }, finishReason: "STOP" }] };
}
function textChunk(t: string) {
  return { candidates: [{ content: { parts: [{ text: t }] }, finishReason: "STOP" }] };
}
function mockLLM(script: unknown[][]) {
  let i = 0;
  return {
    model: "mock",
    async generateStream() {
      const step = script[Math.min(i++, script.length - 1)]!;
      return (async function* () {
        for (const c of step) yield c;
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "" }] } }] };
    },
  } as unknown as LLM;
}

test("delegateMany runs tasks in parallel via ctx.delegate", async () => {
  const reg = new ToolRegistry({
    cwd: process.cwd(),
    delegate: async (task: string, agent?: string) => `done:${task}:${agent ?? "-"}`,
  });
  const r = await reg.execute("delegateMany", { tasks: [{ task: "A" }, { task: "B", agent: "reviewer" }] });
  assert.equal(r.ok, true);
  assert.ok(r.output.includes("done:A:-"));
  assert.ok(r.output.includes("done:B:reviewer"));
});

test("makeDelegate runs a writable named sub-agent", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-deleg-"));
  try {
    const defs = [{ name: "impl", description: "写文件的子 Agent", tools: "all", prompt: "你负责写文件" }];
    const llm = mockLLM([[callChunk("writeFile", { path: "out.txt", content: "子 Agent 写的" })], [textChunk("已完成")]]);
    const delegate = makeDelegate(llm, dir, defs);
    const result = await delegate("写个文件", "impl");
    assert.equal(result, "已完成");
    assert.equal(await fs.readFile(path.join(dir, "out.txt"), "utf-8"), "子 Agent 写的");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

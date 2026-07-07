import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { Hooks } from "../src/hooks.js";
import { Agent } from "../src/agent.js";
import { ToolRegistry } from "../src/tools/registry.js";
import type { LLM } from "../src/llm.js";

function textChunk(t: string) {
  return { candidates: [{ content: { parts: [{ text: t }] }, finishReason: "STOP" }] };
}
function callChunk(name: string, args: Record<string, unknown>) {
  return { candidates: [{ content: { parts: [{ functionCall: { name, args } }] }, finishReason: "STOP" }] };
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

test("preToolUse blocks a non-matching-safe tool; matcher scopes it", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-hooks-"));
  try {
    const hooks = new Hooks({ preToolUse: [{ matcher: "executeCommand", command: "exit 2" }] }, dir);
    const blocked = await hooks.preToolUse("executeCommand", {});
    assert.equal(blocked.block, true);
    const allowed = await hooks.preToolUse("readFile", {}); // 不匹配
    assert.equal(allowed.block, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("postToolUse runs command with AGENT_TOOL_NAME env", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-hooks-post-"));
  try {
    const hooks = new Hooks(
      { postToolUse: [{ matcher: "editFile|writeFile", command: 'printf "%s" "$AGENT_TOOL_NAME" > hooked.txt' }] },
      dir,
    );
    await hooks.postToolUse("editFile", {});
    assert.equal(await fs.readFile(path.join(dir, "hooked.txt"), "utf-8"), "editFile");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("agent respects a blocking preToolUse hook", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-hooks-blk-"));
  try {
    const f = path.join(dir, "t.txt");
    await fs.writeFile(f, "keep");
    const hooks = new Hooks({ preToolUse: [{ matcher: "writeFile", command: "exit 1" }] }, dir);
    const agent = new Agent(mockLLM([[callChunk("writeFile", { path: "t.txt", content: "changed" })], [textChunk("done")]]), new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      hooks,
    });
    for await (const _ of agent.run("改文件")) {
      /* drain */
    }
    assert.equal(await fs.readFile(f, "utf-8"), "keep"); // 被钩子拦截，未改
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

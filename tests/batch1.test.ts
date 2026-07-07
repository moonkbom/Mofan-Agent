import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { Agent } from "../src/agent.js";
import { ToolRegistry } from "../src/tools/registry.js";
import { loadProjectConfig } from "../src/project-config.js";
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

// ---- 权限档位 --accept-edits ----
test("acceptEdits auto-approves edits but still asks for commands", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-tier-"));
  try {
    // 改文件类：即使 confirm 会拒绝，acceptEdits 也放行
    const a1 = new Agent(mockLLM([[callChunk("writeFile", { path: "e.txt", content: "x" })], [textChunk("ok")]]), new ToolRegistry({ cwd: dir }), { cwd: dir, acceptEdits: true });
    a1.setConfirm(async () => false);
    for await (const _ of a1.run("改")) {
      /* drain */
    }
    assert.equal(await fs.readFile(path.join(dir, "e.txt"), "utf-8"), "x");

    // 命令类：acceptEdits 不放行，confirm 拒绝 → 不执行
    const a2 = new Agent(mockLLM([[callChunk("executeCommand", { command: `touch ${path.join(dir, "c.txt")}` })], [textChunk("ok")]]), new ToolRegistry({ cwd: dir }), { cwd: dir, acceptEdits: true });
    a2.setConfirm(async () => false);
    for await (const _ of a2.run("跑命令")) {
      /* drain */
    }
    const created = await fs.access(path.join(dir, "c.txt")).then(() => true).catch(() => false);
    assert.equal(created, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ---- AGENTS.md @import ----
test("project config expands @import", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-import-"));
  try {
    await fs.writeFile(path.join(dir, "extra.md"), "构建命令：npm run build");
    await fs.writeFile(path.join(dir, "AGENTS.md"), "# 项目\n@extra.md\n结束");
    const cfg = await loadProjectConfig(dir);
    assert.ok(cfg);
    assert.ok(cfg!.content.includes("构建命令：npm run build"));
    assert.ok(!cfg!.content.includes("@extra.md"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ---- editNotebook ----
test("editNotebook replaces / inserts / deletes cells", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-nb-"));
  try {
    const nbPath = path.join(dir, "n.ipynb");
    const nb = {
      cells: [{ cell_type: "code", source: ["print(1)\n"], metadata: {}, outputs: [], execution_count: null }],
      metadata: {},
      nbformat: 4,
      nbformat_minor: 5,
    };
    await fs.writeFile(nbPath, JSON.stringify(nb));
    const reg = new ToolRegistry({ cwd: dir });

    const rep = await reg.execute("editNotebook", { path: "n.ipynb", cellIndex: 0, op: "replace", source: "print(2)\n" });
    assert.equal(rep.ok, true);
    let read = JSON.parse(await fs.readFile(nbPath, "utf-8"));
    assert.deepEqual(read.cells[0].source, ["print(2)\n"]);

    const ins = await reg.execute("editNotebook", { path: "n.ipynb", cellIndex: 0, op: "insert", source: "# 标题", cellType: "markdown" });
    assert.equal(ins.ok, true);
    read = JSON.parse(await fs.readFile(nbPath, "utf-8"));
    assert.equal(read.cells.length, 2);
    assert.equal(read.cells[0].cell_type, "markdown");

    const del = await reg.execute("editNotebook", { path: "n.ipynb", cellIndex: 0, op: "delete" });
    assert.equal(del.ok, true);
    read = JSON.parse(await fs.readFile(nbPath, "utf-8"));
    assert.equal(read.cells.length, 1);
    assert.equal(read.cells[0].cell_type, "code");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

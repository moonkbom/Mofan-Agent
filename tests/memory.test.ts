import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { loadMemory, appendMemory } from "../src/memory.js";

test("append + load round-trip via AGENT_MEMORY_FILE; empty ignored", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-mem-"));
  process.env.AGENT_MEMORY_FILE = path.join(dir, "memory.md");
  try {
    assert.equal(await loadMemory(), "");
    await appendMemory("回复用中文");
    await appendMemory("   "); // 应被忽略
    const mem = await loadMemory();
    assert.ok(mem.includes("回复用中文"));
    assert.equal(mem.split("\n").filter((l) => l.trim().length > 0).length, 1);
  } finally {
    delete process.env.AGENT_MEMORY_FILE;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("per-project isolation: explicit file param keeps A and B separate", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-mem-proj-"));
  const fileA = path.join(dir, "a.md");
  const fileB = path.join(dir, "b.md");
  try {
    await appendMemory("A 项目的记忆", fileA);
    await appendMemory("B 项目的记忆", fileB);
    const a = await loadMemory(fileA);
    const b = await loadMemory(fileB);
    assert.ok(a.includes("A 项目的记忆") && !a.includes("B 项目"), "A 只看到自己");
    assert.ok(b.includes("B 项目的记忆") && !b.includes("A 项目"), "B 只看到自己");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

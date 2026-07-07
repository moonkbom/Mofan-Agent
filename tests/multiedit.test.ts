import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { ToolRegistry } from "../src/tools/registry.js";

async function tmp(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "agent-medit-"));
}

test("multiEdit applies multiple edits atomically", async () => {
  const dir = await tmp();
  try {
    const reg = new ToolRegistry({ cwd: dir });
    await fs.writeFile(path.join(dir, "f.txt"), "alpha beta gamma");
    const r = await reg.execute("multiEdit", {
      path: "f.txt",
      edits: [
        { oldString: "alpha", newString: "A" },
        { oldString: "gamma", newString: "G" },
      ],
    });
    assert.equal(r.ok, true);
    assert.equal(await fs.readFile(path.join(dir, "f.txt"), "utf-8"), "A beta G");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("multiEdit is atomic: a failing edit leaves the file unchanged", async () => {
  const dir = await tmp();
  try {
    const reg = new ToolRegistry({ cwd: dir });
    await fs.writeFile(path.join(dir, "f.txt"), "one two three");
    const r = await reg.execute("multiEdit", {
      path: "f.txt",
      edits: [
        { oldString: "one", newString: "1" },
        { oldString: "NOPE", newString: "x" }, // 不存在 → 整体失败
      ],
    });
    assert.equal(r.ok, false);
    assert.equal(await fs.readFile(path.join(dir, "f.txt"), "utf-8"), "one two three");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("applyPatch add/update/delete across files, atomically", async () => {
  const dir = await tmp();
  try {
    const reg = new ToolRegistry({ cwd: dir });
    await fs.writeFile(path.join(dir, "keep.txt"), "hello world");
    await fs.writeFile(path.join(dir, "gone.txt"), "bye");
    const r = await reg.execute("applyPatch", {
      changes: [
        { op: "add", path: "new.txt", content: "brand new" },
        { op: "update", path: "keep.txt", edits: [{ oldString: "world", newString: "there" }] },
        { op: "delete", path: "gone.txt" },
      ],
    });
    assert.equal(r.ok, true);
    assert.equal(await fs.readFile(path.join(dir, "new.txt"), "utf-8"), "brand new");
    assert.equal(await fs.readFile(path.join(dir, "keep.txt"), "utf-8"), "hello there");
    assert.equal(await fs.access(path.join(dir, "gone.txt")).then(() => true).catch(() => false), false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("applyPatch is atomic: one bad change aborts all", async () => {
  const dir = await tmp();
  try {
    const reg = new ToolRegistry({ cwd: dir });
    await fs.writeFile(path.join(dir, "a.txt"), "aaa");
    const r = await reg.execute("applyPatch", {
      changes: [
        { op: "update", path: "a.txt", edits: [{ oldString: "aaa", newString: "AAA" }] },
        { op: "update", path: "missing.txt", edits: [{ oldString: "x", newString: "y" }] }, // 不存在 → 整体放弃
      ],
    });
    assert.equal(r.ok, false);
    assert.equal(await fs.readFile(path.join(dir, "a.txt"), "utf-8"), "aaa"); // 未改
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

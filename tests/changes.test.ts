import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { ChangeTracker } from "../src/changes.js";
import { ToolRegistry } from "../src/tools/registry.js";

test("undo restores edited file, then deletes newly-created", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-undo-"));
  try {
    const tracker = new ChangeTracker();
    const reg = new ToolRegistry({ cwd: dir, tracker });
    const f = "note.txt";
    await reg.execute("writeFile", { path: f, content: "v1" });
    await reg.execute("editFile", { path: f, oldString: "v1", newString: "v2" });
    assert.equal(await fs.readFile(path.join(dir, f), "utf-8"), "v2");

    const u1 = await tracker.undo();
    assert.ok(u1?.includes("恢复"));
    assert.equal(await fs.readFile(path.join(dir, f), "utf-8"), "v1");

    const u2 = await tracker.undo();
    assert.ok(u2?.includes("删除"));
    const exists = await fs
      .access(path.join(dir, f))
      .then(() => true)
      .catch(() => false);
    assert.equal(exists, false);

    assert.equal(await tracker.undo(), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("undoTo 回溯到检查点深度：一次撤销多条到指定栈深", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-undoto-"));
  try {
    const tracker = new ChangeTracker();
    const f1 = path.join(dir, "a.txt");
    const f2 = path.join(dir, "b.txt");
    // 状态0：两文件都不存在。检查点 = size 0。
    await tracker.snapshot(f1); await fs.writeFile(f1, "a1");        // 改动1：新建 a
    const checkpoint = tracker.size;                                  // 检查点 = 1（a 已建）
    await tracker.snapshot(f1); await fs.writeFile(f1, "a2");        // 改动2：改 a
    await tracker.snapshot(f2); await fs.writeFile(f2, "b1");        // 改动3：新建 b
    assert.equal(tracker.size, 3);

    const n = await tracker.undoTo(checkpoint);
    assert.equal(n, 2, "应撤销 2 条");
    assert.equal(tracker.size, 1);
    assert.equal(await fs.readFile(f1, "utf-8"), "a1", "a 应回到检查点内容");
    const bExists = await fs.access(f2).then(() => true).catch(() => false);
    assert.equal(bExists, false, "b 应被删（检查点时不存在）");
    // 目标深度大于当前 → 不动
    assert.equal(await tracker.undoTo(99), 0);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

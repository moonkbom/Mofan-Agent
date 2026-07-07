import { test } from "node:test";
import assert from "node:assert/strict";
import * as os from "node:os";
import { BackgroundManager } from "../src/background.js";

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

test("background process: start, read output, exit, stop", async () => {
  const bg = new BackgroundManager();
  try {
    const id = bg.start("echo line1; echo line2", os.tmpdir());
    assert.match(id, /^bg\d+$/);

    // 等它跑完
    await delay(400);
    const r = bg.read(id);
    assert.equal(r.found, true);
    assert.ok((r.output ?? "").includes("line1"));
    assert.ok((r.output ?? "").includes("line2"));
    assert.equal(r.done, true);

    // 再读一次应无新增
    assert.equal((bg.read(id).output ?? "").length, 0);

    // list 能看到
    assert.equal(bg.list().length, 1);

    // 未知 id
    assert.equal(bg.read("nope").found, false);
    assert.equal(bg.stop("nope"), false);
  } finally {
    bg.stopAll();
  }
});

test("background process can be stopped while running", async () => {
  const bg = new BackgroundManager();
  try {
    const id = bg.start("sleep 30", os.tmpdir());
    assert.equal(bg.stop(id), true);
    await delay(200);
    assert.equal(bg.read(id).done, true);
  } finally {
    bg.stopAll();
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { ShellSession } from "../src/shell.js";
import { ToolRegistry } from "../src/tools/registry.js";
import { buildWorkspaceProfile, isSandboxAvailable } from "../src/sandbox.js";

test("confineWrites blocks writeFile/editFile outside cwd", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-confine-"));
  try {
    const reg = new ToolRegistry({ cwd: dir, confineWrites: true });
    const inside = await reg.execute("writeFile", { path: "ok.txt", content: "x" });
    assert.equal(inside.ok, true);
    const outside = await reg.execute("writeFile", { path: "../escape.txt", content: "x" });
    assert.equal(outside.ok, false);
    assert.ok(outside.output.includes("沙箱"));
    const escaped = await fs
      .access(path.join(dir, "..", "escape.txt"))
      .then(() => true)
      .catch(() => false);
    assert.equal(escaped, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("buildWorkspaceProfile includes cwd and denies-then-allows writes", () => {
  const profile = buildWorkspaceProfile("/some/project");
  assert.ok(profile.includes("(deny file-write*)"));
  assert.ok(profile.includes("(allow file-write*"));
  assert.ok(profile.includes("/some/project"));
});

test(
  "sandbox confines writes to cwd (macOS)",
  { skip: !isSandboxAvailable() && "sandbox not available (non-macOS)" },
  async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-sbx-"));
    const outside = path.join(os.homedir(), `agent-sbx-outside-${Date.now()}.txt`);
    const shell = new ShellSession(dir, buildWorkspaceProfile(dir));
    try {
      // 命令输出能穿过沙箱
      const echo = await shell.run("echo hello", 10_000);
      assert.equal(echo.code, 0);
      assert.equal(echo.output, "hello");

      // 写工作区内 → 成功
      const inside = await shell.run("echo hi > inside.txt", 10_000);
      assert.equal(inside.code, 0);
      assert.equal(await fs.readFile(path.join(dir, "inside.txt"), "utf-8"), "hi\n");

      // 写工作区外 → 被沙箱拒绝
      const out = await shell.run(`echo hi > "${outside}"`, 10_000);
      assert.notEqual(out.code, 0);
      const created = await fs
        .access(outside)
        .then(() => true)
        .catch(() => false);
      assert.equal(created, false);
    } finally {
      shell.kill();
      await fs.rm(dir, { recursive: true, force: true });
      await fs.rm(outside, { force: true });
    }
  },
);

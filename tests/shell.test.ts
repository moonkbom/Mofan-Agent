import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { ShellSession } from "../src/shell.js";

test("persistent shell keeps cwd and env across commands", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-shell-"));
  const sub = path.join(dir, "sub");
  await fs.mkdir(sub);
  const shell = new ShellSession(dir);
  try {
    const r1 = await shell.run("echo hello", 10_000);
    assert.equal(r1.code, 0);
    assert.equal(r1.output, "hello");

    // cd 持久化：下一条命令仍在 sub 目录
    await shell.run("cd sub", 10_000);
    const pwd = await shell.run("pwd", 10_000);
    assert.ok(pwd.output.endsWith("/sub"));

    // env 持久化
    await shell.run("export FOO=bar123", 10_000);
    const foo = await shell.run("echo $FOO", 10_000);
    assert.equal(foo.output, "bar123");

    // 非零退出码
    const bad = await shell.run("false", 10_000);
    assert.notEqual(bad.code, 0);
  } finally {
    shell.kill();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("shell reports timeout and resets", async () => {
  const shell = new ShellSession(os.tmpdir());
  try {
    const r = await shell.run("sleep 5", 300);
    assert.equal(r.timedOut, true);
    // 会话已重置，仍可继续执行
    const r2 = await shell.run("echo ok", 10_000);
    assert.equal(r2.output, "ok");
  } finally {
    shell.kill();
  }
});

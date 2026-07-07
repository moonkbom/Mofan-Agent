import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ToolRegistry } from "../src/tools/registry.js";

const execFileAsync = promisify(execFile);

test("gitInfo reads log; gitCommit commits; mutating gitInfo is rejected", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-git-"));
  try {
    await execFileAsync("git", ["init", "-q"], { cwd: dir });
    await execFileAsync("git", ["config", "user.email", "t@example.com"], { cwd: dir });
    await execFileAsync("git", ["config", "user.name", "Tester"], { cwd: dir });

    const reg = new ToolRegistry({ cwd: dir });
    await fs.writeFile(path.join(dir, "a.txt"), "hello");

    // addAll 默认 false，需显式传 true 才会自动暂存。
    const commit = await reg.execute("gitCommit", { message: "第一次提交", addAll: true });
    assert.equal(commit.ok, true);

    const log = await reg.execute("gitInfo", { command: "log --oneline" });
    assert.equal(log.ok, true);
    assert.ok(log.output.includes("第一次提交"));

    // gitInfo 拒绝改动类子命令
    const bad = await reg.execute("gitInfo", { command: "commit -m x" });
    assert.equal(bad.ok, false);
    assert.ok(bad.output.includes("只读"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("gitCommit addAll=false 默认不暂存；检测到 .env 拒绝提交", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-git-sec-"));
  try {
    await execFileAsync("git", ["init", "-q"], { cwd: dir });
    await execFileAsync("git", ["config", "user.email", "t@example.com"], { cwd: dir });
    await execFileAsync("git", ["config", "user.name", "Tester"], { cwd: dir });

    const reg = new ToolRegistry({ cwd: dir });
    await fs.writeFile(path.join(dir, "a.txt"), "hello");
    await fs.writeFile(path.join(dir, ".env"), "SECRET=abc");

    // addAll 默认 false：不暂存，无内容可提交 → 失败。
    const noStage = await reg.execute("gitCommit", { message: "test" });
    assert.equal(noStage.ok, false);

    // addAll=true 会暂存全部（含 .env），密钥检测应拒绝并回退暂存。
    const blocked = await reg.execute("gitCommit", { message: "test", addAll: true });
    assert.equal(blocked.ok, false);
    assert.ok(blocked.output.includes(".env"));
    assert.ok(blocked.output.includes("密钥") || blocked.output.includes("凭证"));

    // .env 被回退后，暂存区应为空。
    const { stdout: staged } = await execFileAsync("git", ["diff", "--cached", "--name-only"], { cwd: dir });
    assert.equal(staged.trim(), "");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

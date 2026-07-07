import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createWorktree } from "../src/worktree.js";

const execFileAsync = promisify(execFile);

test("createWorktree makes an isolated worktree on a new branch", async () => {
  const repo = await fs.mkdtemp(path.join(os.tmpdir(), "agent-repo-"));
  let wt: { path: string; branch: string } | undefined;
  try {
    await execFileAsync("git", ["init", "-q"], { cwd: repo });
    await execFileAsync("git", ["config", "user.email", "t@e.com"], { cwd: repo });
    await execFileAsync("git", ["config", "user.name", "T"], { cwd: repo });
    await fs.writeFile(path.join(repo, "a.txt"), "hi");
    await execFileAsync("git", ["add", "-A"], { cwd: repo });
    await execFileAsync("git", ["commit", "-q", "-m", "init"], { cwd: repo });

    wt = await createWorktree(repo);
    // 工作树目录存在且含仓库文件
    assert.equal(await fs.readFile(path.join(wt.path, "a.txt"), "utf-8"), "hi");
    // 工作树在新分支上
    const { stdout } = await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: wt.path });
    assert.equal(stdout.trim(), wt.branch);

    // 在工作树里改动不影响原仓库工作区
    await fs.writeFile(path.join(wt.path, "b.txt"), "new");
    const orig = await fs.access(path.join(repo, "b.txt")).then(() => true).catch(() => false);
    assert.equal(orig, false);
  } finally {
    if (wt) {
      await execFileAsync("git", ["worktree", "remove", "--force", wt.path], { cwd: repo }).catch(() => {});
    }
    await fs.rm(repo, { recursive: true, force: true });
  }
});

test("createWorktree rejects a non-git directory", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-nongit-"));
  try {
    await assert.rejects(() => createWorktree(dir));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

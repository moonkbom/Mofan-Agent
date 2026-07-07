// gitBranch / createPR 工具测试：分支操作真实执行；createPR 走确定性守卫路径（不打网络）。
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { gitBranchTool } from "../src/tools/git/gitBranch.js";
import { createPRTool } from "../src/tools/git/createPR.js";
import type { ToolContext } from "../src/tools/types.js";

const run = promisify(execFile);

async function tempRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-pr-"));
  await run("git", ["init", "-b", "main"], { cwd: dir });
  await run("git", ["config", "user.email", "t@t.local"], { cwd: dir });
  await run("git", ["config", "user.name", "t"], { cwd: dir });
  await fs.writeFile(path.join(dir, "a.txt"), "hi");
  await run("git", ["add", "-A"], { cwd: dir });
  await run("git", ["commit", "-m", "init"], { cwd: dir });
  return dir;
}
const ctx = (cwd: string) => ({ cwd }) as ToolContext;

test("gitBranch：新建并切换、切回、非法名拒绝", async () => {
  const dir = await tempRepo();
  try {
    const r1 = await gitBranchTool.execute({ name: "feat/x" }, ctx(dir));
    assert.equal(r1.ok, true);
    assert.match(r1.output, /feat\/x/);
    const r2 = await gitBranchTool.execute({ name: "main", create: false }, ctx(dir));
    assert.equal(r2.ok, true);
    assert.match(r2.output, /main/);
    const bad = await gitBranchTool.execute({ name: "-rf" }, ctx(dir));
    assert.equal(bad.ok, false);
    assert.match(bad.output, /不合法/);
    const nonRepo = await gitBranchTool.execute({ name: "x" }, ctx(os.tmpdir()));
    assert.equal(nonRepo.ok, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("createPR 守卫：非仓库 / 主分支 / 无远端 依次给出明确原因", async () => {
  const notRepo = await createPRTool.execute({ title: "t", body: "b" }, ctx(os.tmpdir()));
  assert.equal(notRepo.ok, false);
  assert.match(notRepo.output, /不是 git 仓库/);

  const dir = await tempRepo();
  try {
    const onMain = await createPRTool.execute({ title: "t", body: "b" }, ctx(dir));
    assert.equal(onMain.ok, false);
    assert.match(onMain.output, /特性分支/);

    await gitBranchTool.execute({ name: "feat/pr" }, ctx(dir));
    const noRemote = await createPRTool.execute({ title: "t", body: "b" }, ctx(dir));
    assert.equal(noRemote.ok, false);
    assert.match(noRemote.output, /origin 远端/);

    const noTitle = await createPRTool.execute({ title: "  ", body: "b" }, ctx(dir));
    assert.equal(noTitle.ok, false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

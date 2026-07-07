// git worktree 隔离：在一个独立的 git 工作树（新分支）里运行 Agent，
// 改动不影响当前分支/工作区，完成后由用户决定合并或丢弃。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as os from "node:os";
import * as path from "node:path";

const execFileAsync = promisify(execFile);

export interface Worktree {
  path: string;
  branch: string;
}

/** 在 repoCwd 所在仓库创建一个新分支的隔离工作树；非 git 仓库会抛错。 */
export async function createWorktree(repoCwd: string): Promise<Worktree> {
  await execFileAsync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: repoCwd });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const branch = `agent/${stamp}`;
  const wtPath = path.join(os.tmpdir(), `agent-worktree-${stamp}-${process.pid}`);
  await execFileAsync("git", ["worktree", "add", "-b", branch, wtPath, "HEAD"], { cwd: repoCwd });
  return { path: wtPath, branch };
}

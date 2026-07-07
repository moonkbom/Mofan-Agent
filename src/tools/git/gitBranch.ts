// gitBranch 工具：新建/切换分支（PR 工作流第一步：先离开主分支再动手改）。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Tool } from "../types.js";
import { CMD_TIMEOUT_MS } from "../shared/constants.js";

const execFileAsync = promisify(execFile);

/** 分支名白名单：字母数字与 . _ / -，不允许以 - 或 . 开头（防参数注入与非法引用名）。 */
const BRANCH_RE = /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/;

export const gitBranchTool: Tool = {
  name: "gitBranch",
  description:
    "新建并切换到分支（create=true，默认），或切换到已有分支（create=false）。做一组改动前先建特性分支，之后可用 createPR 提合并请求。",
  parameters: {
    type: "OBJECT",
    properties: {
      name: { type: "STRING", description: "分支名，如 feat/login-fix" },
      create: { type: "BOOLEAN", description: "true=新建并切换（默认），false=切换到已有分支" },
    },
    required: ["name"],
  },
  async execute(args, ctx) {
    const name = typeof args.name === "string" ? args.name.trim() : "";
    if (!BRANCH_RE.test(name)) return { ok: false, output: "分支名不合法（只允许字母数字与 . _ / -，且不能以 - 或 . 开头）" };
    const create = args.create !== false;
    try {
      await execFileAsync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: ctx.cwd });
    } catch {
      return { ok: false, output: "当前目录不是 git 仓库" };
    }
    try {
      const cmd = create ? ["checkout", "-b", name] : ["checkout", name];
      await execFileAsync("git", cmd, { cwd: ctx.cwd, timeout: CMD_TIMEOUT_MS });
      const { stdout } = await execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd: ctx.cwd, timeout: CMD_TIMEOUT_MS });
      return { ok: true, output: `已${create ? "新建并" : ""}切换到分支：${stdout.trim()}` };
    } catch (err) {
      const e = err as { stderr?: string; message?: string };
      return { ok: false, output: `分支操作失败：${(e.stderr || e.message || String(err)).trim().slice(0, 500)}` };
    }
  },
};

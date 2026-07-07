// gitInfo 工具：只读 git（查看状态/改动/历史），不改动仓库。用 execFile 传参，杜绝 shell 注入。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Tool } from "../types.js";
import { CMD_TIMEOUT_MS, CMD_MAX_BUFFER } from "../shared/constants.js";

const execFileAsync = promisify(execFile);

/** gitInfo 允许的只读子命令。 */
const READ_ONLY_GIT: ReadonlySet<string> = new Set([
  "status", "diff", "log", "show", "branch", "remote",
  "blame", "tag", "describe", "rev-parse", "ls-files", "shortlog", "reflog",
]);

/** 只读 git：查看状态/改动/历史，不改动仓库。用 execFile 传参，杜绝 shell 注入。 */
export const gitInfoTool: Tool = {
  name: "gitInfo",
  description:
    "运行只读 git 命令查看仓库状态/改动/历史（如 status、diff、log、show、branch）。不会改动仓库；改动类操作请用 gitCommit 或 executeCommand。",
  parameters: {
    type: "OBJECT",
    properties: {
      command: {
        type: "STRING",
        description: 'git 子命令及参数，如 "status"、"diff HEAD"、"log --oneline -10"',
      },
    },
    required: ["command"],
  },
  async execute(args, ctx) {
    const command = typeof args.command === "string" ? args.command.trim() : "";
    if (command.length === 0) return { ok: false, output: "参数 command 必须为非空字符串" };
    const parts = command.split(/\s+/).filter(Boolean);
    const sub = parts[0] ?? "";
    if (!READ_ONLY_GIT.has(sub)) {
      return {
        ok: false,
        output: `gitInfo 只允许只读子命令（${[...READ_ONLY_GIT].join("/")}）。改动类操作请用 gitCommit 或 executeCommand。`,
      };
    }
    try {
      const { stdout, stderr } = await execFileAsync("git", parts, {
        cwd: ctx.cwd,
        timeout: CMD_TIMEOUT_MS,
        maxBuffer: CMD_MAX_BUFFER,
      });
      return { ok: true, output: (stdout || stderr).trim() || "(无输出)" };
    } catch (err) {
      const e = err as { stderr?: string; stdout?: string; message?: string };
      return {
        ok: false,
        output: `git 执行失败：${(e.stderr || e.stdout || e.message || String(err)).trim()}`,
      };
    }
  },
};

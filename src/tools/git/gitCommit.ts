// gitCommit 工具：提交改动。默认不自动暂存（addAll=false），含密钥/凭证检测。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Tool } from "../types.js";
import { CMD_TIMEOUT_MS, CMD_MAX_BUFFER } from "../shared/constants.js";
import { findSensitiveStagedFiles } from "../shared/sensitive.js";

const execFileAsync = promisify(execFile);

/** 提交改动：默认不自动暂存（addAll=false），需先用 executeCommand 运行 git add 或设 addAll=true。 */
export const gitCommitTool: Tool = {
  name: "gitCommit",
  description:
    "提交改动：默认不自动暂存（addAll=false），需先用 executeCommand 运行 git add 或设 addAll=true。提交前会检测暂存区是否含疑似密钥/凭证文件，命中则拒绝。只在本地提交，不会推送到远端。",
  parameters: {
    type: "OBJECT",
    properties: {
      message: { type: "STRING", description: "提交信息" },
      addAll: { type: "BOOLEAN", description: "是否先 git add -A 暂存全部改动，默认 false（避免误提交敏感文件）" },
    },
    required: ["message"],
  },
  async execute(args, ctx) {
    const message = typeof args.message === "string" ? args.message.trim() : "";
    if (message.length === 0) return { ok: false, output: "参数 message 必须为非空字符串" };
    const addAll = args.addAll === true; // 默认 false：不自动暂存，避免误提交敏感文件
    try {
      await execFileAsync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: ctx.cwd });
    } catch {
      return { ok: false, output: "当前目录不是 git 仓库" };
    }
    try {
      if (addAll) {
        await execFileAsync("git", ["add", "-A"], { cwd: ctx.cwd, timeout: CMD_TIMEOUT_MS });
      }
      // 密钥/凭证检测：扫描暂存区，命中则拒绝提交。
      const sensitive = await findSensitiveStagedFiles(ctx.cwd).catch(() => [] as string[]);
      if (sensitive.length > 0) {
        // 若本次用了 addAll 暂存了全部，回退暂存避免敏感文件残留。
        if (addAll) {
          await execFileAsync("git", ["reset"], { cwd: ctx.cwd, timeout: CMD_TIMEOUT_MS }).catch(() => {});
        }
        return {
          ok: false,
          output: `检测到暂存区含疑似密钥/凭证文件，已拒绝提交：\n${sensitive.join("\n")}\n请移除这些文件或将其加入 .gitignore 后再提交。`,
        };
      }
      const { stdout } = await execFileAsync("git", ["commit", "-m", message], {
        cwd: ctx.cwd,
        timeout: CMD_TIMEOUT_MS,
        maxBuffer: CMD_MAX_BUFFER,
      });
      return { ok: true, output: stdout.trim() || "已提交" };
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      return {
        ok: false,
        output: `提交失败：${(e.stdout || e.stderr || e.message || String(err)).trim()}`,
      };
    }
  },
};

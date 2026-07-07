// executeCommand 工具：在终端执行命令，带黑名单过滤与超时。

import { exec } from "node:child_process";
import { promisify } from "node:util";
import type { Tool } from "../types.js";
import { CMD_TIMEOUT_MS, CMD_MAX_BUFFER } from "../shared/constants.js";
import { findDangerous } from "../shared/dangerous.js";

const execAsync = promisify(exec);

/** 在终端执行命令，带黑名单过滤与超时。 */
export const executeCommandTool: Tool = {
  name: "executeCommand",
  description:
    "在持久化的本地终端会话中执行一条 shell 命令并返回输出（cd、export 等状态会跨命令保留）。危险命令会被拒绝。长驻进程（如 dev server）请用 bgStart 而非本工具。",
  parameters: {
    type: "OBJECT",
    properties: {
      command: { type: "STRING", description: "要执行的命令" },
    },
    required: ["command"],
  },
  async execute(args, ctx) {
    const command = typeof args.command === "string" ? args.command.trim() : "";
    if (command.length === 0) {
      return { ok: false, output: "参数 command 必须为非空字符串" };
    }

    const danger = findDangerous(command);
    if (danger) {
      return {
        ok: false,
        output: `已拒绝执行命令（命中黑名单：${danger}）：${command}`,
      };
    }

    // 优先用持久化 shell（保留 cd/env）；无则回退到一次性 exec。
    if (ctx.shell) {
      const r = await ctx.shell.run(command, CMD_TIMEOUT_MS);
      const body = r.output.length > 0 ? r.output : "(无输出)";
      if (r.timedOut) {
        return { ok: false, output: `命令超时（>${CMD_TIMEOUT_MS}ms），已重置终端会话。\n${body}` };
      }
      if (r.code === 0) return { ok: true, output: body };
      return { ok: false, output: `命令失败（退出码 ${r.code}）\n${body}` };
    }

    try {
      const { stdout, stderr } = await execAsync(command, {
        cwd: ctx.cwd,
        timeout: CMD_TIMEOUT_MS,
        maxBuffer: CMD_MAX_BUFFER,
      });
      let output = stdout;
      if (stderr && stderr.length > 0) {
        output += `${output.length > 0 ? "\n" : ""}[stderr]\n${stderr}`;
      }
      return { ok: true, output: output.length > 0 ? output : "(无输出)" };
    } catch (err) {
      // exec 在非零退出码时也会抛错，但 stdout/stderr 仍在 err 对象上。
      const e = err as NodeJS.ErrnoException & {
        stdout?: string;
        stderr?: string;
        code?: number | string;
        killed?: boolean;
      };
      if (e.killed) {
        return { ok: false, output: `命令超时（>${CMD_TIMEOUT_MS}ms）` };
      }
      let output = `命令失败（退出码 ${e.code ?? "?"})`;
      if (e.stdout) output += `\n[stdout]\n${e.stdout}`;
      if (e.stderr) output += `\n[stderr]\n${e.stderr}`;
      return { ok: false, output };
    }
  },
};

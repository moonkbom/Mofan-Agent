// bgStart 工具：在后台启动一个长驻进程（如 npm run dev、服务器），立即返回进程 id。

import type { Tool } from "../types.js";
import { findDangerous } from "../shared/dangerous.js";

/** 启动后台进程（长驻，如 dev server）。 */
export const bgStartTool: Tool = {
  name: "bgStart",
  description:
    "在后台启动一个长驻进程（如 npm run dev、服务器等），立即返回进程 id，不阻塞。之后用 bgOutput 读输出、bgStop 停止。危险命令会被拒绝。",
  parameters: {
    type: "OBJECT",
    properties: { command: { type: "STRING", description: "要在后台运行的命令" } },
    required: ["command"],
  },
  async execute(args, ctx) {
    const command = typeof args.command === "string" ? args.command.trim() : "";
    if (command.length === 0) return { ok: false, output: "参数 command 必须为非空字符串" };
    if (!ctx.background) return { ok: false, output: "后台进程功能不可用" };
    const danger = findDangerous(command);
    if (danger) return { ok: false, output: `已拒绝（命中黑名单：${danger}）：${command}` };
    const id = ctx.background.start(command, ctx.cwd);
    return { ok: true, output: `已在后台启动，进程 id=${id}。用 bgOutput 查看输出、bgStop 停止。` };
  },
};

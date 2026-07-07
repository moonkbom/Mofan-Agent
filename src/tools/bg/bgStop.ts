// bgStop 工具：停止指定的后台进程。

import type { Tool } from "../types.js";

/** 停止后台进程。 */
export const bgStopTool: Tool = {
  name: "bgStop",
  description: "停止指定的后台进程。",
  parameters: {
    type: "OBJECT",
    properties: { id: { type: "STRING", description: "后台进程 id" } },
    required: ["id"],
  },
  async execute(args, ctx) {
    const id = typeof args.id === "string" ? args.id.trim() : "";
    if (!ctx.background) return { ok: false, output: "后台进程功能不可用" };
    return ctx.background.stop(id)
      ? { ok: true, output: `已停止后台进程 ${id}` }
      : { ok: false, output: `未找到后台进程：${id}` };
  },
};

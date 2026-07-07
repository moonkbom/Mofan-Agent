// bgList 工具：列出当前所有后台进程及其状态。

import type { Tool } from "../types.js";

/** 列出后台进程。 */
export const bgListTool: Tool = {
  name: "bgList",
  description: "列出当前所有后台进程及其状态。",
  parameters: { type: "OBJECT", properties: {}, required: [] },
  async execute(_args, ctx) {
    if (!ctx.background) return { ok: false, output: "后台进程功能不可用" };
    const list = ctx.background.list();
    if (list.length === 0) return { ok: true, output: "(无后台进程)" };
    return {
      ok: true,
      output: list.map((p) => `${p.id} [${p.done ? "已结束" : "运行中"}] ${p.command}`).join("\n"),
    };
  },
};

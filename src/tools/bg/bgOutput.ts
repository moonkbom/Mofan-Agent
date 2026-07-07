// bgOutput 工具：读取指定后台进程自上次以来的新增输出，并报告其是否已结束。

import type { Tool } from "../types.js";

/** 读取后台进程的新增输出。 */
export const bgOutputTool: Tool = {
  name: "bgOutput",
  description: "读取指定后台进程自上次以来的新增输出，并报告其是否已结束。",
  parameters: {
    type: "OBJECT",
    properties: { id: { type: "STRING", description: "后台进程 id（bgStart 返回的）" } },
    required: ["id"],
  },
  async execute(args, ctx) {
    const id = typeof args.id === "string" ? args.id.trim() : "";
    if (!ctx.background) return { ok: false, output: "后台进程功能不可用" };
    const r = ctx.background.read(id);
    if (!r.found) return { ok: false, output: `未找到后台进程：${id}` };
    const status = r.done ? `已结束（退出码 ${r.code ?? "?"}）` : "运行中";
    const out = (r.output ?? "").trim();
    return { ok: true, output: `[${status}]\n${out || "(暂无新增输出)"}` };
  },
};

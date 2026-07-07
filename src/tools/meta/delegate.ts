// delegate 工具：把相对独立的调研/分析子任务交给只读子 Agent 处理。

import type { Tool } from "../types.js";

/** 把相对独立的调研/分析子任务交给只读子 Agent 处理。 */
export const delegateTool: Tool = {
  name: "delegate",
  description:
    "把一个相对独立的子任务交给子 Agent 处理，返回它的结论（隔离上下文）。可选 agent 指定子 Agent 类型（见系统提示里的可用列表）；省略则用只读调研子 Agent（只读取/搜索/联网）。子 Agent 看不到当前对话，task 要写得自洽完整。",
  parameters: {
    type: "OBJECT",
    properties: {
      task: { type: "STRING", description: "交给子 Agent 的完整、自洽的任务描述" },
      agent: { type: "STRING", description: "可选：子 Agent 类型名（见系统提示的可用列表）" },
    },
    required: ["task"],
  },
  async execute(args, ctx) {
    const task = typeof args.task === "string" ? args.task.trim() : "";
    if (task.length === 0) return { ok: false, output: "参数 task 必须为非空字符串" };
    if (!ctx.delegate) return { ok: false, output: "子 Agent 不可用（未注入调度器）" };
    const agentName = typeof args.agent === "string" && args.agent.trim() ? args.agent.trim() : undefined;
    try {
      const result = await ctx.delegate(task, agentName);
      return { ok: true, output: result };
    } catch (err) {
      return { ok: false, output: `子 Agent 失败：${err instanceof Error ? err.message : String(err)}` };
    }
  },
};

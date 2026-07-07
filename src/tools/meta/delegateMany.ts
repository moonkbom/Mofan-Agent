// delegateMany 工具：把多个子任务并行交给子 Agent 处理。

import type { Tool } from "../types.js";

/** 把多个子任务并行交给子 Agent 处理。 */
export const delegateManyTool: Tool = {
  name: "delegateMany",
  description:
    "把多个相对独立的子任务并行交给子 Agent 处理，返回各自结论。适合可同时进行的调研/实现子任务。每项可选 agent 指定子 Agent 类型。",
  parameters: {
    type: "OBJECT",
    properties: {
      tasks: {
        type: "ARRAY",
        description: "要并行处理的子任务",
        items: {
          type: "OBJECT",
          properties: {
            task: { type: "STRING", description: "自洽完整的任务描述" },
            agent: { type: "STRING", description: "可选：子 Agent 类型名" },
          },
          required: ["task"],
        },
      },
    },
    required: ["tasks"],
  },
  async execute(args, ctx) {
    const raw = args.tasks;
    if (!Array.isArray(raw) || raw.length === 0) return { ok: false, output: "参数 tasks 必须为非空数组" };
    if (!ctx.delegate) return { ok: false, output: "子 Agent 不可用（未注入调度器）" };
    const items = raw
      .map((t) => {
        const o = (t ?? {}) as Record<string, unknown>;
        return {
          task: typeof o.task === "string" ? o.task.trim() : "",
          agent: typeof o.agent === "string" && o.agent.trim() ? o.agent.trim() : undefined,
        };
      })
      .filter((x) => x.task.length > 0);
    if (items.length === 0) return { ok: false, output: "没有有效的子任务" };
    try {
      const delegate = ctx.delegate;
      const results = await Promise.all(items.map((it) => delegate(it.task, it.agent)));
      const out = results
        .map((r, i) => `# 子任务 ${i + 1}${items[i]?.agent ? `（${items[i]!.agent}）` : ""}\n${r}`)
        .join("\n\n");
      return { ok: true, output: out };
    } catch (err) {
      return { ok: false, output: `并行子 Agent 失败：${err instanceof Error ? err.message : String(err)}` };
    }
  },
};

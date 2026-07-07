// updatePlan 工具：维护任务待办清单（多步骤任务用，边做边更新状态）。

import type { Tool, Todo, TodoStatus } from "../types.js";
import { formatPlan } from "../../plan.js";

/** 维护任务待办清单（多步骤任务用，边做边更新状态）。 */
const VALID_STATUS: ReadonlySet<string> = new Set(["pending", "in_progress", "completed"]);

export const updatePlanTool: Tool = {
  name: "updatePlan",
  description:
    "维护任务待办清单：遇到多步骤任务时用它列出计划，每完成一步就更新状态。每次传入完整清单（覆盖之前的）。",
  parameters: {
    type: "OBJECT",
    properties: {
      todos: {
        type: "ARRAY",
        description: "完整的待办清单（每次传全量）",
        items: {
          type: "OBJECT",
          properties: {
            content: { type: "STRING", description: "这一步要做什么" },
            status: {
              type: "STRING",
              description: "状态",
              enum: ["pending", "in_progress", "completed"],
            },
          },
          required: ["content", "status"],
        },
      },
    },
    required: ["todos"],
  },
  async execute(args, ctx) {
    const raw = args.todos;
    if (!Array.isArray(raw)) return { ok: false, output: "参数 todos 必须为数组" };
    const todos: Todo[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      const content = typeof o.content === "string" ? o.content.trim() : "";
      const s = typeof o.status === "string" ? o.status : "pending";
      const status: TodoStatus = VALID_STATUS.has(s) ? (s as TodoStatus) : "pending";
      if (content) todos.push({ content, status });
    }
    if (todos.length === 0) return { ok: false, output: "todos 为空或格式不正确" };
    ctx.plan?.set(todos);
    return { ok: true, output: formatPlan(todos) };
  },
};

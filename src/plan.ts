// 任务计划：模型用 updatePlan 工具维护一份待办清单，边做边更新状态（类似 Claude Code 的 todo）。
// PlanStore 保存当前计划供 /plan 展示；formatPlan 负责统一渲染。

import type { Todo, PlanStore as IPlanStore } from "./tools/types.js";

const GLYPH: Record<Todo["status"], string> = {
  completed: "[✓]",
  in_progress: "[▶]",
  pending: "[ ]",
};

/** 把待办清单渲染成带勾选框的文本。 */
export function formatPlan(todos: Todo[]): string {
  const done = todos.filter((t) => t.status === "completed").length;
  const doing = todos.filter((t) => t.status === "in_progress").length;
  const lines = todos.map((t) => `${GLYPH[t.status]} ${t.content}`);
  return `📋 任务计划（共 ${todos.length} 项 · 完成 ${done} · 进行中 ${doing}）\n${lines.join("\n")}`;
}

/** 保存当前会话的计划，供工具写入、/plan 读取。 */
export class PlanStore implements IPlanStore {
  private todos: Todo[] = [];

  set(todos: Todo[]): void {
    this.todos = todos;
  }

  get isEmpty(): boolean {
    return this.todos.length === 0;
  }

  format(): string {
    return formatPlan(this.todos);
  }
}

// 消息视图模型（Codex UI Design Spec v1 §3）：
// 把 store 的 Turn 归类为 text / code / diff 三种可视类型，并给出每条 AI 消息的操作按钮定义。
import type { Turn } from "@/types";

export type MessageVisual = "text" | "code" | "diff";

/** 文本里是否带 ```diff 围栏块（决定 Apply Patch 按钮是否可用） */
export function hasDiffBlock(text: string): boolean {
  return /```(diff|patch)\b/.test(text);
}

/** 工具输出是否长得像 diff（用于 diff 高亮渲染） */
export function looksLikeDiff(s: string): boolean {
  return /(^|\n)@@ /.test(s) || (/(^|\n)\+/.test(s) && /(^|\n)-/.test(s));
}

/** 归类一条回合的可视类型 */
export function classifyTurn(t: Turn): MessageVisual {
  if (t.kind === "tool" && t.output && looksLikeDiff(t.output)) return "diff";
  if (t.text && /```/.test(t.text)) return "code";
  return "text";
}

/** AI 消息底部操作条（Spec §3：Apply Patch / Run / Explain / Revert） */
export interface MessageAction {
  id: "apply" | "run" | "explain" | "revert";
  label: string;
  /** 点击后发给 Agent 的指令；revert 走本地撤销不发模型 */
  prompt?: (text: string) => string;
  /** 是否可用（如 Apply 仅在带 diff 块时可用） */
  enabled: (t: Turn) => boolean;
}

export const MESSAGE_ACTIONS: MessageAction[] = [
  {
    id: "apply",
    label: "Apply Patch",
    enabled: (t) => !!t.text && hasDiffBlock(t.text),
    prompt: (text) => {
      const m = text.match(/```(?:diff|patch)\n([\s\S]*?)```/);
      return `请把下面这个补丁准确应用到对应文件（用 editFile/applyPatch 工具，逐块核对上下文），应用后简单验证：\n\`\`\`diff\n${m ? m[1] : text}\n\`\`\``;
    },
  },
  {
    id: "run",
    label: "Run",
    enabled: () => true,
    prompt: () => "运行本项目（未设置命令就从 package.json/README 推断），失败则按 跑→修→重跑 循环修到通过。",
  },
  {
    id: "explain",
    label: "Explain",
    enabled: (t) => !!t.text,
    prompt: (text) => `用通俗中文解释你上一条回复里的方案与代码，重点讲“为什么这么做”：\n> ${text.slice(0, 400)}`,
  },
  { id: "revert", label: "Revert", enabled: () => true },
];

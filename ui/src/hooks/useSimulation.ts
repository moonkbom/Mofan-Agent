// useSimulation：浏览器演示模式（无 Electron agentAPI 时）。
// 用一段脚本化的时间线往对话线程里注入回合，展示完整的 UI 行为。

import { useCallback, useRef } from "react";
import { useStore } from "@/store";
import type { PlanItem } from "@/types";

let idCounter = 0;
const nextId = (p: string) => `${p}-sim${++idCounter}`;
const now = () => Date.now();

const PLAN_STAGES: PlanItem[][] = [
  [
    { id: "p0", content: "分析任务与相关文件", status: "in_progress" },
    { id: "p1", content: "执行代码修改", status: "pending" },
    { id: "p2", content: "运行类型检查验证", status: "pending" },
  ],
  [
    { id: "p0", content: "分析任务与相关文件", status: "completed" },
    { id: "p1", content: "执行代码修改", status: "in_progress" },
    { id: "p2", content: "运行类型检查验证", status: "pending" },
  ],
  [
    { id: "p0", content: "分析任务与相关文件", status: "completed" },
    { id: "p1", content: "执行代码修改", status: "completed" },
    { id: "p2", content: "运行类型检查验证", status: "completed" },
  ],
];

const FINAL_TEXT = `已完成本次任务，共 3 处改动：

1. **重构核心逻辑**：把推理循环拆成更清晰的步骤
2. **优化工具调用链**：减少不必要的文件读取
3. **类型检查通过**：\`npm run typecheck\` 零错误

涉及文件：
- \`src/agent.ts\`（核心改动）
- \`src/tools/builtin.ts\`（注册优化）

建议下一步跑单元测试验证。`;

export function useSimulation() {
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    useStore.getState().endRun(true);
  }, []);

  const at = (ms: number, fn: () => void) => {
    timersRef.current.push(setTimeout(fn, ms));
  };

  const run = useCallback(
    (task: string) => {
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      const s = useStore.getState();
      if (s.aiStatus === "thinking" || s.aiStatus === "executing") return;

      s.addTurn({ id: nextId("turn"), kind: "user", text: task, timestamp: now() });
      s.beginRun(task);
      if (!s.activeConv) s.setActiveConv("sim-conv");

      // 流式"思考"文本
      const botId = nextId("turn");
      at(500, () => {
        useStore.getState().addTurn({ id: botId, kind: "assistant", text: "", streaming: true, timestamp: now() });
      });
      const streamText = "我来分析这个任务。先看一下相关文件的结构，确认改动范围，然后按计划分步执行。";
      streamText.split("").forEach((ch, i) => {
        at(700 + i * 28, () => useStore.getState().appendTurnText(botId, ch));
      });
      at(700 + streamText.length * 28 + 200, () => {
        useStore.getState().updateTurn(botId, { streaming: false });
      });

      // 计划卡
      const planTurnId = nextId("turn");
      at(2400, () => {
        const st = useStore.getState();
        st.setStatus("executing");
        st.setPlan(PLAN_STAGES[0]!);
        st.addTurn({ id: planTurnId, kind: "plan", todos: PLAN_STAGES[0], timestamp: now() });
      });

      // 工具调用序列
      const tools: Array<{ t: number; name: string; args: Record<string, unknown>; out: string; dur: number }> = [
        { t: 3200, name: "readFile", args: { filePath: "src/agent.ts" }, out: "读取成功（230 行）", dur: 23 },
        { t: 4600, name: "editFile", args: { filePath: "src/agent.ts" }, out: "替换成功：12 行 → 15 行", dur: 15 },
        { t: 6000, name: "executeCommand", args: { command: "npm run typecheck" }, out: "✓ 类型检查通过（0 errors）", dur: 320 },
      ];
      tools.forEach(({ t, name, args, out, dur }) => {
        const turnId = nextId("turn");
        at(t, () => {
          const st = useStore.getState();
          st.addTurn({ id: turnId, kind: "tool", name, args, timestamp: now() });
          st.addToolCall({ id: nextId("tc"), name, args, status: "running", timestamp: now() });
          st.addLog({ id: nextId("log"), level: "info", message: `工具调用: ${name}`, source: "tools", timestamp: now() });
        });
        at(t + 700, () => {
          const st = useStore.getState();
          st.updateTurn(turnId, { ok: true, output: out });
          st.completeToolCall(name, { status: "success", output: out, duration: dur });
          st.addActivity({ id: nextId("act"), kind: "tool", title: `${name} 执行完成`, detail: out, timestamp: now() });
        });
      });

      at(5400, () => {
        const st = useStore.getState();
        st.setPlan(PLAN_STAGES[1]!);
        st.updateTurn(planTurnId, { todos: PLAN_STAGES[1] });
      });

      // 最终回复（流式）
      const finalId = nextId("turn");
      at(7200, () => {
        const st = useStore.getState();
        st.setStatus("thinking");
        st.setPlan(PLAN_STAGES[2]!);
        st.updateTurn(planTurnId, { todos: PLAN_STAGES[2] });
        st.addTurn({ id: finalId, kind: "assistant", text: "", streaming: true, timestamp: now() });
      });
      const chunks = FINAL_TEXT.match(/[\s\S]{1,6}/g) || [];
      chunks.forEach((ch, i) => {
        at(7400 + i * 40, () => useStore.getState().appendTurnText(finalId, ch));
      });
      const doneAt = 7400 + chunks.length * 40 + 300;
      at(doneAt, () => {
        const st = useStore.getState();
        st.updateTurn(finalId, { streaming: false });
        // 文件改动汇总卡 + 处理时长（演示）
        st.addTurn({
          id: nextId("turn"),
          kind: "files",
          files: [
            { path: "src/agent.ts", adds: 15, dels: 1, diff: "@@ -12,3 +12,5 @@\n-const loop = old()\n+const loop = optimized()\n+trace(loop)" },
            { path: "src/tools/builtin.ts", adds: 32, dels: 0, diff: "@@ -1,2 +1,4 @@\n+export const extra = true" },
          ],
          timestamp: Date.now(),
        });
        st.addTurn({ id: nextId("turn"), kind: "meta", text: "已处理 12.4s", timestamp: Date.now() });
        st.endRun(true);
        st.updateMetrics({ tokensUsed: st.metrics.tokensUsed + 8500 });
        st.addActivity({ id: nextId("act"), kind: "output", title: "任务完成", detail: "3 处改动 · 类型检查通过", timestamp: now() });
        st.addLog({ id: nextId("log"), level: "info", message: "任务完成", source: "agent", timestamp: now() });
      });
    },
    []
  );

  return { run, clearTimers };
}

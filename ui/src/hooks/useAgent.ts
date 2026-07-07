// useAgent：统一的运行入口。
// 桌面端（Electron，window.agentAPI 存在）→ 真实 Agent 事件流；
// 浏览器开发预览 → 回退到 useSimulation 演示数据。

import { useCallback, useEffect, useMemo } from "react";
import { useSimulation } from "@/hooks/useSimulation";
import { initAgentBridge, isDesktop, sendPrompt, interruptRun } from "@/lib/agentBridge";
import { useStore } from "@/store";

export function useAgent() {
  const desktop = useMemo(isDesktop, []);
  const sim = useSimulation();

  useEffect(() => {
    if (desktop) {
      initAgentBridge();
      return;
    }
    // 演示模式：给面板一点初始内容（StrictMode 下 effect 会跑两次，用标记去重）
    const s = useStore.getState();
    if (s.logs.some((l) => l.id === "boot-1")) return;
    s.updateSession({ model: "Qwen3-Coder（演示）", cwd: "~/demo", connected: true });
    s.setProjects(["/Users/demo/我的项目", "/Users/demo/网站改版"]);
    s.setConvs([
      { id: "sim-1", title: "重构 agent 核心循环", updatedAt: new Date().toISOString() },
      { id: "sim-2", title: "修复登录页样式问题", updatedAt: new Date(Date.now() - 3600e3).toISOString() },
    ]);
    s.setModels(["Qwen3-Coder（演示）", "GPT-5.2-Codex（演示）"]);
    s.addLog({ id: "boot-1", level: "info", message: "演示模式：浏览器预览，未连接桌面端", source: "core", timestamp: Date.now() });
  }, [desktop]);

  const run = useCallback(
    (task: string) => {
      if (desktop) sendPrompt(task);
      else sim.run(task);
    },
    [desktop, sim]
  );

  const stop = useCallback(() => {
    if (desktop) interruptRun();
    else sim.clearTimers();
  }, [desktop, sim]);

  return { run, stop, desktop };
}

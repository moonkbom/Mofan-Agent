// Agent 数据流 Hook（Codex UI Design Spec v1 §7）：
// 初始化桥接并把 UI 需要的实时状态/动作聚合成一个入口。底层完全复用 lib/agentBridge（真实事件流，非模拟）。
import { useEffect } from "react";
import { useStore } from "@/store";
import { initAgentBridge, sendPrompt, interruptRun } from "@/lib/agentBridge";

export function useAgentStream() {
  // 桥接幂等初始化（Electron 桌面环境才生效；纯浏览器预览时静默降级为空态）
  useEffect(() => {
    initAgentBridge();
  }, []);
  const turns = useStore((s) => s.turns);
  const aiStatus = useStore((s) => s.aiStatus);
  const plan = useStore((s) => s.plan);
  const metrics = useStore((s) => s.metrics);
  const session = useStore((s) => s.session);
  return { turns, aiStatus, plan, metrics, session, send: sendPrompt, stop: interruptRun };
}

/* 原生桥的松散访问：listTree / bgList / runProject 等尚未纳入 bridge 类型面的能力。
   统一从这里取，方便以后把它们提升进 AgentAPI 正式接口。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const rawApi = (): any => (window as unknown as { agentAPI?: unknown }).agentAPI;

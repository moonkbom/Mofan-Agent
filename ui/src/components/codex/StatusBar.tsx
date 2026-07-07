// Bottom Status Bar（Spec v1 §5）：连接状态 | Agent 循环状态 | 上下文用量 | 内存。
// 视觉：极矮（26px）、等宽字、低对比 —— 终端+IDE 混合质感。
import { useStore } from "@/store";

export default function StatusBar() {
  const session = useStore((s) => s.session);
  const aiStatus = useStore((s) => s.aiStatus);
  const metrics = useStore((s) => s.metrics);
  const ctxPct = metrics.tokensTotal > 0 ? Math.min(100, Math.round((metrics.tokensUsed / metrics.tokensTotal) * 100)) : 0;

  const Item = ({ children }: { children: React.ReactNode }) => (
    <span className="flex items-center gap-1.5">{children}</span>
  );

  return (
    <footer className="h-[26px] flex items-center gap-4 px-3 bg-codex-panel/90 border-t border-white/[0.08] text-[10.5px] font-mono text-codex-sub select-none">
      {/* 连接状态（本地/远程推理服务） */}
      <Item>
        <span className={session.connected ? "w-1.5 h-1.5 rounded-full bg-emerald-400" : "w-1.5 h-1.5 rounded-full bg-red-400"} />
        {session.connected ? "Connected" : "Disconnected"}
      </Item>
      {/* Agent 循环状态 */}
      <Item>Agent Loop: <span className={aiStatus === "idle" ? "text-codex-dim" : "text-codex-accent"}>{aiStatus.toUpperCase()}</span></Item>
      {/* 上下文用量（等价 Spec 的 Node 计数：反映离自动压缩还有多远） */}
      <Item>Context: {ctxPct}%</Item>
      {/* 内存占用（store 系统指标） */}
      <Item>Memory: {Math.round(metrics.memory)}%</Item>
      <div className="flex-1" />
      <Item>{session.model || ""}</Item>
      <Item>v{session.version || "0.1.0"}</Item>
    </footer>
  );
}

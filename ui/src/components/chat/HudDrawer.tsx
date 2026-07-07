import { motion } from "framer-motion";
import { useStore } from "@/store";
import { STATUS_META, fmtTokens } from "@/lib/status";
import SystemMonitor from "@/components/SystemMonitor";
import ToolCallPanel from "@/components/ToolCallPanel";
import LogStream from "@/components/LogStream";
import Panel from "@/components/Panel";
import { Coins } from "lucide-react";

/** 右侧系统面板（JARVIS 皮肤收纳处）：状态核心 + Token + 监控 + 工具 + 日志 */
export default function HudDrawer() {
  const aiStatus = useStore((s) => s.aiStatus);
  const metrics = useStore((s) => s.metrics);
  const meta = STATUS_META[aiStatus];
  const pct = Math.min(100, (metrics.tokensUsed / Math.max(1, metrics.tokensTotal)) * 100);
  const tokenColor = pct > 80 ? "#FF4473" : pct > 50 ? "#F59E0B" : "#00F0FF";

  return (
    <motion.aside
      initial={{ x: 40, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="w-[300px] shrink-0 h-full flex flex-col gap-3 p-3 border-l border-[#00F0FF]/10 bg-[#0A101C]/70 backdrop-blur-xl overflow-y-auto"
    >
      {/* 状态核心（迷你） */}
      <Panel title="AI CORE" bodyClassName="p-3 flex items-center gap-3" className="shrink-0">
        <div className="relative w-14 h-14 shrink-0" style={{ color: meta.color }}>
          <svg viewBox="0 0 56 56" className="w-full h-full">
            <circle cx="28" cy="28" r="24" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="3 6" opacity="0.5" className="animate-spin-slow" />
            <circle cx="28" cy="28" r="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="26 18" opacity="0.8" className="animate-spin-rev" />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span
              className="w-4 h-4 rounded-full animate-core-breathe"
              style={{ background: `radial-gradient(circle, ${meta.color}dd, ${meta.color}22 70%)`, boxShadow: `0 0 14px ${meta.dim}` }}
            />
          </div>
        </div>
        <div className="leading-tight">
          <div className="font-display text-[11px] tracking-[0.2em]" style={{ color: meta.color, textShadow: `0 0 8px ${meta.color}66` }}>
            {meta.label}
          </div>
          <div className="text-[11px] text-[#5A6478] mt-1">{meta.zh}</div>
        </div>
      </Panel>

      {/* Token 用量 */}
      <Panel title="TOKEN USAGE" icon={<Coins size={11} className="text-[#F59E0B]" />} bodyClassName="p-3" className="shrink-0">
        <div className="flex items-baseline justify-between font-mono text-[12px]">
          <span style={{ color: tokenColor }}>{fmtTokens(metrics.tokensUsed)}</span>
          <span className="text-[#5A6478]">/ {fmtTokens(metrics.tokensTotal)}</span>
        </div>
        <div className="h-1.5 mt-2 rounded-full bg-[#00F0FF]/8 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{ width: `${pct}%`, background: tokenColor, boxShadow: `0 0 6px ${tokenColor}` }}
          />
        </div>
      </Panel>

      {/* 系统监控（sparkline） */}
      <div className="shrink-0 h-44 flex flex-col">
        <SystemMonitor />
      </div>

      {/* 本轮工具调用 */}
      <div className="flex-1 min-h-[140px] flex flex-col">
        <ToolCallPanel />
      </div>

      {/* 系统日志 */}
      <div className="flex-1 min-h-[140px] flex flex-col">
        <LogStream />
      </div>
    </motion.aside>
  );
}

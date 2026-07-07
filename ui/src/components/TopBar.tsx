import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Hexagon, Zap } from "lucide-react";
import { useStore } from "@/store";
import { STATUS_META, fmtTokens, fmtUptime, fmtClock } from "@/lib/status";
import { isDesktop } from "@/lib/agentBridge";
import type { PermMode } from "@/types";

// Electron (macOS hiddenInset) 下给左上角红绿灯按钮留出空间
const TRAFFIC_LIGHT_PAD =
  typeof navigator !== "undefined" && isDesktop() && /Mac/i.test(navigator.platform) ? "pl-[84px]" : "";

const MODE_LABELS: Record<PermMode, string> = {
  ask: "SUPERVISED",
  autoedit: "AUTO-EDIT",
  full: "AUTONOMOUS",
};

export default function TopBar() {
  const { aiStatus, metrics, session, permMode } = useStore();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const meta = STATUS_META[aiStatus];

  return (
    <motion.header
      initial={{ y: -56, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className={`relative z-20 h-14 glass-panel border-b border-[#00F0FF]/15 flex items-center px-4 gap-5 shrink-0 ${TRAFFIC_LIGHT_PAD}`}
      style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
    >
      {/* 品牌区 */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="relative w-8 h-8 flex items-center justify-center">
          <Hexagon size={30} className="absolute text-[#00F0FF]/40 animate-spin-slower" />
          <Zap size={13} className="text-[#00F0FF] text-glow-cyan" />
        </div>
        <div className="leading-tight">
          <div className="font-display text-[13px] tracking-[0.22em] text-[#E8ECF1]">
            AGENT <span className="text-[#00F0FF] text-glow-cyan">CORE</span>
          </div>
          <div className="font-mono text-[8px] tracking-[0.3em] text-[#5A6478]">
            N.E.X.U.S INTERFACE
          </div>
        </div>
      </div>

      {/* 状态分段 */}
      <div className="flex items-center gap-5 flex-1 min-w-0 overflow-hidden">
        <Seg label="SYSTEM STATUS">
          <span className="flex items-center gap-1.5">
            <i
              className={`w-1.5 h-1.5 rounded-full ${session.connected ? "bg-[#00FF88]" : "bg-[#FF4473] animate-critical"}`}
              style={{ boxShadow: `0 0 8px ${session.connected ? "#00FF88" : "#FF4473"}` }}
            />
            <b className={`font-mono text-[11px] ${session.connected ? "text-[#00FF88]" : "text-[#FF4473]"}`}>
              {session.connected ? "ONLINE" : "OFFLINE"}
            </b>
          </span>
        </Seg>

        <Seg label="AI MODEL">
          <b className="font-mono text-[11px] text-[#E8ECF1] truncate max-w-[180px]" title={session.model}>
            {session.model}
          </b>
        </Seg>

        <Seg label="AI STATE">
          <span className="flex items-center gap-1.5">
            <motion.i
              key={aiStatus}
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}` }}
              animate={{ opacity: aiStatus === "idle" ? 1 : [1, 0.35, 1] }}
              transition={{ repeat: aiStatus === "idle" ? 0 : Infinity, duration: 1.2 }}
            />
            <b className="font-mono text-[11px]" style={{ color: meta.color }}>
              {meta.label}
            </b>
          </span>
        </Seg>

        <Seg label="MODE" className="hidden lg:block">
          <b className="font-mono text-[11px] text-[#F59E0B]">{MODE_LABELS[permMode]}</b>
        </Seg>

        <Seg label="LATENCY" className="hidden xl:block">
          <b className="font-mono text-[11px] text-[#00F0FF]">{Math.round(metrics.latency)}ms</b>
        </Seg>

        <Seg label="TOKENS">
          <b className="font-mono text-[11px] text-[#A855F7]">{fmtTokens(metrics.tokensUsed)}</b>
        </Seg>

        <Seg label="UPTIME" className="hidden xl:block">
          <b className="font-mono text-[11px] text-[#8892A4]">{fmtUptime(session.startedAt, now.getTime())}</b>
        </Seg>
      </div>

      {/* 时钟 */}
      <div className="text-right shrink-0 leading-tight">
        <div className="font-display text-lg text-[#00F0FF] text-glow-cyan tracking-widest tabular-nums">
          {fmtClock(now)}
        </div>
        <div className="font-mono text-[9px] text-[#5A6478] tracking-[0.25em]">
          {now.toISOString().slice(0, 10)}
        </div>
      </div>
    </motion.header>
  );
}

function Seg({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`hud-seg leading-tight shrink-0 ${className ?? ""}`}>
      <div className="font-mono text-[8px] tracking-[0.2em] text-[#5A6478] mb-0.5">{label}</div>
      {children}
    </div>
  );
}

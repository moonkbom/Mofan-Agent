import { motion } from "framer-motion";
import { BrainCircuit, Radio } from "lucide-react";
import { useStore } from "@/store";
import { STATUS_META } from "@/lib/status";
import Panel from "@/components/Panel";

/** AI 核心可视化：旋转光环 + 中心脉冲，颜色随 AI 状态联动 */
export default function CoreVisualization() {
  const { aiStatus, currentTask, loops, metrics, toolCalls, lastRunMs, session } = useStore();
  const meta = STATUS_META[aiStatus];
  const busy = aiStatus === "thinking" || aiStatus === "executing";

  const okCalls = toolCalls.filter((c) => c.status === "success").length;
  const doneCalls = toolCalls.filter((c) => c.status === "success" || c.status === "error").length;
  const confidence = aiStatus === "error" ? 41.2 : doneCalls === 0 ? 98.3 : (okCalls / doneCalls) * 100;

  return (
    <Panel
      title="AI CORE VISUALIZATION"
      icon={<BrainCircuit size={11} className="text-[#00F0FF]" />}
      right={
        <span className={`flex items-center gap-1 font-mono text-[9px] ${busy ? "text-[#FF4473]" : "text-[#5A6478]"}`}>
          <Radio size={9} className={busy ? "animate-critical" : ""} />
          {busy ? "LIVE" : "IDLE"}
        </span>
      }
      bodyClassName="p-3 flex items-stretch gap-3 overflow-hidden"
      className="h-[248px] shrink-0"
    >
      {/* 左：神经链路状态 */}
      <div className="w-44 shrink-0 hidden md:flex flex-col justify-center gap-3">
        <StatCard label="NEURAL LINK">
          <Row k="MODEL" v={session.model.length > 16 ? session.model.slice(0, 15) + "…" : session.model} />
          <Row k="MESSAGES" v={String(session.messages)} />
          <Row k="LOOP" v={loops.max ? `${loops.index} / ${loops.max}` : "—"} />
        </StatCard>
        <StatCard label="THINKING PROCESS">
          <Row k="STATUS" v={meta.label} color={meta.color} />
          <div className="font-mono text-[9px] text-[#8892A4] leading-relaxed line-clamp-2 mt-1" title={currentTask}>
            {currentTask}
          </div>
        </StatCard>
      </div>

      {/* 中：核心 */}
      <div className="flex-1 min-w-0 flex flex-col items-center justify-center" style={{ color: meta.color }}>
        <div className="relative w-[190px] h-[190px]">
          <CoreRings busy={busy} />
          {/* 中心光球 */}
          <div className="absolute inset-0 flex items-center justify-center">
            <motion.div
              key={aiStatus}
              initial={{ scale: 0.8, opacity: 0.4 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.6 }}
              className="w-16 h-16 rounded-full animate-core-breathe"
              style={{
                background: `radial-gradient(circle, ${meta.color}cc 0%, ${meta.color}33 55%, transparent 75%)`,
                boxShadow: `0 0 40px ${meta.dim}, 0 0 90px ${meta.dim}`,
              }}
            />
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <BrainCircuit size={26} className="text-[#0B0F1A] drop-shadow" strokeWidth={2.2} />
          </div>
        </div>
        <motion.div
          key={meta.label}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="font-display text-[11px] tracking-[0.35em] mt-1"
          style={{ color: meta.color, textShadow: `0 0 10px ${meta.color}` }}
        >
          {meta.label}
        </motion.div>
      </div>

      {/* 右：运行仪表 */}
      <div className="w-44 shrink-0 hidden md:flex flex-col justify-center gap-3">
        <GaugeCard label="POWER LEVEL" value={Math.round(metrics.cpu)} unit="%" color="#00F0FF" />
        <GaugeCard label="CONFIDENCE" value={Math.round(confidence * 10) / 10} unit="%" color="#A855F7" />
        <GaugeCard
          label="RESPONSE TIME"
          value={lastRunMs ? Math.round(lastRunMs / 100) / 10 : 0}
          unit="s"
          color="#00FF88"
          max={lastRunMs ? Math.max(10, lastRunMs / 1000) : 10}
        />
      </div>
    </Panel>
  );
}

/** 多层旋转环（SVG，颜色继承 currentColor） */
function CoreRings({ busy }: { busy: boolean }) {
  return (
    <svg viewBox="0 0 200 200" className="absolute inset-0 w-full h-full">
      {/* 刻度环 */}
      <g opacity="0.35" className={busy ? "animate-spin-slower" : ""}>
        {Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * Math.PI * 2;
          const r1 = 92, r2 = i % 4 === 0 ? 84 : 88;
          return (
            <line
              key={i}
              x1={100 + r1 * Math.cos(a)} y1={100 + r1 * Math.sin(a)}
              x2={100 + r2 * Math.cos(a)} y2={100 + r2 * Math.sin(a)}
              stroke="currentColor" strokeWidth="1"
            />
          );
        })}
      </g>
      {/* 外虚线环 */}
      <circle cx="100" cy="100" r="78" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="4 8" opacity="0.5" className="animate-spin-slow" />
      {/* 弧段环（反向） */}
      <g className="animate-spin-rev">
        <circle cx="100" cy="100" r="64" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="40 28 12 28" opacity="0.7" strokeLinecap="round" />
      </g>
      {/* 内细环 */}
      <circle cx="100" cy="100" r="50" fill="none" stroke="currentColor" strokeWidth="0.8" opacity="0.5" />
      <g className="animate-spin-slow">
        <circle cx="100" cy="100" r="50" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="10 68" opacity="0.9" strokeLinecap="round" />
        {/* 轨道点 */}
        <circle cx="150" cy="100" r="2.5" fill="currentColor" style={{ filter: "drop-shadow(0 0 4px currentColor)" }} />
      </g>
      {/* 十字准线 */}
      <g opacity="0.25">
        <line x1="100" y1="6" x2="100" y2="18" stroke="currentColor" strokeWidth="1" />
        <line x1="100" y1="182" x2="100" y2="194" stroke="currentColor" strokeWidth="1" />
        <line x1="6" y1="100" x2="18" y2="100" stroke="currentColor" strokeWidth="1" />
        <line x1="182" y1="100" x2="194" y2="100" stroke="currentColor" strokeWidth="1" />
      </g>
    </svg>
  );
}

function StatCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border border-[#00F0FF]/12 bg-[#00F0FF]/[0.03] rounded-sm px-2.5 py-2">
      <div className="font-mono text-[8px] tracking-[0.2em] text-[#00F0FF]/60 mb-1.5">{label}</div>
      {children}
    </div>
  );
}

function Row({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="font-mono text-[8px] tracking-[0.15em] text-[#5A6478]">{k}</span>
      <span className="font-mono text-[10px]" style={{ color: color ?? "#E8ECF1" }}>{v}</span>
    </div>
  );
}

/** 竖排刻度仪表（POWER / CONFIDENCE / RESPONSE TIME） */
function GaugeCard({ label, value, unit, color, max = 100 }: { label: string; value: number; unit: string; color: string; max?: number }) {
  const TICKS = 14;
  const on = Math.round(Math.max(0, Math.min(1, value / max)) * TICKS);
  return (
    <div className="border border-[#00F0FF]/12 bg-[#00F0FF]/[0.03] rounded-sm px-2.5 py-2">
      <div className="font-mono text-[8px] tracking-[0.2em] text-[#5A6478] mb-1">{label}</div>
      <div className="font-display text-base leading-none mb-1.5" style={{ color, textShadow: `0 0 8px ${color}66` }}>
        {value}
        <span className="text-[9px] ml-0.5 opacity-70">{unit}</span>
      </div>
      <div className="tick-bar h-3" style={{ "--tick-color": color } as React.CSSProperties}>
        {Array.from({ length: TICKS }, (_, i) => (
          <i key={i} className={i < on ? "on" : ""} style={{ height: `${40 + (i / TICKS) * 60}%` }} />
        ))}
      </div>
    </div>
  );
}

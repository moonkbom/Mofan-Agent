import { HeartPulse, Wifi, MemoryStick, Coins, LineChart } from "lucide-react";
import { useStore } from "@/store";
import { fmtTokens } from "@/lib/status";
import Panel from "@/components/Panel";

/** 底部指标条：五张卡片（健康 / 网络 / 内存 / Token / 性能曲线） */
export default function BottomMetrics() {
  const { metrics, history, session } = useStore();

  const health = Math.max(20, Math.round(100 - (metrics.cpu * 0.35 + metrics.gpu * 0.25 + metrics.memory * 0.15)));
  const tokenPct = Math.min(100, (metrics.tokensUsed / Math.max(1, metrics.tokensTotal)) * 100);
  const tokenColor = tokenPct > 80 ? "#FF4473" : tokenPct > 50 ? "#F59E0B" : "#00F0FF";
  const netQuality = !session.connected ? "OFFLINE" : metrics.latency < 80 ? "EXCELLENT" : metrics.latency < 160 ? "GOOD" : "SLOW";
  const netColor = !session.connected ? "#FF4473" : metrics.latency < 80 ? "#00FF88" : metrics.latency < 160 ? "#F59E0B" : "#FF4473";

  return (
    <div className="h-32 shrink-0 grid grid-cols-5 gap-3">
      {/* 系统健康 */}
      <Panel title="SYSTEM HEALTH" icon={<HeartPulse size={11} className="text-[#00FF88]" />} bodyClassName="p-2 flex items-center gap-3">
        <Ring value={health} color={health > 60 ? "#00FF88" : health > 35 ? "#F59E0B" : "#FF4473"} />
        <div className="font-mono leading-relaxed min-w-0">
          <div className="text-[9px] text-[#5A6478]">STATE</div>
          <div className="text-[11px]" style={{ color: health > 60 ? "#00FF88" : "#F59E0B" }}>
            {health > 60 ? "OPTIMAL" : health > 35 ? "BUSY" : "STRAINED"}
          </div>
        </div>
      </Panel>

      {/* 网络状态 */}
      <Panel title="NETWORK STATUS" icon={<Wifi size={11} className="text-[#00F0FF]" />} bodyClassName="p-2 flex flex-col justify-center gap-1 font-mono">
        <div className="text-[13px] font-display tracking-wider" style={{ color: netColor, textShadow: `0 0 8px ${netColor}66` }}>
          {netQuality}
        </div>
        <div className="flex justify-between text-[9px] text-[#5A6478]">
          <span>LATENCY</span>
          <span className="text-[#00F0FF]">{Math.round(metrics.latency)}ms</span>
        </div>
        <div className="flex justify-between text-[9px] text-[#5A6478] min-w-0">
          <span className="shrink-0">ENDPOINT</span>
          <span className="text-[#8892A4] truncate ml-2" title={session.baseUrl}>
            {(session.baseUrl || "—").replace(/^https?:\/\//, "")}
          </span>
        </div>
      </Panel>

      {/* 内存 */}
      <Panel title="MEMORY USAGE" icon={<MemoryStick size={11} className="text-[#A855F7]" />} bodyClassName="p-2 flex items-center gap-3">
        <Ring value={Math.round(metrics.memory)} color="#A855F7" />
        <div className="font-mono leading-relaxed min-w-0">
          <div className="text-[9px] text-[#5A6478]">CTX BUFFER</div>
          <div className="text-[11px] text-[#C4CEDC]">{Math.round(metrics.memory)}% USED</div>
        </div>
      </Panel>

      {/* Token 用量（真实数据） */}
      <Panel title="TOKEN USAGE" icon={<Coins size={11} className="text-[#F59E0B]" />} bodyClassName="p-2 flex items-center gap-3">
        <Ring value={Math.round(tokenPct)} color={tokenColor} />
        <div className="font-mono leading-relaxed min-w-0">
          <div className="flex justify-between gap-2 text-[9px]">
            <span className="text-[#5A6478]">USED</span>
            <span style={{ color: tokenColor }}>{fmtTokens(metrics.tokensUsed)}</span>
          </div>
          <div className="flex justify-between gap-2 text-[9px]">
            <span className="text-[#5A6478]">WINDOW</span>
            <span className="text-[#8892A4]">{fmtTokens(metrics.tokensTotal)}</span>
          </div>
        </div>
      </Panel>

      {/* 性能曲线 */}
      <Panel title="PERFORMANCE" icon={<LineChart size={11} className="text-[#00F0FF]" />} bodyClassName="p-2">
        <PerfChart data={history.map((h) => h.latency)} />
      </Panel>
    </div>
  );
}

/** 圆环仪表（小号） */
function Ring({ value, color }: { value: number; color: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const off = c - (Math.min(100, value) / 100) * c;
  return (
    <div className="relative w-16 h-16 shrink-0">
      <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(0,240,255,0.1)" strokeWidth="4" />
        <circle
          cx="32" cy="32" r={r} fill="none"
          stroke={color} strokeWidth="4" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={off}
          style={{ filter: `drop-shadow(0 0 4px ${color})`, transition: "stroke-dashoffset 0.8s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center font-display text-xs" style={{ color }}>
        {value}%
      </div>
    </div>
  );
}

/** 延迟曲线：最近 60 秒 */
function PerfChart({ data }: { data: number[] }) {
  const w = 200;
  const h = 56;
  const pts = data.slice(-60);
  const max = Math.max(100, ...pts);
  let path = "";
  if (pts.length >= 2) {
    const step = w / (pts.length - 1);
    path = pts.map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(h - (v / max) * (h - 6) - 3).toFixed(1)}`).join(" ");
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full" preserveAspectRatio="none">
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="0" y1={h * f} x2={w} y2={h * f} stroke="rgba(0,240,255,0.07)" strokeWidth="1" />
      ))}
      {path && (
        <>
          <path d={`${path} L${w},${h} L0,${h} Z`} fill="url(#perfFill)" opacity="0.5" />
          <path d={path} fill="none" stroke="#00F0FF" strokeWidth="1.4" style={{ filter: "drop-shadow(0 0 3px #00F0FF)" }} />
        </>
      )}
      <defs>
        <linearGradient id="perfFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(0,240,255,0.25)" />
          <stop offset="100%" stopColor="transparent" />
        </linearGradient>
      </defs>
    </svg>
  );
}

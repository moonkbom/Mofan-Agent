import { Activity, Cpu, MemoryStick, Wifi, Gauge } from "lucide-react";
import { useStore } from "@/store";
import Panel from "@/components/Panel";
import type { MetricSnapshot } from "@/types";

const ROWS: {
  key: keyof Omit<MetricSnapshot, "t" | "latency">;
  label: string;
  icon: React.ElementType;
  color: string;
}[] = [
  { key: "cpu", label: "CPU USAGE", icon: Cpu, color: "#00F0FF" },
  { key: "gpu", label: "GPU USAGE", icon: Gauge, color: "#FF4473" },
  { key: "memory", label: "MEMORY", icon: MemoryStick, color: "#00FF88" },
  { key: "net", label: "NETWORK", icon: Wifi, color: "#A855F7" },
];

export default function SystemMonitor() {
  const { metrics, history } = useStore();

  return (
    <Panel
      title="SYSTEM MONITOR"
      icon={<Activity size={11} className="text-[#00F0FF]" />}
      bodyClassName="p-2 flex flex-col justify-around gap-1 overflow-hidden"
      className="flex-1"
    >
      {ROWS.map(({ key, label, icon: Icon, color }) => (
        <div key={key} className="flex items-center gap-2">
          <span
            className="w-6 h-6 rounded-sm border flex items-center justify-center shrink-0"
            style={{ borderColor: `${color}33`, color, background: `${color}0d` }}
          >
            <Icon size={11} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between mb-0.5">
              <span className="font-mono text-[8px] tracking-[0.15em] text-[#5A6478]">{label}</span>
              <span className="font-mono text-[10px]" style={{ color }}>
                {Math.round(metrics[key])}%
              </span>
            </div>
            <Sparkline data={history.map((h) => h[key])} color={color} />
          </div>
        </div>
      ))}
    </Panel>
  );
}

/** 迷你趋势线：最近 40 个采样点 */
function Sparkline({ data, color }: { data: number[]; color: string }) {
  const w = 120;
  const h = 16;
  const pts = data.slice(-40);
  let path = "";
  if (pts.length >= 2) {
    const step = w / (pts.length - 1);
    path = pts
      .map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(h - (Math.min(100, v) / 100) * h).toFixed(1)}`)
      .join(" ");
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-4 block" preserveAspectRatio="none">
      <line x1="0" y1={h - 0.5} x2={w} y2={h - 0.5} stroke={`${color}22`} strokeWidth="1" />
      {path && (
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth="1.2"
          style={{ filter: `drop-shadow(0 0 2px ${color})` }}
        />
      )}
    </svg>
  );
}

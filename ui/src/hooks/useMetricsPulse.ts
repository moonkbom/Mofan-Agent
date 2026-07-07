// useMetricsPulse：系统指标的「呼吸」。
// CPU/GPU/内存/网络在渲染进程拿不到真实读数，这里做一个随 AI 状态起伏的
// 平滑随机游走：运行时数值抬升、空闲时回落，用于左侧监控与底部性能曲线。

import { useEffect } from "react";
import { useStore } from "@/store";

function walk(cur: number, target: number, jitter: number, min: number, max: number): number {
  const next = cur + (target - cur) * 0.12 + (Math.random() - 0.5) * jitter;
  return Math.max(min, Math.min(max, next));
}

export function useMetricsPulse() {
  useEffect(() => {
    const timer = setInterval(() => {
      const s = useStore.getState();
      const busy = s.aiStatus === "thinking" || s.aiStatus === "executing";
      const m = s.metrics;
      const next = {
        cpu: walk(m.cpu, busy ? 72 : 14, busy ? 14 : 5, 3, 98),
        gpu: walk(m.gpu, busy ? 64 : 8, busy ? 16 : 4, 2, 97),
        memory: walk(m.memory, busy ? 58 : 36, 4, 10, 92),
        net: walk(m.net, s.aiStatus === "executing" ? 46 : 6, busy ? 12 : 3, 0, 99),
        latency: Math.round(walk(m.latency, busy ? 60 : 38, 10, 8, 240)),
      };
      s.updateMetrics(next);
      s.pushSnapshot({ t: Date.now(), ...next });
    }, 1000);
    return () => clearInterval(timer);
  }, []);
}

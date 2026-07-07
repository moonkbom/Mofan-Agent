// AI 状态 → 颜色 / 文案 的统一映射。整套 UI 的「状态响应变色」都从这里取值。

import type { AIStatus } from "@/types";

export interface StatusMeta {
  label: string;
  zh: string;
  color: string;
  dim: string;
}

export const STATUS_META: Record<AIStatus, StatusMeta> = {
  idle: { label: "STANDBY", zh: "待命", color: "#00FF88", dim: "rgba(0,255,136,0.15)" },
  thinking: { label: "THINKING", zh: "推理中", color: "#A855F7", dim: "rgba(168,85,247,0.15)" },
  executing: { label: "EXECUTING", zh: "执行中", color: "#4A7BFF", dim: "rgba(74,123,255,0.15)" },
  error: { label: "ERROR", zh: "异常", color: "#FF4473", dim: "rgba(255,68,115,0.15)" },
};

export function fmtTokens(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(1) + "K";
  return String(n);
}

export function fmtUptime(startedAt: number, now: number): string {
  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}D ${h}H ${m}M`;
  if (h > 0) return `${h}H ${m}M ${sec}S`;
  return `${m}M ${sec}S`;
}

export function fmtClock(t: Date): string {
  return t.toLocaleTimeString("zh-CN", { hour12: false });
}

/** 缩短路径显示：/Users/x/agent → ~/agent */
export function shortPath(p: string): string {
  const home = p.match(/^\/Users\/[^/]+/);
  const s = home ? p.replace(home[0], "~") : p;
  return s.length > 28 ? "…" + s.slice(-27) : s;
}

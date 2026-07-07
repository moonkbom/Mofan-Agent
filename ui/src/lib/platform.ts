import { isDesktop } from "@/lib/agentBridge";

/** Electron + macOS：需要给左上角红绿灯让位 */
export function isMacDesktop(): boolean {
  return typeof navigator !== "undefined" && isDesktop() && /Mac/i.test(navigator.platform);
}

/** 路径显示名：取最后一段（对非字符串输入防御，避免渲染崩溃） */
export function baseName(p: string): string {
  const s = typeof p === "string" ? p : String(p ?? "");
  const parts = s.replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || s;
}

/** 相对时间：3 分 / 2 时 / 5 天（Codex 会话列表样式） */
export function fmtRelTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "刚刚";
  if (s < 3600) return `${Math.floor(s / 60)} 分`;
  if (s < 86400) return `${Math.floor(s / 3600)} 时`;
  return `${Math.floor(s / 86400)} 天`;
}

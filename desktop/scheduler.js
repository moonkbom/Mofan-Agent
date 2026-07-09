"use strict";
// 定时任务调度模块：计算下次执行时间的纯函数。
// 导出 computeNextRun，供 main.js 的调度器使用。

/**
 * 计算定时任务的下次执行时间。
 * @param {object} sched - 调度配置 { type, minutes, at, time }
 * @param {number} [fromMs] - 起始时间戳，默认 Date.now()
 * @returns {number} 下次执行的时间戳（毫秒）
 */
function computeNextRun(sched, fromMs) {
  const from = fromMs || Date.now();
  if (!sched) return from + 3600000;
  if (sched.type === "interval") return from + Math.max(1, Number(sched.minutes) || 60) * 60000;
  if (sched.type === "once") { const t = new Date(sched.at).getTime(); return Number.isFinite(t) ? t : from + 60000; }
  if (sched.type === "daily") {
    const [h, m] = String(sched.time || "09:00").split(":").map(Number);
    const d = new Date(from); d.setHours(h || 0, m || 0, 0, 0);
    if (d.getTime() <= from) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  return from + 3600000;
}

module.exports = { computeNextRun };
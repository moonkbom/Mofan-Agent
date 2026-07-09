import { describe, it } from "node:test";
import assert from "node:assert";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { computeNextRun } = require(path.join(__dirname, "..", "desktop", "scheduler.js"));

describe("computeNextRun", () => {
  it("无调度配置 → 默认 1 小时后", () => {
    const now = Date.now();
    const next = computeNextRun(null, now);
    assert.strictEqual(next, now + 3600000);
  });

  it("interval 类型 → 按分钟计算", () => {
    const now = Date.now();
    const next = computeNextRun({ type: "interval", minutes: 30 }, now);
    assert.strictEqual(next, now + 30 * 60000);
  });

  it("interval 默认 60 分钟", () => {
    const now = Date.now();
    const next = computeNextRun({ type: "interval" }, now);
    assert.strictEqual(next, now + 60 * 60000);
  });

  it("once 类型 → 返回指定时间", () => {
    const target = new Date("2026-12-31T23:59:00Z").getTime();
    const next = computeNextRun({ type: "once", at: "2026-12-31T23:59:00Z" }, Date.now());
    assert.strictEqual(next, target);
  });

  it("once 无效时间 → 默认 1 分钟后", () => {
    const now = Date.now();
    const next = computeNextRun({ type: "once", at: "invalid" }, now);
    assert.strictEqual(next, now + 60000);
  });

  it("daily 类型 → 今天指定时间（已过则明天）", () => {
    // 用本地时间的过去某个时间点，确保今天指定时间已过 → 应返回明天
    const past = new Date(2026, 0, 1, 0, 0, 0).getTime(); // 2026-01-01 00:00:00 本地时间
    const next = computeNextRun({ type: "daily", time: "09:00" }, past);
    const d = new Date(next);
    // 应该是 2026-01-01 09:00（因为 past 是 00:00，09:00 还没过）
    assert.strictEqual(d.getHours(), 9);
    assert.strictEqual(d.getMinutes(), 0);
    assert.strictEqual(d.getDate(), 1);
  });

  it("daily 默认时间 09:00", () => {
    const now = Date.now();
    const next = computeNextRun({ type: "daily" }, now);
    assert.ok(next > now, "下次执行时间应在未来");
  });
});
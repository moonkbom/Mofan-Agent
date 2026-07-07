import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPlan, PlanStore } from "../src/plan.js";
import { ToolRegistry } from "../src/tools/registry.js";

test("formatPlan renders glyphs and counts", () => {
  const out = formatPlan([
    { content: "a", status: "completed" },
    { content: "b", status: "in_progress" },
    { content: "c", status: "pending" },
  ]);
  assert.ok(out.includes("[✓] a"));
  assert.ok(out.includes("[▶] b"));
  assert.ok(out.includes("[ ] c"));
  assert.ok(out.includes("完成 1"));
  assert.ok(out.includes("进行中 1"));
});

test("updatePlan stores plan and falls back on bad status", async () => {
  const plan = new PlanStore();
  const reg = new ToolRegistry({ cwd: process.cwd(), plan });
  const r = await reg.execute("updatePlan", { todos: [{ content: "x", status: "怪状态" }] });
  // S1-3 后：schema enum 校验层先拦截非法 status，返回 ok=false
  assert.equal(r.ok, false);
  assert.match(r.output, /不在枚举范围|参数校验失败/);
});

test("updatePlan stores plan with valid status", async () => {
  const plan = new PlanStore();
  const reg = new ToolRegistry({ cwd: process.cwd(), plan });
  const r = await reg.execute("updatePlan", { todos: [{ content: "x", status: "pending" }] });
  assert.equal(r.ok, true);
  assert.ok(r.output.includes("[ ] x"));
  assert.ok(plan.format().includes("[ ] x"));
  assert.equal(plan.isEmpty, false);
});

test("updatePlan rejects empty list", async () => {
  const reg = new ToolRegistry({ cwd: process.cwd() });
  const r = await reg.execute("updatePlan", { todos: [] });
  assert.equal(r.ok, false);
});

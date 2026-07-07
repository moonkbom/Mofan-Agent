// HUD 桥接层（agentBridge）单元测试：事件路由 / 后台过滤 / 卡死修复 / 队列 / # 记忆 / permMode 映射。
// 运行：TSX_TSCONFIG_PATH=ui/tsconfig.app.json node --import tsx --test ui/tests/agentBridge.test.ts
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// —— 桌面 API 桩：捕获回调与调用记录 ——
type Cb = (x: any) => void;
const calls: { run: any[]; addMemory: string[]; interrupt: any[] } = { run: [], addMemory: [], interrupt: [] };
let onEventCb: Cb = () => {};
let onDoneCb: Cb = () => {};
let onApprovalCb: Cb = () => {};
const fakeApi = {
  getStatus: async () => ({ model: "m", baseUrl: "b", cwd: "/tmp", version: "0", connected: true, contextTokens: 0, contextWindow: 1000 }),
  listSessions: async () => [],
  listProjects: async () => [],
  listModels: async () => ({ models: ["m"], current: "m" }),
  getSettings: async () => ({ permMode: "default" }),
  onEvent: (cb: Cb) => { onEventCb = cb; },
  onDone: (cb: Cb) => { onDoneCb = cb; },
  onApprovalRequest: (cb: Cb) => { onApprovalCb = cb; },
  run: (...a: any[]) => { calls.run.push(a); },
  interrupt: (...a: any[]) => { calls.interrupt.push(a); },
  sendApproval: () => {},
  addMemory: async (t: string) => { calls.addMemory.push(t); return true; },
};
(globalThis as any).window = { agentAPI: fakeApi };

const { initAgentBridge, sendPrompt, queuedCount } = await import("../src/lib/agentBridge");
const { useStore } = await import("../src/store");

initAgentBridge();
await new Promise((r) => setTimeout(r, 20)); // 等初始化里的异步刷新落定

const baseline = { ...useStore.getState() };
beforeEach(() => {
  useStore.setState({ ...baseline, turns: [], aiStatus: "idle", activeConv: null, plan: [] } as any, true);
  calls.run.length = 0; calls.addMemory.length = 0; calls.interrupt.length = 0;
  // 清空可能残留的队列
  while (queuedCount() > 0) onDoneCb({});
});

const turns = () => useStore.getState().turns as any[];
const status = () => useStore.getState().aiStatus as string;

test("事件路由：run_started + text_delta 产出流式回合", () => {
  useStore.getState().setActiveConv("A");
  onEventCb({ type: "run_started", convId: "A" });
  onEventCb({ type: "loop", index: 1, max: 200, convId: "A" });
  onEventCb({ type: "text_delta", text: "你好", convId: "A" });
  onEventCb({ type: "text_delta", text: "世界", convId: "A" });
  const bot = turns().find((t) => t.kind === "assistant");
  assert.ok(bot, "应有 assistant 回合");
  assert.equal(bot.text, "你好世界");
  assert.equal(status(), "thinking");
});

test("后台对话事件被过滤，不进当前线程", () => {
  useStore.getState().setActiveConv("A");
  onEventCb({ type: "text_delta", text: "串台内容", convId: "B" });
  onEventCb({ type: "notice", text: "别的对话的提示", convId: "B" });
  assert.equal(turns().length, 0, "B 的事件不应进入 A 的视图");
});

test("卡死修复：后台对话跑完（finish 被过滤）后 onDone 兜底放回 idle", () => {
  useStore.getState().setActiveConv("A");
  useStore.getState().beginRun("任务");
  assert.notEqual(status(), "idle");
  onEventCb({ type: "finish", reason: "final", convId: "B" }); // foreign → endRun 不会跑
  onDoneCb({ convId: "B" });
  assert.equal(status(), "idle", "onDone 必须兜底复位，否则永远发不出消息");
});

test("运行中发送 → 排队，跑完自动派发", async () => {
  useStore.getState().setActiveConv("A");
  useStore.getState().beginRun("任务一");
  const ok = sendPrompt("排队的第二条");
  assert.equal(ok, true);
  assert.equal(calls.run.length, 0, "运行中不应直接发");
  assert.equal(queuedCount(), 1);
  assert.ok(turns().some((t) => t.kind === "notice" && String(t.text).includes("已加入队列")));
  onEventCb({ type: "finish", reason: "final", convId: "A" });
  onDoneCb({ convId: "A" });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.run.length, 1, "跑完应自动派发队列");
  assert.equal(calls.run[0][0], "排队的第二条");
  assert.equal(queuedCount(), 0);
});

test("中断清空队列，不再自动外发", () => {
  useStore.getState().setActiveConv("A");
  useStore.getState().beginRun("任务");
  sendPrompt("排队消息");
  assert.equal(queuedCount(), 1);
  onEventCb({ type: "finish", reason: "aborted", convId: "A" });
  assert.equal(queuedCount(), 0, "aborted 应清空队列");
  assert.ok(turns().some((t) => String(t.text || "").includes("排队的消息已取消")));
});

test("# 开头 → 存记忆不发模型", () => {
  const ok = sendPrompt("# 项目统一用 pnpm");
  assert.equal(ok, true);
  assert.equal(calls.run.length, 0);
  assert.deepEqual(calls.addMemory, ["项目统一用 pnpm"]);
  assert.ok(turns().some((t) => String(t.text || "").includes("已记住")));
});

test("permMode 映射：HUD 的 ask 发给后端时变 default", () => {
  useStore.getState().setPermMode("ask" as any);
  sendPrompt("正常消息");
  assert.equal(calls.run.length, 1);
  assert.equal(calls.run[0][2], "default", "后端语义是 default");
});

test("计划卡原地更新而非重复追加", () => {
  useStore.getState().setActiveConv("A");
  onEventCb({ type: "tool_call", name: "updatePlan", args: { todos: [{ content: "步骤1", status: "in_progress" }] }, convId: "A" });
  onEventCb({ type: "tool_call", name: "updatePlan", args: { todos: [{ content: "步骤1", status: "completed" }, { content: "步骤2", status: "in_progress" }] }, convId: "A" });
  const planTurns = turns().filter((t) => t.kind === "plan");
  assert.equal(planTurns.length, 1, "只应有一张计划卡");
  assert.equal(planTurns[0].todos.length, 2);
  assert.equal(planTurns[0].todos[0].status, "completed");
});

test("审批请求进线程并带规则素材", () => {
  onApprovalCb({ id: 7, req: { tool: "executeCommand", title: "执行命令", detail: "$ git status", subject: "git status" } });
  const ap = turns().find((t) => t.kind === "approval");
  assert.ok(ap && ap.approval && ap.approval.id === 7);
  assert.equal(ap.approval.subject, "git status");
});

// agentBridge v2：把 Electron 桌面端（preload.js 的 window.agentAPI）接到 Codex 式对话线程。
//
// 事件 → 线程回合（turns）：
//   text_delta → 流式 assistant 回合（每个 loop 一段，Codex 风格直接进气泡）
//   tool_call  → tool 回合（updatePlan → plan 回合）
//   tool_result→ 补全对应 tool 回合
//   notice     → notice 回合；finish(error) → 错误 notice
//   approval-request → 内联 approval 回合（允许/拒绝/始终允许）
// 同时继续喂 HUD 抽屉的侧数据（toolCalls / logs / plan / activity / metrics）。

import { useStore } from "@/store";
import type { ApprovalRequest, PermMode, PlanItem, SessionMeta, Turn } from "@/types";

/* ═══════ 桌面端 API 类型（preload.js 暴露的子集） ═══════ */

interface AgentEvent {
  type: string;
  convId?: string;
  text?: string;
  name?: string;
  args?: Record<string, unknown>;
  ok?: boolean;
  output?: string;
  index?: number;
  max?: number;
  reason?: string;
  error?: string;
  before?: number;
  after?: number;
  tool?: string;
  title?: string;
  detail?: string;
  loops?: number;
}

interface HistoryContent {
  role: string;
  parts?: Array<{ text?: string }>;
}

interface AgentAPI {
  getStatus: () => Promise<{
    model: string;
    baseUrl: string;
    cwd: string;
    version: string;
    contextTokens: number;
    contextWindow: number;
    connected: boolean;
  }>;
  getSettings: () => Promise<Record<string, unknown>>;
  setSettings: (patch: Record<string, unknown>) => Promise<unknown>;
  listSessions: () => Promise<SessionMeta[]>;
  resumeSession: (id: string) => Promise<{ id: string; history?: HistoryContent[] } | null>;
  newSession: () => Promise<{ id: string | null }>;
  deleteSession: (id: string) => Promise<unknown>;
  renameSession: (id: string, title: string) => Promise<unknown>;
  /** 主进程返回 {path,name,at} 对象数组（旧数据也可能是字符串） */
  listProjects: () => Promise<Array<string | { path: string; name?: string }>>;
  openProject: (dir: string) => Promise<{ cwd: string } | null>;
  selectFolder: () => Promise<{ cwd: string } | null>;
  listModels: () => Promise<{ current: string; models: string[] }>;
  setModel: (m: string) => Promise<unknown>;
  setConnection: (conn: Record<string, unknown>) => Promise<{ connected: boolean; modelCount: number }>;
  optimizePrompt: (text: string) => Promise<string>;
  run: (prompt: string, mode: string, permMode: string, convId?: string) => void;
  addMemory?: (note: string) => Promise<boolean>;
  interrupt: (convId?: string) => void;
  onEvent: (cb: (ev: AgentEvent) => void) => void;
  onDone: (cb: (ctx: { convId?: string; tokens?: number; window?: number }) => void) => void;
  onApprovalRequest: (
    cb: (data: {
      id: number;
      req: { tool: string; title?: string; detail?: string; subject?: string; convId?: string };
    }) => void
  ) => void;
  sendApproval: (id: number, approved: boolean, always?: string) => void;
}

declare global {
  interface Window {
    agentAPI?: AgentAPI;
  }
}

export function isDesktop(): boolean {
  return typeof window !== "undefined" && !!window.agentAPI;
}

const api = (): AgentAPI | undefined => window.agentAPI;

/* ═══════ 内部状态 ═══════ */

let seq = 0;
const nid = (p: string) => `${p}-${++seq}`;
const now = () => Date.now();

// 当前流式 assistant 回合（每个推理 loop 一段）
let curBotId: string | null = null;
let sawDelta = false;

// 本次运行的文件改动追踪（Codex 式「已编辑 N 个文件」汇总卡）
const EDIT_TOOLS = new Set(["writeFile", "editFile", "multiEdit", "applyPatch", "editNotebook"]);
let runEdits = new Map<string, { adds: number; dels: number; diff?: string }>();
let lastDiffByTool: Record<string, string> = {};
let pendingEditPath: Record<string, string> = {};

function diffCounts(diff: string): { adds: number; dels: number } {
  let adds = 0, dels = 0;
  for (const l of diff.split("\n")) {
    if (l.startsWith("+") && !l.startsWith("+++")) adds++;
    else if (l.startsWith("-") && !l.startsWith("---")) dels++;
  }
  return { adds, dels };
}

function resetRunTracking(): void {
  runEdits = new Map();
  lastDiffByTool = {};
  pendingEditPath = {};
}

function log(level: "info" | "warn" | "error" | "debug", message: string, source: string) {
  useStore.getState().addLog({ id: nid("log"), level, message, source, timestamp: now() });
}

/** 事件属于别的对话（后台任务等）→ 不进当前线程 */
function foreign(ev: { convId?: string }): boolean {
  const active = useStore.getState().activeConv;
  return !!ev.convId && !!active && ev.convId !== active;
}

function ensureBot(): string {
  const s = useStore.getState();
  if (curBotId) return curBotId;
  const id = nid("turn");
  curBotId = id;
  s.addTurn({ id, kind: "assistant", text: "", streaming: true, timestamp: now() });
  return id;
}

function sealBot() {
  if (curBotId) {
    useStore.getState().updateTurn(curBotId, { streaming: false });
    curBotId = null;
  }
}

/* ═══════ 数据刷新 ═══════ */

export async function refreshStatus(): Promise<void> {
  const a = api();
  if (!a) return;
  try {
    const st = await a.getStatus();
    const s = useStore.getState();
    s.updateSession({
      model: st.model,
      baseUrl: st.baseUrl,
      cwd: st.cwd,
      version: st.version,
      connected: st.connected,
    });
    s.updateMetrics({
      tokensUsed: st.contextTokens || 0,
      tokensTotal: st.contextWindow || 128000,
    });
  } catch { /* 忽略状态拉取失败 */ }
}

export async function refreshSessions(): Promise<void> {
  const a = api();
  if (!a) return;
  try {
    useStore.getState().setConvs((await a.listSessions()) || []);
  } catch { /* ignore */ }
}

export async function refreshProjects(): Promise<void> {
  const a = api();
  if (!a) return;
  try {
    // 归一化为路径字符串：主进程存的是 {path, name, at} 对象
    const raw = (await a.listProjects()) || [];
    const paths = raw
      .map((p) => (typeof p === "string" ? p : p && typeof p.path === "string" ? p.path : ""))
      .filter(Boolean);
    useStore.getState().setProjects(paths);
  } catch { /* ignore */ }
}

export async function refreshModels(): Promise<void> {
  const a = api();
  if (!a) return;
  try {
    const r = await a.listModels();
    const s = useStore.getState();
    s.setModels(r.models || []);
    if (r.current) s.updateSession({ model: r.current });
  } catch { /* ignore */ }
}

/* ═══════ 初始化（仅桌面端、仅一次） ═══════ */

let initialized = false;

export function initAgentBridge(): void {
  const a = api();
  if (!a || initialized) return;
  initialized = true;

  log("info", "已连接桌面端 Agent 核心", "core");
  void refreshStatus();
  void refreshSessions();
  void refreshProjects();
  void refreshModels();
  void a.getSettings().then((cfg) => {
    // 后端的 "default" 即 HUD 的 "ask"（改动前询问）
    const raw = cfg && typeof cfg.permMode === "string" ? cfg.permMode : "";
    const pm = (raw === "default" ? "ask" : raw) as PermMode;
    if (pm === "ask" || pm === "autoedit" || pm === "full") useStore.getState().setPermMode(pm);
  }).catch(() => {});

  a.onEvent((ev) => {
    const s = useStore.getState();
    switch (ev.type) {
      case "run_started": {
        // 后端可能新建了会话，把对话 ID 对齐过来
        if (!s.activeConv && ev.convId) s.setActiveConv(ev.convId);
        if (s.aiStatus === "idle" || s.aiStatus === "error") s.beginRun(s.currentTask);
        break;
      }
      case "loop": {
        if (foreign(ev)) break;
        s.setLoops(ev.index ?? 0, ev.max ?? 0);
        sealBot();
        sawDelta = false;
        if (s.aiStatus !== "thinking") s.setStatus("thinking");
        break;
      }
      case "text_delta": {
        if (foreign(ev)) break;
        sawDelta = true;
        if (s.aiStatus === "executing") s.setStatus("thinking");
        s.appendTurnText(ensureBot(), ev.text ?? "");
        break;
      }
      case "text": {
        if (foreign(ev)) break;
        if (!sawDelta) {
          const id = ensureBot();
          s.updateTurn(id, { text: ev.text ?? "" });
        }
        sealBot();
        break;
      }
      case "tool_call": {
        const name = ev.name ?? "unknown";
        const args = ev.args ?? {};
        log("info", `工具调用: ${name}`, "tools");
        if (foreign(ev)) break;
        sealBot();
        s.setStatus("executing");
        s.addToolCall({ id: nid("tc"), name, args, status: "running", timestamp: now() });
        if (name === "updatePlan" && Array.isArray(args.todos)) {
          const items: PlanItem[] = (args.todos as Array<{ content?: string; status?: string }>)
            .filter((t) => t && typeof t.content === "string")
            .map((t, i) => ({
              id: `plan-${i}`,
              content: t.content as string,
              status: t.status === "in_progress" || t.status === "completed" ? t.status : "pending",
            }));
          s.setPlan(items);
          // 线程里维护一张计划卡：已有则原地更新，没有则新增
          const last = [...s.turns].reverse().find((t) => t.kind === "plan");
          if (last) s.updateTurn(last.id, { todos: items, timestamp: now() });
          else s.addTurn({ id: nid("turn"), kind: "plan", todos: items, timestamp: now() });
        } else {
          // 编辑类工具：记录目标文件，等 tool_result 汇入改动统计
          if (EDIT_TOOLS.has(name)) {
            const p = typeof args.filePath === "string" ? args.filePath : typeof args.path === "string" ? args.path : "";
            if (p) pendingEditPath[name] = p;
          }
          s.addTurn({ id: nid("turn"), kind: "tool", name, args, timestamp: now() });
        }
        break;
      }
      case "tool_result": {
        const name = ev.name ?? "unknown";
        const ok = ev.ok !== false;
        log(ok ? "info" : "error", `工具${ok ? "完成" : "失败"}: ${name}`, "tools");
        s.completeToolCall(name, { status: ok ? "success" : "error", output: ev.output });
        s.addActivity({
          id: nid("act"),
          kind: ok ? "tool" : "error",
          title: `${name} ${ok ? "执行完成" : "执行失败"}`,
          detail: (ev.output || "").slice(0, 120),
          timestamp: now(),
        });
        if (foreign(ev)) break;
        // 汇总文件改动（配套 diff 来自 diff_preview）
        if (ok && EDIT_TOOLS.has(name) && pendingEditPath[name]) {
          const p = pendingEditPath[name]!;
          delete pendingEditPath[name];
          const diff = lastDiffByTool[name];
          const { adds, dels } = diff ? diffCounts(diff) : { adds: 0, dels: 0 };
          const prev = runEdits.get(p) ?? { adds: 0, dels: 0 };
          runEdits.set(p, { adds: prev.adds + adds, dels: prev.dels + dels, diff: diff ?? prev.diff });
          delete lastDiffByTool[name];
        }
        if (name !== "updatePlan") {
          s.updateLastTurn(
            (t) => t.kind === "tool" && t.name === name && t.ok === undefined,
            { ok, output: ev.output }
          );
        }
        s.setStatus("thinking");
        break;
      }
      case "notice": {
        if (foreign(ev)) break;
        sealBot();
        s.addTurn({ id: nid("turn"), kind: "notice", text: ev.text ?? "", timestamp: now() });
        break;
      }
      case "compacted": {
        log("warn", `上下文已压缩: ${ev.before} → ${ev.after} tokens`, "core");
        if (foreign(ev)) break;
        s.addTurn({
          id: nid("turn"),
          kind: "notice",
          text: "✨ 对话变长了，已自动整理成记忆、无缝继续",
          timestamp: now(),
        });
        break;
      }
      case "diff_preview": {
        log("info", `变更预览: ${ev.title ?? ev.tool ?? ""}`, "tools");
        if (ev.tool && ev.detail) lastDiffByTool[ev.tool] = ev.detail;
        break;
      }
      case "finish": {
        const reason = ev.reason ?? "final";
        if (foreign(ev)) { void refreshSessions(); break; }
        sealBot();
        // 文件改动汇总卡（Codex 式「已编辑 N 个文件」）
        if (runEdits.size > 0) {
          s.addTurn({
            id: nid("turn"),
            kind: "files",
            files: [...runEdits.entries()].map(([path, v]) => ({ path, adds: v.adds, dels: v.dels, diff: v.diff })),
            timestamp: now(),
          });
        }
        // 「已处理 Xs」时长行
        const started = s.runStartedAt;
        if (started) {
          const sec = (now() - started) / 1000;
          const dur = sec >= 60 ? `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s` : `${Math.round(sec * 10) / 10}s`;
          s.addTurn({ id: nid("turn"), kind: "meta", text: `已处理 ${dur}`, timestamp: now() });
        }
        resetRunTracking();
        if (reason === "error") {
          s.endRun(false);
          s.addTurn({ id: nid("turn"), kind: "notice", text: `出错：${ev.error ?? "未知错误"}`, error: true, timestamp: now() });
          log("error", `任务异常: ${ev.error ?? "未知错误"}`, "agent");
        } else {
          s.endRun(true);
          if (reason === "aborted") {
            if (msgQueue.length > 0) { msgQueue.length = 0; s.addTurn({ id: nid("turn"), kind: "notice", text: "已中断，排队的消息已取消", timestamp: now() }); }
            s.addTurn({ id: nid("turn"), kind: "notice", text: "已中断", timestamp: now() });
          } else if (reason === "max_loops") {
            s.addTurn({ id: nid("turn"), kind: "notice", text: `已达最大思考循环数（${ev.loops ?? ""}），可回复「继续」接着做`, timestamp: now() });
          }
          log("info", "任务完成", "agent");
          s.addActivity({ id: nid("act"), kind: "output", title: "任务完成", timestamp: now() });
        }
        void refreshSessions(); // 标题可能已自动生成
        break;
      }
      default:
        break;
    }
  });

  a.onDone((ctx) => {
    const s = useStore.getState();
    if (typeof ctx.tokens === "number") {
      s.updateMetrics({
        tokensUsed: ctx.tokens,
        tokensTotal: typeof ctx.window === "number" && ctx.window > 0 ? ctx.window : s.metrics.tokensTotal,
      });
    }
    // 任务收尾兜底：若 finish 事件因属于别的对话被过滤（运行中切走了），
    // 状态会永远卡在 thinking/executing、再也发不出消息 —— 这里统一放回 idle。
    if (s.aiStatus === "thinking" || s.aiStatus === "executing") s.endRun(true);
    // 队列：跑完自动发下一条
    if (msgQueue.length > 0) {
      const next = msgQueue.shift()!;
      setTimeout(() => { sendPrompt(next); }, 0);
    }
  });

  a.onApprovalRequest(({ id, req }) => {
    const s = useStore.getState();
    s.addTurn({
      id: nid("turn"),
      kind: "approval",
      approval: { id, ...req },
      timestamp: now(),
    });
    log("warn", `等待确认: ${req.tool}`, "guard");
  });
}

/* ═══════ 操作 ═══════ */

// 消息队列：运行中发送 → 排队，任务完成后自动逐条发送；中断则清空。
const msgQueue: string[] = [];
export function queuedCount(): number { return msgQueue.length; }

/** 发送任务。运行中会自动排队；# 开头的消息存入长期记忆（不发给模型）。 */
export function sendPrompt(text: string): boolean {
  const a = api();
  if (!a) return false;
  const s = useStore.getState();
  const t = text.trim();
  if (!t) return false;
  // # 快捷记忆（对标经典界面/Claude Code）：随时可存，不占队列
  if (/^#\s*\S/.test(t)) {
    const fact = t.replace(/^#\s*/, "");
    void a.addMemory?.(fact);
    s.addTurn({ id: nid("turn"), kind: "notice", text: `🧠 已记住：${fact}`, timestamp: now() });
    return true;
  }
  if (s.aiStatus === "thinking" || s.aiStatus === "executing") {
    msgQueue.push(t);
    s.addTurn({ id: nid("turn"), kind: "notice", text: `⏳ 已加入队列（第 ${msgQueue.length} 条），任务完成后自动发送`, timestamp: now() });
    return true;
  }
  s.addTurn({ id: nid("turn"), kind: "user", text: t, timestamp: now() });
  s.beginRun(t);
  curBotId = null;
  sawDelta = false;
  resetRunTracking();
  a.run(t, "chat", s.permMode === "ask" ? "default" : s.permMode, s.activeConv ?? undefined);
  return true;
}

export function interruptRun(): void {
  const s = useStore.getState();
  api()?.interrupt(s.activeConv ?? undefined);
}

/** 回复内联审批卡。always 传规则字符串表示「始终允许」。 */
export function respondApproval(turnId: string, req: ApprovalRequest, approved: boolean, always?: string): void {
  api()?.sendApproval(req.id, approved, always);
  useStore.getState().updateTurn(turnId, { resolved: approved ? "approved" : "denied" });
}

/** 审批弹窗直连应答：按审批 ID 回传并关闭弹窗（不经线程回合，供 ApprovalModal 用） */
export function respondApprovalById(id: number, approved: boolean, always?: string): void {
  api()?.sendApproval(id, approved, always);
  useStore.getState().setApproval(null);
}

/** 打开历史会话：回放 user/model 文本为线程回合 */
export async function openConversation(id: string): Promise<void> {
  const a = api();
  if (!a) return;
  const r = await a.resumeSession(id);
  if (!r) return;
  const s = useStore.getState();
  s.setActiveConv(r.id);
  const turns: Turn[] = [];
  for (const c of r.history || []) {
    const text = (c.parts || []).map((p) => (typeof p.text === "string" ? p.text : "")).join("").trim();
    if (!text) continue;
    if (c.role === "user") turns.push({ id: nid("turn"), kind: "user", text, timestamp: now() });
    else if (c.role === "model") turns.push({ id: nid("turn"), kind: "assistant", text, timestamp: now() });
  }
  s.clearThread();
  s.setTurns(turns);
  void refreshStatus();
}

export async function newConversation(): Promise<void> {
  const a = api();
  const s = useStore.getState();
  if (a) {
    const r = await a.newSession();
    s.setActiveConv(r?.id ?? null);
  } else {
    s.setActiveConv(null);
  }
  s.clearThread();
  void refreshStatus();
}

export async function removeSession(id: string): Promise<void> {
  const a = api();
  if (!a) return;
  await a.deleteSession(id);
  const s = useStore.getState();
  if (s.activeConv === id) {
    s.setActiveConv(null);
    s.clearThread();
  }
  void refreshSessions();
}

export async function openProjectDir(dir: string): Promise<void> {
  const a = api();
  if (!a) return;
  const r = await a.openProject(dir);
  if (r) {
    useStore.getState().setActiveConv(null);
    useStore.getState().clearThread();
    void refreshStatus();
    void refreshSessions();
    void refreshProjects();
  }
}

export async function pickFolder(): Promise<void> {
  const a = api();
  if (!a) return;
  const r = await a.selectFolder();
  if (r) {
    useStore.getState().setActiveConv(null);
    useStore.getState().clearThread();
    void refreshStatus();
    void refreshSessions();
    void refreshProjects();
  }
}

export async function chooseModel(model: string): Promise<void> {
  const a = api();
  if (!a) {
    useStore.getState().updateSession({ model });
    return;
  }
  await a.setModel(model);
  useStore.getState().updateSession({ model });
}

export async function applyConnection(conn: { baseUrl?: string; apiKey?: string; contextWindow?: number }): Promise<{ connected: boolean; modelCount: number } | null> {
  const a = api();
  if (!a) return null;
  const r = await a.setConnection(conn);
  void refreshStatus();
  void refreshModels();
  return r;
}

export async function optimizeText(text: string): Promise<string> {
  const a = api();
  if (!a) return text;
  try {
    return (await a.optimizePrompt(text)) || text;
  } catch {
    return text;
  }
}

/** 持久化权限模式（下次启动保持） */
export function persistPermMode(mode: PermMode): void {
  useStore.getState().setPermMode(mode);
  void api()?.setSettings({ permMode: mode }).catch(() => {});
}

/* ═══════ 功能页数据（设置 / 已安排 / 插件），浏览器模式回退演示数据 ═══════ */

/** MCP 服务器（对应主进程 list-mcp 的返回） */
export interface McpServer {
  name: string;
  type: "stdio" | "sse";
  command: string;
  args: string[];
  url: string;
  connected: boolean;
  tools: number;
  error?: string;
}

/** 定时任务（对应主进程 store.scheduled） */
export interface ScheduleSpec {
  type: "daily" | "interval" | "once";
  time?: string;
  minutes?: number;
  at?: string;
}
export interface ScheduledTask {
  id?: string;
  prompt: string;
  schedule: ScheduleSpec;
  enabled?: boolean;
  nextRun?: number | null;
  lastResult?: string;
}

interface ExtraAPI {
  getMemory?: () => Promise<string>;
  setMemory?: (t: string) => Promise<boolean>;
  listMcp?: () => Promise<McpServer[]>;
  saveMcp?: (srv: { name: string; command?: string; args?: string; url?: string }) => Promise<boolean>;
  deleteMcp?: (name: string) => Promise<boolean>;
  reconnectMcp?: () => Promise<boolean>;
  listSkills?: () => Promise<Array<{ name: string; description: string }>>;
  listScheduled?: () => Promise<ScheduledTask[]>;
  saveScheduled?: (t: ScheduledTask) => Promise<ScheduledTask[]>;
  deleteScheduled?: (id: string) => Promise<ScheduledTask[]>;
  runScheduledNow?: (id: string) => Promise<boolean>;
  envInfo?: () => Promise<{ baseUrl?: string; model?: string; apiKeySet?: boolean; env?: Record<string, string> }>;
  listFiles?: (query: string) => Promise<string[]>;
  undoCount?: () => Promise<number>;
  undoChange?: () => Promise<{ msg: string; remaining: number } | null>;
}

const extra = (): ExtraAPI => (window.agentAPI ?? {}) as unknown as ExtraAPI;

export async function fetchMemory(): Promise<string> {
  try {
    return (await extra().getMemory?.()) ?? "- 用户偏好用简体中文\n- 喜欢简洁的解释（演示数据）";
  } catch { return ""; }
}

export async function saveMemory(text: string): Promise<boolean> {
  try {
    return (await extra().setMemory?.(text)) ?? true;
  } catch { return false; }
}

export async function fetchMcp(): Promise<McpServer[]> {
  try {
    return (await extra().listMcp?.()) ?? [
      { name: "filesystem（演示）", type: "stdio", command: "npx mcp-fs", args: [], url: "", connected: true, tools: 6 },
      { name: "browser（演示）", type: "sse", command: "", args: [], url: "http://127.0.0.1:9222", connected: false, tools: 0 },
    ];
  } catch { return []; }
}

export async function saveMcpServer(srv: { name: string; command?: string; args?: string; url?: string }): Promise<boolean> {
  try {
    return (await extra().saveMcp?.(srv)) ?? true;
  } catch { return false; }
}

export async function deleteMcpServer(name: string): Promise<boolean> {
  try {
    return (await extra().deleteMcp?.(name)) ?? true;
  } catch { return false; }
}

export async function reconnectAllMcp(): Promise<boolean> {
  try {
    return (await extra().reconnectMcp?.()) ?? true;
  } catch { return false; }
}

export async function fetchSkills(): Promise<Array<{ name: string; description: string }>> {
  try {
    return (await extra().listSkills?.()) ?? [
      { name: "code-review", description: "审查当前改动，找 bug 与可简化处（演示）" },
      { name: "explain", description: "解释选中代码的逻辑（演示）" },
    ];
  } catch { return []; }
}

export async function fetchScheduled(): Promise<ScheduledTask[]> {
  try {
    return (await extra().listScheduled?.()) ?? [
      {
        id: "demo-1",
        prompt: "检查项目里的 TODO 并汇总",
        schedule: { type: "daily", time: "09:00" },
        enabled: true,
        lastResult: "昨日发现 3 处 TODO（演示）",
      },
    ];
  } catch { return []; }
}

export async function saveScheduledTask(t: ScheduledTask): Promise<boolean> {
  try {
    await extra().saveScheduled?.(t);
    return true;
  } catch { return false; }
}

export async function deleteScheduledTask(id: string): Promise<boolean> {
  try {
    await extra().deleteScheduled?.(id);
    return true;
  } catch { return false; }
}

export async function runScheduledTask(id: string): Promise<boolean> {
  try {
    return (await extra().runScheduledNow?.(id)) ?? true;
  } catch { return false; }
}

const DEMO_FILES = ["src/", "src/agent.ts", "src/llm.ts", "src/tools/registry.ts", "ui/src/App.tsx", "package.json", "README.md"];

/** @文件自动补全：按关键字搜项目文件 */
export async function fetchFiles(query: string): Promise<string[]> {
  try {
    return (await extra().listFiles?.(query)) ?? DEMO_FILES.filter((f) => !query || f.includes(query));
  } catch { return []; }
}

/** 可撤销的文件改动数 */
export async function fetchUndoCount(): Promise<number> {
  try {
    return (await extra().undoCount?.()) ?? 0;
  } catch { return 0; }
}

/** 撤销 Agent 最近一次文件改动，结果以 notice 回合进线程 */
export async function undoLastChange(): Promise<number> {
  const s = useStore.getState();
  try {
    const r = await extra().undoChange?.();
    if (!r) return 0;
    s.addTurn({ id: nid("turn"), kind: "notice", text: `↩︎ ${r.msg}`, timestamp: now() });
    return r.remaining;
  } catch {
    return 0;
  }
}

/** 会话重命名 */
export async function renameConversation(id: string, title: string): Promise<void> {
  const a = api();
  if (!a) return;
  try {
    await a.renameSession(id, title.trim().slice(0, 80));
  } catch { /* ignore */ }
  void refreshSessions();
}

/** 会话分叉：复制历史为「xx 副本」并切换过去 */
export async function forkConversation(id: string): Promise<void> {
  const a = api();
  if (!a) return;
  try {
    const r = await (a as unknown as { forkSession: (id: string) => Promise<{ id: string } | null> }).forkSession(id);
    await refreshSessions();
    if (r?.id) await openConversation(r.id);
  } catch { /* ignore */ }
}

/* ═══════ 子 Agent / Git ═══════ */

export interface AgentDef {
  name: string;
  description: string;
  tools: "read" | "all";
  prompt: string;
  custom: boolean;
}

interface AgentsAPI {
  listAgents?: () => Promise<AgentDef[]>;
  saveAgent?: (def: { name: string; description: string; tools: string; prompt: string }) => Promise<boolean>;
  deleteAgent?: (name: string) => Promise<boolean>;
  gitStatus?: () => Promise<
    { ok: false; reason: string } | { ok: true; branch: string; files: Array<{ status: string; path: string }> }
  >;
}

const agents = (): AgentsAPI => (window.agentAPI ?? {}) as unknown as AgentsAPI;

export async function fetchAgents(): Promise<AgentDef[]> {
  try {
    return (
      (await agents().listAgents?.()) ?? [
        { name: "reviewer", description: "代码审查员：只读检查改动，找 bug（演示）", tools: "read", prompt: "", custom: false },
        { name: "implementer", description: "实现者：按计划改代码（演示）", tools: "all", prompt: "", custom: true },
      ]
    );
  } catch { return []; }
}

export async function saveAgentDef(def: { name: string; description: string; tools: string; prompt: string }): Promise<boolean> {
  try {
    return (await agents().saveAgent?.(def)) ?? true;
  } catch { return false; }
}

export async function deleteAgentDef(name: string): Promise<boolean> {
  try {
    return (await agents().deleteAgent?.(name)) ?? true;
  } catch { return false; }
}

export async function fetchGitStatus(): Promise<
  { ok: false; reason: string } | { ok: true; branch: string; files: Array<{ status: string; path: string }> }
> {
  try {
    return (
      (await agents().gitStatus?.()) ?? {
        ok: true,
        branch: "main",
        files: [
          { status: "M", path: "src/agent.ts（演示）" },
          { status: "??", path: "ui/src/components/chat/WorkPanel.tsx（演示）" },
        ],
      }
    );
  } catch {
    return { ok: false, reason: "读取失败" };
  }
}

/* ═══════ 权限规则 / 钩子 / 导出 / 打开于 ═══════ */

export interface PermRules {
  allow: string[];
  deny: string[];
}

interface MiscAPI {
  getPermissions?: () => Promise<PermRules>;
  savePermissions?: (cfg: PermRules) => Promise<boolean>;
  getHooks?: () => Promise<{ preToolUse: unknown[]; postToolUse: unknown[] }>;
  saveHooks?: (cfg: unknown) => Promise<boolean>;
  exportConversation?: () => Promise<string | false>;
  openIn?: (target: "finder" | "terminal" | "vscode") => Promise<boolean>;
}

const misc = (): MiscAPI => (window.agentAPI ?? {}) as unknown as MiscAPI;

export async function fetchPermissions(): Promise<PermRules> {
  try {
    return (await misc().getPermissions?.()) ?? { allow: ["readFile", "executeCommand:npm *（演示）"], deny: [] };
  } catch { return { allow: [], deny: [] }; }
}

export async function savePermissionRules(cfg: PermRules): Promise<boolean> {
  try {
    return (await misc().savePermissions?.(cfg)) ?? true;
  } catch { return false; }
}

export async function fetchHooks(): Promise<{ preToolUse: unknown[]; postToolUse: unknown[] }> {
  try {
    return (await misc().getHooks?.()) ?? { preToolUse: [], postToolUse: [] };
  } catch { return { preToolUse: [], postToolUse: [] }; }
}

export async function saveHooksConfig(cfg: unknown): Promise<boolean> {
  try {
    return (await misc().saveHooks?.(cfg)) ?? true;
  } catch { return false; }
}

/** 导出当前对话为 Markdown（原生保存框），结果进线程 notice */
export async function exportConversationMd(): Promise<void> {
  const s = useStore.getState();
  try {
    const r = await misc().exportConversation?.();
    if (r === undefined) {
      s.addTurn({ id: nid("turn"), kind: "notice", text: "浏览器演示模式无法导出", timestamp: now() });
    } else if (r) {
      s.addTurn({ id: nid("turn"), kind: "notice", text: `📄 对话已导出：${r}`, timestamp: now() });
    }
  } catch { /* 用户取消或失败，静默 */ }
}

/** 在外部应用打开当前项目 */
export function openProjectIn(target: "finder" | "terminal" | "vscode"): void {
  void misc().openIn?.(target);
}

export async function fetchEnv(): Promise<{ baseUrl?: string; model?: string; apiKeySet?: boolean; env?: Record<string, string> }> {
  try {
    return (
      (await extra().envInfo?.()) ?? {
        baseUrl: "http://127.0.0.1:8888/v1",
        model: "演示模型",
        apiKeySet: false,
        env: { LLM_BASE_URL: "(默认)", LLM_MODEL: "(默认)" },
      }
    );
  } catch { return {}; }
}

/* ═══════ 工作面板（文件 / 浏览器 / 终端） ═══════ */

interface WorkAPI {
  listTree?: () => Promise<string>;
  readProjectFile?: (rel: string) => Promise<{ ok: boolean; content?: string; error?: string }>;
  bgList?: () => Promise<Array<{ id: string; command: string; done: boolean; code: number | null }>>;
  bgOutput?: (id: string) => Promise<{ found: boolean; command?: string; output?: string; done?: boolean; code?: number | null }>;
  bgStop?: (id: string) => Promise<boolean>;
  browserLoad?: (url: string) => Promise<{ ok: boolean; error?: string }>;
  browserBounds?: (b: { x: number; y: number; width: number; height: number }) => void;
  browserVisible?: (v: boolean) => void;
  browserNav?: (action: string) => void;
  onBrowserTitle?: (cb: (d: { title: string; url: string; canBack: boolean; canFwd: boolean }) => void) => void;
}

const work = (): WorkAPI => (window.agentAPI ?? {}) as unknown as WorkAPI;

const DEMO_TREE = `src/
  agent.ts
  llm.ts
  tools/
    registry.ts
    builtin.ts
desktop/
  main.js
ui/
  src/
    App.tsx
package.json
README.md`;

export async function fetchTree(): Promise<string> {
  try {
    return (await work().listTree?.()) || DEMO_TREE;
  } catch { return ""; }
}

export async function fetchProjectFile(rel: string): Promise<{ ok: boolean; content?: string; error?: string }> {
  try {
    return (
      (await work().readProjectFile?.(rel)) ?? {
        ok: true,
        content: `// ${rel}（演示内容）\nexport function demo(n: number) {\n  return n * 2;\n}\n`,
      }
    );
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

export async function fetchBgTasks(): Promise<Array<{ id: string; command: string; done: boolean; code: number | null }>> {
  try {
    return (
      (await work().bgList?.()) ?? [
        { id: "demo-bg1", command: "npm run dev", done: false, code: null },
        { id: "demo-bg2", command: "python3 -m http.server 8000", done: true, code: 0 },
      ]
    );
  } catch { return []; }
}

export async function fetchBgOutput(id: string): Promise<{ found: boolean; command?: string; output?: string; done?: boolean; code?: number | null }> {
  try {
    return (
      (await work().bgOutput?.(id)) ?? {
        found: true,
        command: "npm run dev",
        output: "> dev server\nLocal: http://localhost:5173/\nready in 412 ms（演示输出）",
        done: false,
        code: null,
      }
    );
  } catch { return { found: false }; }
}

export async function stopBgTask(id: string): Promise<boolean> {
  try {
    return (await work().bgStop?.(id)) ?? true;
  } catch { return false; }
}

/** 内置浏览器（Electron WebContentsView，浏览器预览模式下不可用） */
export const browserCtl = {
  available: (): boolean => typeof work().browserLoad === "function",
  load: async (url: string) => (await work().browserLoad?.(url)) ?? { ok: false, error: "浏览器预览模式不可用" },
  bounds: (b: { x: number; y: number; width: number; height: number }) => work().browserBounds?.(b),
  visible: (v: boolean) => work().browserVisible?.(v),
  nav: (action: string) => work().browserNav?.(action),
  onTitle: (cb: (d: { title: string; url: string; canBack: boolean; canFwd: boolean }) => void) =>
    work().onBrowserTitle?.(cb),
};

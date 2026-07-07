import { create } from "zustand";
import type {
  AIStatus,
  ThinkingChunk,
  ToolCall,
  LogEntry,
  SystemMetrics,
  MetricSnapshot,
  TimelineNode,
  NavItem,
  PlanItem,
  ActivityItem,
  ApprovalRequest,
  SessionInfo,
  PermMode,
  Turn,
  SessionMeta,
} from "@/types";

interface AppState {
  aiStatus: AIStatus;
  currentTask: string;
  thinkingChunks: ThinkingChunk[];
  outputText: string;
  toolCalls: ToolCall[];
  logs: LogEntry[];
  metrics: SystemMetrics;
  history: MetricSnapshot[];
  timeline: TimelineNode[];
  plan: PlanItem[];
  activity: ActivityItem[];
  approval: ApprovalRequest | null;
  session: SessionInfo;
  permMode: PermMode;
  activeNav: NavItem;
  isThinkingCollapsed: boolean;
  runStartedAt: number | null;
  lastRunMs: number | null;
  loops: { index: number; max: number };

  /* ── Codex 式对话线程 ── */
  turns: Turn[];
  convs: SessionMeta[];
  projects: string[];
  models: string[];
  activeConv: string | null;
  sidebarOpen: boolean;
  hudOpen: boolean;
  /** 主区视图：对话 / 已安排 / 整页设置 */
  view: "chat" | "scheduled" | "settings";
  /** 设置页当前分页 */
  settingsPage: string;
  /** 工作面板：开关与展开的分区（文件/浏览器/终端） */
  workOpen: boolean;
  workTab: "files" | "browser" | "term";
  /** 外观动效开关（localStorage 持久化） */
  fx: { particles: boolean; grid: boolean };

  setTurns: (turns: Turn[]) => void;
  addTurn: (turn: Turn) => void;
  updateTurn: (id: string, patch: Partial<Turn>) => void;
  appendTurnText: (id: string, text: string) => void;
  /** 更新最近一个符合条件的回合（如：最后一个 running 的同名工具） */
  updateLastTurn: (match: (t: Turn) => boolean, patch: Partial<Turn>) => void;
  setConvs: (convs: SessionMeta[]) => void;
  setProjects: (projects: string[]) => void;
  setModels: (models: string[]) => void;
  setActiveConv: (id: string | null) => void;
  toggleSidebar: () => void;
  toggleHud: () => void;
  setView: (view: "chat" | "scheduled" | "settings", settingsPage?: string) => void;
  /** 打开/切换工作面板分区；重复同一分区则关闭面板 */
  openWork: (tab: "files" | "browser" | "term") => void;
  closeWork: () => void;
  setFx: (patch: Partial<{ particles: boolean; grid: boolean }>) => void;
  clearThread: () => void;

  setStatus: (status: AIStatus) => void;
  setCurrentTask: (task: string) => void;
  addThinking: (chunk: ThinkingChunk) => void;
  appendThinking: (text: string) => void;
  /** 把当前推理段落标记为已完成（下一次 text_delta 会另起一段） */
  sealThinking: () => void;
  /** 丢弃最后一个未完成的推理段（它其实是最终回答，已移入输出区） */
  dropActiveThinking: () => void;
  setOutput: (text: string) => void;
  appendOutput: (text: string) => void;
  addToolCall: (call: ToolCall) => void;
  updateToolCall: (id: string, update: Partial<ToolCall>) => void;
  /** 更新最近一个仍在 running 的同名工具调用（真实事件流按名字配对） */
  completeToolCall: (name: string, update: Partial<ToolCall>) => void;
  addLog: (entry: LogEntry) => void;
  updateMetrics: (metrics: Partial<SystemMetrics>) => void;
  pushSnapshot: (snap: MetricSnapshot) => void;
  addTimeline: (node: TimelineNode) => void;
  setPlan: (items: PlanItem[]) => void;
  addActivity: (item: ActivityItem) => void;
  setApproval: (req: ApprovalRequest | null) => void;
  updateSession: (patch: Partial<SessionInfo>) => void;
  setPermMode: (mode: PermMode) => void;
  setNav: (nav: NavItem) => void;
  toggleThinking: () => void;
  setLoops: (index: number, max: number) => void;
  /** 一次运行开始：清空上一轮的推理/输出/工具痕迹，保留日志与活动 */
  beginRun: (task: string) => void;
  /** 一次运行结束：记录耗时并回到 idle/error */
  endRun: (ok: boolean) => void;
  reset: () => void;
}

function loadFx(): { particles: boolean; grid: boolean } {
  try {
    const raw = localStorage.getItem("hud-fx");
    if (raw) return { particles: true, grid: true, ...(JSON.parse(raw) as object) };
  } catch { /* 首次运行或数据损坏用默认值 */ }
  return { particles: true, grid: true };
}

const initialSession: SessionInfo = {
  model: "—",
  cwd: "~",
  connected: false,
  startedAt: Date.now(),
  messages: 0,
};

const initialState = {
  aiStatus: "idle" as AIStatus,
  currentTask: "等待任务输入...",
  thinkingChunks: [] as ThinkingChunk[],
  outputText: "",
  toolCalls: [] as ToolCall[],
  logs: [] as LogEntry[],
  metrics: { cpu: 12, gpu: 8, memory: 34, net: 5, latency: 45, tokensUsed: 0, tokensTotal: 128000 },
  history: [] as MetricSnapshot[],
  timeline: [] as TimelineNode[],
  plan: [] as PlanItem[],
  activity: [] as ActivityItem[],
  approval: null as ApprovalRequest | null,
  session: initialSession,
  permMode: "ask" as PermMode,
  activeNav: "dashboard" as NavItem,
  isThinkingCollapsed: false,
  runStartedAt: null as number | null,
  lastRunMs: null as number | null,
  loops: { index: 0, max: 0 },
  turns: [] as Turn[],
  convs: [] as SessionMeta[],
  projects: [] as string[],
  models: [] as string[],
  activeConv: null as string | null,
  sidebarOpen: true,
  hudOpen: false,
  view: "chat" as "chat" | "scheduled" | "settings",
  settingsPage: "general",
  workOpen: false,
  workTab: "files" as "files" | "browser" | "term",
  fx: loadFx(),
};

let thinkSeq = 0;

export const useStore = create<AppState>((set, get) => ({
  ...initialState,

  setTurns: (turns) => set({ turns }),
  addTurn: (turn) => set((s) => ({ turns: [...s.turns, turn] })),
  updateTurn: (id, patch) =>
    set((s) => ({ turns: s.turns.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
  appendTurnText: (id, text) =>
    set((s) => ({
      turns: s.turns.map((t) => (t.id === id ? { ...t, text: (t.text ?? "") + text } : t)),
    })),
  updateLastTurn: (match, patch) => {
    const turns = get().turns;
    for (let i = turns.length - 1; i >= 0; i--) {
      if (match(turns[i]!)) {
        set({ turns: turns.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
        return;
      }
    }
  },
  setConvs: (convs) => set({ convs }),
  setProjects: (projects) => set({ projects }),
  setModels: (models) => set({ models }),
  setActiveConv: (id) => set({ activeConv: id }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleHud: () => set((s) => ({ hudOpen: !s.hudOpen, workOpen: false })),
  setView: (view, settingsPage) =>
    set((s) => ({ view, settingsPage: settingsPage ?? s.settingsPage })),
  openWork: (tab) =>
    set((s) => ({
      workOpen: s.workOpen && s.workTab === tab ? false : true,
      workTab: tab,
      hudOpen: false, // 与系统面板互斥
    })),
  closeWork: () => set({ workOpen: false }),
  setFx: (patch) => {
    const fx = { ...get().fx, ...patch };
    try { localStorage.setItem("hud-fx", JSON.stringify(fx)); } catch { /* ignore */ }
    set({ fx });
  },
  clearThread: () =>
    set({ turns: [], toolCalls: [], plan: [], timeline: [], thinkingChunks: [], outputText: "" }),

  setStatus: (status) => set({ aiStatus: status }),

  setCurrentTask: (task) => set({ currentTask: task }),

  addThinking: (chunk) =>
    set((s) => ({ thinkingChunks: [...s.thinkingChunks, chunk] })),

  appendThinking: (text) => {
    const chunks = get().thinkingChunks;
    const last = chunks[chunks.length - 1];
    if (last && !last.done) {
      set({ thinkingChunks: [...chunks.slice(0, -1), { ...last, text: last.text + text }] });
    } else {
      set({
        thinkingChunks: [
          ...chunks,
          { id: `tk-${++thinkSeq}`, text, timestamp: Date.now() },
        ],
      });
    }
  },

  sealThinking: () => {
    const chunks = get().thinkingChunks;
    const last = chunks[chunks.length - 1];
    if (last && !last.done) {
      set({ thinkingChunks: [...chunks.slice(0, -1), { ...last, done: true }] });
    }
  },

  dropActiveThinking: () => {
    const chunks = get().thinkingChunks;
    const last = chunks[chunks.length - 1];
    if (last && !last.done) {
      set({ thinkingChunks: chunks.slice(0, -1) });
    }
  },

  setOutput: (text) => set({ outputText: text }),
  appendOutput: (text) => set((s) => ({ outputText: s.outputText + text })),

  addToolCall: (call) =>
    set((s) => ({ toolCalls: [...s.toolCalls, call] })),

  updateToolCall: (id, update) =>
    set((s) => ({
      toolCalls: s.toolCalls.map((c) => (c.id === id ? { ...c, ...update } : c)),
    })),

  completeToolCall: (name, update) => {
    const calls = get().toolCalls;
    for (let i = calls.length - 1; i >= 0; i--) {
      const c = calls[i]!;
      if (c.name === name && c.status === "running") {
        set({
          toolCalls: calls.map((x, j) =>
            j === i ? { ...x, ...update, duration: update.duration ?? Date.now() - x.timestamp } : x
          ),
        });
        return;
      }
    }
  },

  addLog: (entry) =>
    set((s) => ({ logs: [...s.logs.slice(-199), entry] })),

  updateMetrics: (metrics) =>
    set((s) => ({ metrics: { ...s.metrics, ...metrics } })),

  pushSnapshot: (snap) =>
    set((s) => ({ history: [...s.history.slice(-59), snap] })),

  addTimeline: (node) =>
    set((s) => ({ timeline: [...s.timeline, node] })),

  setPlan: (items) => set({ plan: items }),

  addActivity: (item) =>
    set((s) => ({ activity: [item, ...s.activity].slice(0, 50) })),

  setApproval: (req) => set({ approval: req }),

  updateSession: (patch) =>
    set((s) => ({ session: { ...s.session, ...patch } })),

  setPermMode: (mode) => set({ permMode: mode }),

  setNav: (nav) => set({ activeNav: nav }),

  toggleThinking: () => set((s) => ({ isThinkingCollapsed: !s.isThinkingCollapsed })),

  setLoops: (index, max) => set({ loops: { index, max } }),

  beginRun: (task) =>
    set((s) => ({
      aiStatus: "thinking",
      currentTask: task,
      thinkingChunks: [],
      outputText: "",
      toolCalls: [],
      timeline: [],
      loops: { index: 0, max: 0 },
      runStartedAt: Date.now(),
      session: { ...s.session, messages: s.session.messages + 1 },
    })),

  endRun: (ok) => {
    const started = get().runStartedAt;
    set({
      aiStatus: ok ? "idle" : "error",
      runStartedAt: null,
      lastRunMs: started ? Date.now() - started : get().lastRunMs,
    });
  },

  reset: () => set({ ...initialState, session: { ...initialSession, startedAt: Date.now() } }),
}));

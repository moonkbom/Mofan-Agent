export type AIStatus = "idle" | "thinking" | "executing" | "error";

/** 左侧主导航模块 */
export type NavItem =
  | "dashboard"
  | "agents"
  | "tools"
  | "tasks"
  | "memory"
  | "logs"
  | "settings";

/** 三级权限模式（与桌面端 main.js 一致）：ask=都问 autoedit=编辑自动放行 full=全放行 */
export type PermMode = "ask" | "autoedit" | "full";

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: "pending" | "running" | "success" | "error";
  output?: string;
  timestamp: number;
  duration?: number;
}

export interface LogEntry {
  id: string;
  level: "info" | "warn" | "error" | "debug";
  message: string;
  timestamp: number;
  source: string;
}

export interface SystemMetrics {
  cpu: number;
  gpu: number;
  memory: number;
  net: number;
  latency: number;
  tokensUsed: number;
  tokensTotal: number;
}

/** 指标快照：底部性能曲线 / 左侧 sparkline 的历史数据 */
export interface MetricSnapshot {
  t: number;
  cpu: number;
  gpu: number;
  memory: number;
  net: number;
  latency: number;
}

export interface ThinkingChunk {
  id: string;
  text: string;
  timestamp: number;
  /** 该段推理已结束（例如后面接了一次工具调用） */
  done?: boolean;
}

export interface TimelineNode {
  id: string;
  type: "thinking" | "tool_call" | "output" | "error";
  label: string;
  timestamp: number;
  duration?: number;
}

/** 任务队列项：来自 updatePlan 工具的全量 todos */
export interface PlanItem {
  id: string;
  content: string;
  status: "pending" | "in_progress" | "completed";
}

/** 最近活动（右侧 RECENT ACTIVITY） */
export interface ActivityItem {
  id: string;
  kind: "tool" | "output" | "system" | "error";
  title: string;
  detail?: string;
  timestamp: number;
}

/** 执行前确认请求（桌面端 approval-request） */
export interface ApprovalRequest {
  id: number;
  tool: string;
  title?: string;
  detail?: string;
  /** 命令类审批的命令行文本，用于生成「始终允许」规则 */
  subject?: string;
  convId?: string;
}

/** 会话 / 连接信息（顶栏与控制台左侧展示） */
export interface SessionInfo {
  model: string;
  baseUrl?: string;
  cwd: string;
  connected: boolean;
  version?: string;
  startedAt: number;
  messages: number;
}

/** 一次运行中被改动的文件（文件改动汇总卡用） */
export interface FileEdit {
  path: string;
  adds: number;
  dels: number;
  diff?: string;
}

/** 对话流中的一个回合（Codex 式线程） */
export interface Turn {
  id: string;
  kind: "user" | "assistant" | "tool" | "plan" | "notice" | "approval" | "files" | "meta";
  /** user / assistant / notice 的文本内容 */
  text?: string;
  /** assistant 正在流式输出 */
  streaming?: boolean;
  /** notice 是否为错误样式 */
  error?: boolean;
  /** tool 回合 */
  name?: string;
  args?: Record<string, unknown>;
  ok?: boolean;
  output?: string;
  /** plan 回合（updatePlan 的 todos） */
  todos?: PlanItem[];
  /** approval 回合 */
  approval?: ApprovalRequest;
  resolved?: "approved" | "denied";
  /** files 回合：本次运行的文件改动汇总 */
  files?: FileEdit[];
  timestamp: number;
}

/** 侧栏会话列表项（对应 src/session.ts 的 SessionMeta） */
export interface SessionMeta {
  id: string;
  title: string;
  updatedAt: string;
}

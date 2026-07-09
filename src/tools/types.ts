// 工具类型定义：用简化 schema 描述工具，registry 负责转成 OpenAI tools 格式。

/** 改动追踪器的最小接口：写/改文件前调用，记录旧状态以便撤销。 */
export interface ChangeTracker {
  snapshot(absPath: string): Promise<void>;
}

/** 待办项状态。 */
export type TodoStatus = "pending" | "in_progress" | "completed";

/** 一条待办。 */
export interface Todo {
  content: string;
  status: TodoStatus;
}

/** 计划存储的最小接口：updatePlan 工具用它保存当前计划。 */
export interface PlanStore {
  set(todos: Todo[]): void;
}

/** 持久化 Shell 的最小接口：executeCommand 用它顺序执行、保留 cd/env。 */
export interface ShellSession {
  run(command: string, timeoutMs?: number): Promise<{ output: string; code: number | null; timedOut: boolean }>;
}

/** 后台进程管理器的最小接口。 */
export interface BackgroundManager {
  start(command: string, cwd: string): string;
  read(id: string): {
    found: boolean;
    command?: string;
    output?: string;
    done?: boolean;
    code?: number | null;
  };
  stop(id: string): boolean;
  list(): Array<{ id: string; command: string; done: boolean }>;
}

/** 工具执行上下文，统一注入工作目录等运行时信息，避免工具各自读 process.env。 */
export interface ToolContext {
  /** 工具执行的工作目录，命令执行与相对路径都以它为基准。 */
  cwd: string;
  /** 可选的改动追踪器；写/改类工具落盘前用它记录旧状态，支持撤销。 */
  tracker?: ChangeTracker;
  /** 可选的计划存储；updatePlan 工具用它保存当前待办清单。 */
  plan?: PlanStore;
  /** 可选的子 Agent 调度器；delegate 工具用它把子任务交给子 Agent（可指定类型），返回其结论。 */
  delegate?: (task: string, agentName?: string) => Promise<string>;
  /** 可选的持久化 Shell；executeCommand 用它顺序执行以保留 cd/env。 */
  shell?: ShellSession;
  /** 可选的后台进程管理器；bgStart/bgOutput/bgStop 用它。 */
  background?: BackgroundManager;
  /** 为真时，writeFile/editFile 只允许写工作目录内的文件（配合沙箱使用）。 */
  confineWrites?: boolean;
}

/** 工具执行结果。ok=false 时 output 描述失败原因，仍会回传给模型供其纠错。 */
export interface ToolResult {
  ok: boolean;
  output: string;
}

/** 简化的参数 schema，使用大写类型字面量（内部约定，registry 转为标准 JSON Schema）。 */
export interface ToolParameterSchema {
  type: "OBJECT" | "STRING" | "INTEGER" | "NUMBER" | "BOOLEAN" | "ARRAY";
  description?: string;
  properties?: Record<string, ToolParameterSchema>;
  required?: string[];
  items?: ToolParameterSchema;
  enum?: string[];
  /** 额外约束（与 JSON Schema 对齐，用于校验器）。 */
  additionalProperties?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
}

/** 工具接口：声明 + 执行器。execute 必须为 async，统一错误处理在 registry 包装。 */
export interface Tool {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
  /** 可选的原始 JSON Schema（如 MCP 工具自带），存在时优先于 parameters 直接透传给模型。 */
  parametersJsonSchema?: Record<string, unknown>;
  execute: (
    args: Record<string, unknown>,
    ctx: ToolContext,
  ) => Promise<ToolResult>;
}

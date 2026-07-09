// Agent 核心：ReAct 思考-执行循环（流式输出 + 工具调用 + 执行前审批）。
// 维护跨轮精简历史，单次任务内进行多轮"模型思考→工具调用→结果回传"，直到模型给出最终文本。
// 通过 AsyncGenerator 产出事件，把渲染决策交给调用方（REPL/CLI）；执行前确认走注入的 confirm 回调。

import type {
  LLM,
  LLMContent as Content,
  LLMPart as Part,
  LLMFunctionCall as FunctionCall,
} from "./llm.js";
import type { ToolRegistry } from "./tools/registry.js";
import { optimizePrompt } from "./optimizer.js";
import type { AuditLogger } from "./audit.js";
import { truncateForAudit } from "./audit.js";
import type { AutoMemory } from "./autoMemory.js";

/** 工具结果回传给模型的最大长度，超出截断以防 context 膨胀。 */
const MAX_TOOL_OUTPUT_TO_MODEL = 20_000;

/** REPL 展示工具输出时的截断长度。 */
const MAX_TOOL_OUTPUT_TO_DISPLAY = 800;

/** 会改动系统状态、执行前需要用户确认的工具。 */
const MUTATING_TOOLS = new Set([
  "writeFile",
  "editFile",
  "multiEdit",
  "applyPatch",
  "editNotebook",
  "executeCommand",
  "gitCommit",
  "gitBranch",
  "createPR",
  "bgStart",
]);

/** 改文件类工具：--accept-edits 档位下自动放行这些，命令类仍需确认。 */
const EDIT_TOOLS = new Set(["writeFile", "editFile", "multiEdit", "applyPatch", "editNotebook"]);

/** 确认预览里每段最多展示的行数。 */
const PREVIEW_MAX_LINES = 20;

/** 跨轮历史的字符预算，超过则触发压缩以控制上下文体积（无 token 用量时的兜底估算）。 */
const HISTORY_CHAR_BUDGET = 24_000;

/** 压缩时保留的最近 Content 条数（其余摘要化）。 */
const KEEP_RECENT = 20;

/** 已知模型窗口时的压缩触发比例（用真实 prompt token 数对比窗口）。 */
const COMPACT_THRESHOLD = 0.9;

/** 摘要调用单段的字符上限：旧历史超过则分段滚动摘要，避免摘要调用自身超窗。 */
const SUMMARIZE_CHUNK_CHARS = 150_000;

export interface AgentOptions {
  /** 单次任务最大思考循环数，默认 8。 */
  maxLoops?: number;
  /** 工作目录，写入系统提示词供模型参考。 */
  cwd: string;
  /** 用户自定义系统提示词，追加在默认提示词之后。 */
  userSystemPrompt?: string;
  /** 为真则跳过所有执行前确认（对应 CLI 的 --auto）。 */
  autoApprove?: boolean;
  /** 为真则自动放行改文件类工具，命令类仍需确认（对应 CLI 的 --accept-edits）。 */
  acceptEdits?: boolean;
  /** 关于用户的长期记忆（偏好/习惯），注入系统提示词。 */
  memory?: string;
  /** 本次工作的长期目标，贯穿整个任务，注入系统提示词。 */
  goal?: string;
  /** 跨轮历史字符预算，超过才压缩。默认 24k（保守）；接大上下文模型时应调高。 */
  contextBudget?: number;
  /** 模型上下文窗口（token 数）。设置后用真实 token 用量按比例触发压缩，比字符估算准确。 */
  contextWindow?: number;
  /** 压缩时保留的最近历史条数（其余摘要化）。默认 20，保证压缩瞬间不丢近期细节。 */
  keepRecent?: number;
  /** 本项目的说明与约定（AGENTS.md 内容），注入系统提示词。 */
  projectConfig?: string;
  /** 权限判定回调：按工具名与参数返回放行/拒绝/询问。 */
  checkPermission?: (tool: string, args: Record<string, unknown>) => PermissionDecision;
  /** 工具前后钩子：preToolUse 可拦截，postToolUse 在成功后运行。 */
  hooks?: ToolHooks;
  /** 可用的子 Agent 类型（名字+简介），注入系统提示词供 delegate 选用。 */
  subAgents?: Array<{ name: string; description: string }>;
  /** 可选的审计日志器，记录每次工具调用便于合规审查。 */
  auditLogger?: AuditLogger;
  /** 可选的自动记忆管理器，任务结束后自动提取关键上下文。 */
  autoMemory?: AutoMemory;
  /** 验证闭环：为真则强化「改完必跑测试/构建，失败必修到通过」的默认行为。默认 true。 */
  verifyLoop?: boolean;
  /** 卡死/循环保护：为真则检测到「反复相同操作」时提前结束并以 stuck 结束原因收尾，供上层切换更强模型接手。默认 true。 */
  loopGuard?: boolean;
  /** 额外需执行前确认的工具名（在内置改动类之外补充，如桌面模拟点击/GitHub 建仓推送等高风险自定义工具）。 */
  mutatingTools?: string[];
}

/** 卡死探测：同一「回合签名」在最近这么多回合内出现达到 LOOP_REPEAT 次即判定为循环。 */
const LOOP_WINDOW = 6;
/** 卡死探测：回合签名重复达到这个次数即判定卡死（允许本地先试错 2 次，第 3 次相同即接手）。 */
const LOOP_REPEAT = 3;
/** 卡死探测豁免：这些工具本来就靠反复同参调用轮询（如看后台进程输出），整回合都是它们时不计入签名。 */
const POLLING_TOOLS = new Set(["bgOutput", "bgList"]);
/** 「只逛不干」探测：连续这么多回合只跑命令/读文件、一个文件都不写，判定原地空转（区别于重复循环）。 */
const NO_PROGRESS_LIMIT = 22;
/** 「打转」探测：同一条命令/工具调用（同参）在整轮任务里累计出现这么多次，判定反复跑同一操作（如反复跑同一条失败构建）。 */
const SAME_CALL_LIMIT = 5;
/** 「打转」探测：同一个文件在整轮任务里被反复改动这么多次，判定在一个文件上打转改不对（改完编辑内容各不同、绕不过重复签名检测）。 */
const FILE_THRASH_LIMIT = 8;

/** 执行前向用户展示的确认请求。 */
export interface ApprovalRequest {
  tool: string;
  /** 一句话标题，如「编辑文件 src/x.ts」。 */
  title: string;
  /** 多行预览（diff / 命令 / 内容片段）。 */
  detail: string;
  /** 调用主体（命令原文/文件路径），供「始终允许」生成前缀规则。 */
  subject?: string;
  /** 工具原始参数（如 path/oldString/newString/content/edits）：供 IDE 集成算出改动后内容、做编辑器内联 diff。 */
  args?: Record<string, unknown>;
}

/** 执行前确认回调：返回 true 表示允许执行。 */
export type ConfirmFn = (req: ApprovalRequest) => Promise<boolean>;

/** 权限判定结果：直接放行 / 直接拒绝 / 照常询问。 */
export type PermissionDecision = "allow" | "deny" | "ask";

/** 工具前后钩子的最小接口。 */
export interface ToolHooks {
  preToolUse(tool: string, args: Record<string, unknown>): Promise<{ block: boolean; reason?: string }>;
  postToolUse(tool: string, args: Record<string, unknown>): Promise<void>;
  /** 可选：生命周期钩子（sessionStart 会话开始 / stop 任务结束）。 */
  lifecycle?(event: "sessionStart" | "stop", info?: Record<string, unknown>): Promise<void>;
}

/** Agent 运行过程中产出的事件，调用方据此渲染思考过程与最终回复。 */
export type AgentEvent =
  | { type: "loop"; index: number; max: number }
  | { type: "text_delta"; text: string }
  | { type: "tool_call"; name: string; args: Record<string, unknown> }
  | {
      type: "tool_result";
      name: string;
      ok: boolean;
      output: string;
      truncated: boolean;
    }
  | { type: "text"; text: string }
  | { type: "notice"; text: string }
  | { type: "compacted"; before: number; after: number }
  | {
      type: "finish";
      reason: "final" | "max_loops" | "error" | "aborted" | "stuck";
      loops: number;
      error?: string;
      /** 模型返回的 finishReason（STOP/MAX_TOKENS/SAFETY 等），便于排查结束原因。 */
      finishReason?: string;
      /** reason 为 stuck 时的卡死类型（如 repeated_tool_calls），供上层决定是否切换更强模型接手。 */
      stuckReason?: string;
    };

export class Agent {
  // 跨轮历史保存完整的 Content（含 functionCall/functionResponse），压缩时可能整体替换，故非 readonly。
  private history: Content[] = [];
  // 历史字符数增量缓存：避免每次压缩检查都全量 JSON.stringify（O(n)→O(1)）。
  // 每次 push 历史时累加，清空/导入/压缩时重置，保证压缩检查始终是 O(1)。
  private historyChars: number = 0;
  private readonly maxLoops: number;
  private readonly autoApprove: boolean;
  private readonly acceptEdits: boolean;
  private memory: string;
  private projectConfig: string;
  private goal: string;
  private userSystemPrompt: string;
  private blueprint: string;
  private readonly contextBudget_: number;
  private readonly contextWindow_: number; // 模型上下文窗口（token），0 = 未知（退回字符估算）
  private readonly keepRecent_: number; // 压缩时保留的最近条数
  private lastPromptTokens_ = 0; // 最近一次模型调用的真实 prompt token 数（服务器不报则保持 0）
  private confirm?: ConfirmFn;
  private readonly auditLogger?: AuditLogger;
  private readonly autoMemory?: AutoMemory;
  // 内置改动类工具 + 调用方追加的高风险自定义工具（如桌面模拟点击/GitHub 推送），都需执行前确认。
  private readonly mutatingTools: Set<string>;

  constructor(
    private readonly llm: LLM,
    private readonly registry: ToolRegistry,
    private readonly options: AgentOptions,
  ) {
    // 防御 --max-loops 传入非法值（NaN/负数）导致的死循环。默认 25，兼顾复杂任务与失控保护。
    this.maxLoops =
      typeof options.maxLoops === "number" && options.maxLoops > 0 ? options.maxLoops : 25;
    this.autoApprove = options.autoApprove ?? false;
    this.acceptEdits = options.acceptEdits ?? false;
    this.memory = options.memory ?? "";
    this.projectConfig = options.projectConfig ?? "";
    this.goal = options.goal ?? "";
    this.userSystemPrompt = options.userSystemPrompt ?? "";
    this.blueprint = (options as AgentOptions & { blueprint?: string }).blueprint ?? "";
    this.contextBudget_ =
      typeof options.contextBudget === "number" && options.contextBudget > 0
        ? options.contextBudget
        : HISTORY_CHAR_BUDGET;
    this.contextWindow_ =
      typeof options.contextWindow === "number" && options.contextWindow > 0
        ? options.contextWindow
        : 0;
    this.keepRecent_ =
      typeof options.keepRecent === "number" && options.keepRecent > 0
        ? options.keepRecent
        : KEEP_RECENT;
    this.auditLogger = options.auditLogger;
    this.autoMemory = options.autoMemory;
    this.mutatingTools = new Set([...MUTATING_TOOLS, ...(options.mutatingTools ?? [])]);
  }

  /** 设置本次工作的长期目标，本会话即时生效（持久化由调用方负责）。 */
  setGoal(goal: string): void {
    this.goal = goal.trim();
  }

  /** 设置用户自定义指令/人设，本会话即时生效（持久化由调用方负责）。 */
  setUserSystemPrompt(text: string): void {
    this.userSystemPrompt = text.trim();
  }

  /** 追加一条长期记忆，本会话即时生效（持久化由调用方负责）。 */
  addMemory(note: string): void {
    const line = `- ${note.trim()}`;
    this.memory = this.memory ? `${this.memory}\n${line}` : line;
  }

  /** 整体替换长期记忆，本会话即时生效（持久化由调用方负责）。 */
  setMemory(text: string): void {
    this.memory = text.trim();
  }

  /** 设置/刷新本项目配置（如 /init 生成 AGENTS.md 后即时生效）。 */
  setProjectConfig(content: string): void {
    this.projectConfig = content.trim();
  }
  setBlueprint(text: string): void {
    this.blueprint = text.trim();
  }

  /** 注入执行前确认回调（REPL/CLI 提供交互实现）。 */
  setConfirm(fn: ConfirmFn): void {
    this.confirm = fn;
  }

  /**
   * 获取供子 Agent 使用的父上下文：当前长期目标 + 最近若干轮对话摘要。
   * delegate 调用时注入到子 Agent 任务前，让子 Agent 知道父任务背景（之前完全不传，子 Agent 两眼一抹黑）。
   * 只取最近 6 条 history（约 3 轮 user+model），每条截断到 500 字符，避免把整个历史灌进子 Agent 反而爆其上下文。
   */
  getDelegateContext(): { goal: string; recentSummary: string } {
    const recent = this.history.slice(-6);
    const lines: string[] = [];
    for (const c of recent) {
      const role = c.role === "user" ? "用户" : "AI";
      for (const p of c.parts ?? []) {
        if (typeof p.text === "string" && p.text.length > 0) {
          const text = p.text.length > 500 ? `${p.text.slice(0, 500)}…` : p.text;
          lines.push(`[${role}] ${text}`);
        } else if (p.functionCall) {
          const fc = p.functionCall;
          const args = JSON.stringify(fc.args ?? {}).slice(0, 120);
          lines.push(`[AI 调用工具] ${fc.name}(${args})`);
        } else if (p.functionResponse) {
          const fr = p.functionResponse;
          const out = typeof fr.response?.output === "string" ? fr.response.output.slice(0, 120) : "";
          lines.push(`[工具结果] ${fr.name}: ${out}`);
        }
      }
    }
    return { goal: this.goal, recentSummary: lines.join("\n") };
  }

  /** 已注册工具名，供 REPL 的 /tools 等动态展示。 */
  get toolNames(): string[] {
    return this.registry.names;
  }

  /** 组装系统提示词：默认人设 + 工作目录 + 工具清单 + 用户自定义。 */
  private buildSystemPrompt(): string {
    const lines: string[] = [
      "你是一个自主的命令行编程 Agent，能够通过工具查看文件、执行命令、修改代码来解决用户的问题。",
      `当前工作目录：${this.options.cwd}`,
      `可用工具：${this.registry.names.join(", ")}。`,
      "工具使用建议：查找文件用 glob、搜索内容用 grep、读文件用 readFile（带行号）；改动已有文件优先用 editFile 做精确替换，同一文件多处改用 multiEdit、跨多个文件的成套改动用 applyPatch（均原子生效），仅新建文件或整体重写时才用 writeFile；需要最新或外部信息用 webSearch 搜索、webFetch 抓取网页；用户明确表达偏好/习惯时用 remember 记下来；遇到多步骤任务先用 updatePlan 列出待办清单，每完成一步就更新状态；相对独立、只需读取/调研的大子任务，可用 delegate 交给只读子 Agent 处理；查看 git 状态/改动/历史用 gitInfo，本地提交用 gitCommit（不会推送）；长驻进程（如 dev server）用 bgStart 后台启动，再用 bgOutput 看输出、bgStop 停止。",
      "工作原则：",
      "1. 先观察再动手：读文件、列目录、查 git 状态，确认现状后再修改。",
      "2. 修改代码后必须运行相关测试或检查命令验证修改是否正确。",
      "3. 遇到失败要分析根因并修复，不要重复同样的失败尝试。",
      "4. 任务完成后用简洁的中文总结所做的事与结果。",
      "5. 涉及破坏性操作（删除、强推等）前先说明意图。",
    ];
    if (this.options.verifyLoop !== false) {
      // 验证闭环（对标 Claude Code 的默认习惯）：把「跑→修→重跑」定为硬性收尾流程。
      lines.push(
        "",
        "# 验证闭环（务必执行，不可省略）：",
        "- 只要你改动了代码，收尾前必须实际运行验证命令：优先跑测试（如 npm test / pytest），没有测试就跑构建或类型检查（如 npm run build / tsc / 相应 lint）。用 executeCommand 真跑，不要假设结果。",
        "- 命令失败：读报错→定位根因→修复→重跑，直到通过。同一个错误连续两次修不好，就停下来把错误和你的判断如实告诉用户，不要空转。",
        "- 找不到可用的验证命令时，先说明你查过哪些（package.json scripts、Makefile 等）都没有，再请用户给出运行/测试方式，不要默默跳过验证就宣称完成。",
        "- 只有验证通过（或已如实说明无法验证的原因）后，才做最终总结。",
      );
    }
    if (this.options.subAgents && this.options.subAgents.length > 0) {
      lines.push(
        "",
        "可用的子 Agent 类型（用 delegate 的 agent 参数指定）：",
        ...this.options.subAgents.map((a) => `- ${a.name}：${a.description || "（无描述）"}`),
      );
    }
    if (this.userSystemPrompt) {
      lines.push("", "附加要求（用户自定义，请优先遵循）：", this.userSystemPrompt);
    }
    if (this.goal) {
      lines.push("", "# 本次工作的长期目标（贯穿整个任务，每一步都朝它推进）：", this.goal);
    }
    if (this.projectConfig) {
      lines.push("", "# 本项目的说明与约定（AGENTS.md，请优先遵循）：", this.projectConfig);
    }
    if (this.blueprint) {
      lines.push("", "# 项目蓝图（架构 + 设计系统，是本项目最高准则，请严格遵循）：", this.blueprint);
    }
    if (this.memory) {
      lines.push("", "# 关于用户的长期记忆（请在本次任务中遵循）：", this.memory);
    }
    return lines.join("\n");
  }

  /** 清空跨轮对话历史，开启新会话。 */
  clearHistory(): void {
    this.history.length = 0;
    this.historyChars = 0;
  }

  get historyLength(): number {
    return this.history.length;
  }

  /** 当前上下文的近似字符数（用于用量展示）。增量缓存，O(1)。 */
  get contextChars(): number {
    return this.historyChars;
  }

  /** 触发压缩的字符预算（用于用量展示）。 */
  get contextBudget(): number {
    return this.contextBudget_;
  }

  /** 最近一次模型调用的真实 prompt token 数（0 = 服务器未报告）。 */
  get contextTokens(): number {
    return this.lastPromptTokens_;
  }

  /** 模型上下文窗口（token 数，0 = 未设置）。 */
  get contextWindow(): number {
    return this.contextWindow_;
  }

  /** 导出当前完整历史（用于会话保存）。 */
  exportHistory(): Content[] {
    return [...this.history];
  }

  /** 导入历史（用于会话恢复），替换当前历史并重置字符缓存。 */
  importHistory(history: Content[]): void {
    this.history = [...history];
    this.recomputeHistoryChars();
  }

  /** 提示词优化：把口语需求改写成清晰、结构化、便于执行的提示词。 */
  async optimize(rough: string): Promise<string> {
    return optimizePrompt(this.llm, rough);
  }

  /**
   * 运行一次任务：接收用户输入，进入 ReAct 循环，产出事件流。
   * 跨轮历史只保存精简的 user/model 文本，工具调用中间过程不进历史。
   */
  async *run(
    userInput: string,
    signal?: AbortSignal,
    images?: Array<{ mimeType: string; data: string }>,
  ): AsyncGenerator<AgentEvent, void, unknown> {
    // 历史接近预算时先整理成摘要，无缝延续对话（用户几乎无感）。
    const cr = await this.compactIfNeeded(signal);
    if (cr.compacted) yield { type: "compacted", before: cr.before, after: cr.after };

    const systemPrompt = this.buildSystemPrompt();

    // contents = 完整跨轮历史（含工具调用中间过程）+ 本轮 user 消息；循环中持续追加。
    // currentChars 增量跟踪 contents 字符数，避免每次压缩检查都全量序列化。
    const contents: Content[] = [...this.history];
    let currentChars = this.historyChars;
    // 图片附件作为 inlineData 部件附在用户消息上（多模态模型可直接看截图排错）。
    const userMsg: Content = {
      role: "user",
      parts: [{ text: userInput }, ...(images ?? []).map((d) => ({ inlineData: d }))],
    };
    contents.push(userMsg);
    currentChars += Agent.contentChars(userMsg);
    // 用户消息立即落库：即使模型还没回复就被中断，用户消息也不会丢失。
    this.commitHistory(contents, currentChars);

    let loop = 0;
    let finalText = "";
    // 卡死探测：记录每个「有工具调用的回合」的签名，用于识别本地模型反复相同操作的循环。
    const roundSigs: string[] = [];
    // 「只逛不干」探测：能改文件的会话里，连续多回合只跑命令/读文件、一个文件都不写 = 原地空转。
    // 只读子 Agent / 计划模式没有改文件工具，天生豁免（它们本就不该写文件）。
    const canEdit = this.registry.names.some((n) => EDIT_TOOLS.has(n));
    let roundsSinceEdit = 0;
    // 「打转」探测：整轮累计——同一条调用出现几次、同一个文件被改几次；抓「反复跑同一失败命令 / 在一个文件上改不对」。
    const callCounts = new Map<string, number>();
    const fileEditCounts = new Map<string, number>();

    while (true) {
      if (signal?.aborted) {
        finalText = "（已中断本次任务。）";
        yield { type: "notice", text: finalText };
        currentChars = this.appendNoticeAndCommit(contents, currentChars, finalText);
        yield { type: "finish", reason: "aborted", loops: loop };
        this.triggerAutoMemory(contents, loop);
        break;
      }
      if (loop >= this.maxLoops) {
        finalText = `（已达最大思考循环数 ${this.maxLoops}，任务未完成。可继续提问让我接着处理。）`;
        yield { type: "notice", text: finalText };
        // 追加 model 说明并落库，保证历史以 model 结尾、可安全续接。
        currentChars = this.appendNoticeAndCommit(contents, currentChars, finalText);
        yield { type: "finish", reason: "max_loops", loops: loop };
        this.triggerAutoMemory(contents, loop);
        break;
      }
      loop++;
      yield { type: "loop", index: loop, max: this.maxLoops };

      // 流式生成：边收边产出 text_delta，同时累积完整文本、functionCall 与结束原因。
      let fullText = "";
      const functionCallParts: Part[] = [];
      const calls: FunctionCall[] = [];
      let finishReason: string | undefined;
      try {
        const stream = await this.llm.generateStream(
          contents,
          this.registry.declarations,
          systemPrompt,
          signal,
        );
        for await (const chunk of stream) {
          if (signal?.aborted) break; // 中断则停止读取本轮流（下一轮循环开头会收尾）
          const parts = chunk.candidates?.[0]?.content?.parts ?? [];
          for (const part of parts) {
            if (typeof part.text === "string" && part.text.length > 0) {
              fullText += part.text;
              yield { type: "text_delta", text: part.text };
            }
            if (part.functionCall) {
              functionCallParts.push({ functionCall: part.functionCall });
              calls.push(part.functionCall);
            }
          }
          const fr = chunk.candidates?.[0]?.finishReason;
          if (fr) finishReason = String(fr);
        }
      } catch (err) {
        // 用户主动中断（abort）会让 fetch 抛 AbortError，统一走 aborted 路径，避免误报为出错。
        if (signal?.aborted) {
          finalText = "（已中断本次任务。）";
          yield { type: "notice", text: finalText };
          currentChars = this.appendNoticeAndCommit(contents, currentChars, finalText);
          yield { type: "finish", reason: "aborted", loops: loop };
          this.triggerAutoMemory(contents, loop);
          break;
        }
        const msg = err instanceof Error ? err.message : String(err);
        yield { type: "finish", reason: "error", loops: loop, error: msg };
        // 错误时保留已完成回合：若 contents 以 user 结尾（本轮已有工具结果或用户输入），
        // 补一个 model 错误占位消息再落库，避免下一轮 user-user 连续，同时保留上下文。
        // 若 contents 已以 model 结尾（不应发生在 error 分支，防御性处理），直接落库。
        const last = contents[contents.length - 1];
        if (last && last.role === "user") {
          currentChars = this.appendNoticeAndCommit(
            contents,
            currentChars,
            `（模型调用出错：${msg}）`,
          );
        } else {
          this.commitHistory(contents, currentChars);
        }
        return;
      }

      // 记录本次调用的真实 token 用量（usage 在流末尾到达，此时已就绪）。
      const usage = this.llm.lastUsage;
      if (usage && usage.promptTokens > 0) this.lastPromptTokens_ = usage.promptTokens;

      // 重建模型回复内容（文本在前、functionCall 在后）写入上下文，
      // 否则下一轮模型不知道自己说过/调用过什么。
      const modelParts: Part[] = [];
      if (fullText.length > 0) modelParts.push({ text: fullText });
      modelParts.push(...functionCallParts);

      // 无任何内容：可能被安全策略拦截。
      if (modelParts.length === 0) {
        finalText = `（模型未返回内容${finishReason ? `，结束原因：${finishReason}` : ""}）`;
        yield { type: "notice", text: finalText };
        currentChars = this.appendNoticeAndCommit(contents, currentChars, finalText);
        yield { type: "finish", reason: "final", loops: loop, finishReason };
        this.triggerAutoMemory(contents, loop);
        break;
      }
      const modelMsg: Content = { role: "model", parts: modelParts };
      contents.push(modelMsg);
      currentChars += Agent.contentChars(modelMsg);

      if (calls.length === 0) {
        // 无工具调用即最终回复（正文已在流式阶段产出，这里给出完整文本供管道/历史使用）。
        finalText = fullText || "（模型未返回文本）";
        yield { type: "text", text: finalText };
        this.commitHistory(contents, currentChars);
        yield { type: "finish", reason: "final", loops: loop, finishReason };
        this.triggerAutoMemory(contents, loop);
        break;
      }

      // 并行执行工具：前置检查（权限/确认/钩子）按顺序进行保证用户交互清晰，
      // 通过检查的工具调用并行执行（Promise.all）提升吞吐，结果按原始顺序回传保证 id 配对。
      // 手动迭代 executeToolCalls 生成器，逐个产出事件，最终收集 responseParts。
      const toolGen = this.executeToolCalls(calls, signal);
      let responseParts: Part[] = [];
      while (true) {
        const result = await toolGen.next();
        if (result.done) {
          responseParts = result.value;
          break;
        }
        // tool_result 事件发出前先提交历史（含本轮 modelMsg / functionCall），
        // 让外部 exportHistory() 能拿到最新进度（用户切走再切回来看得到）。
        if (result.value.type === "tool_result") {
          this.commitHistory(contents, currentChars);
        }
        yield result.value;
      }
      // 工具结果以 user 角色回传（内部中立格式，llm.ts 转为 OpenAI tool 消息）。
      const toolMsg: Content = { role: "user", parts: responseParts };
      contents.push(toolMsg);
      currentChars += Agent.contentChars(toolMsg);
      // 每轮工具调用完成后提交历史（含完整 functionResponse），让下一轮 loop 事件时的增量保存拿到完整进度。
      this.commitHistory(contents, currentChars);

      // 循环内压缩检查：工具结果追加后，若 contents 超预算就就地压缩，避免单次 run() 内多轮工具调用导致历史无限增长超窗。
      // 之前只在 run() 起点检查一次，长任务（如多文件重构、反复改-测-改）会在中途超窗失败。
      const loopCr = await this.compactContentsIfNeeded(contents, currentChars, signal);
      if (loopCr.compacted) {
        currentChars = loopCr.chars;
        yield { type: "compacted", before: loopCr.before, after: loopCr.after };
      }

      // 卡死探测：把本回合的工具调用归一化成一个「回合签名」，若同一签名在最近 LOOP_WINDOW
      // 个回合里出现达 LOOP_REPEAT 次，说明模型在反复做完全相同的操作（典型的无限循环，
      // 如反复读同一文件、反复跑同一条失败命令），提前停止并以 stuck 收尾，交由上层切换更强模型接手。
      if (this.options.loopGuard !== false) {
        // 「只逛不干」探测：本回合有没有真正改文件；连续太多回合不写文件 = 原地空转，交给更强模型接手。
        const editedThisRound = calls.some((c) => EDIT_TOOLS.has(c.name ?? ""));
        roundsSinceEdit = editedThisRound ? 0 : roundsSinceEdit + 1;
        if (canEdit && roundsSinceEdit >= NO_PROGRESS_LIMIT) {
          finalText = `（检测到已连续 ${roundsSinceEdit} 轮只查看/执行命令、迟迟没有实际改动文件，疑似原地空转，已提前停止。）`;
          yield { type: "notice", text: finalText };
          currentChars = this.appendNoticeAndCommit(contents, currentChars, finalText);
          yield { type: "finish", reason: "stuck", loops: loop, stuckReason: "no_progress" };
          this.triggerAutoMemory(contents, loop);
          break;
        }
        // 「打转」探测（整轮累计）：同一条命令/调用反复跑，或在同一个文件上反复改都改不对。
        let thrash: string | null = null;
        for (const c of calls) {
          const name = c.name ?? "";
          if (POLLING_TOOLS.has(name)) continue; // 轮询类豁免
          const csig = `${name}|${Agent.stableStringify(c.args)}`;
          const cn = (callCounts.get(csig) ?? 0) + 1;
          callCounts.set(csig, cn);
          if (cn >= SAME_CALL_LIMIT) { thrash = `同一操作已重复执行 ${cn} 次（如反复跑同一条失败的命令），却始终没解决`; break; }
          const p = c.args && typeof (c.args as Record<string, unknown>).path === "string" ? String((c.args as Record<string, unknown>).path) : "";
          if (EDIT_TOOLS.has(name) && p) {
            const fn = (fileEditCounts.get(p) ?? 0) + 1;
            fileEditCounts.set(p, fn);
            if (fn >= FILE_THRASH_LIMIT) { thrash = `同一个文件（${p}）已被反复改动 ${fn} 次仍未通过，疑似在一个文件上打转、方向不对`; break; }
          }
        }
        if (thrash) {
          finalText = `（检测到${thrash}，疑似陷入僵局，已提前停止本次尝试。）`;
          yield { type: "notice", text: finalText };
          currentChars = this.appendNoticeAndCommit(contents, currentChars, finalText);
          yield { type: "finish", reason: "stuck", loops: loop, stuckReason: "thrash" };
          this.triggerAutoMemory(contents, loop);
          break;
        }
        // 整回合都是轮询类工具（如反复看后台输出）属正常等待，不计入签名。
        const allPolling = calls.every((c) => POLLING_TOOLS.has(c.name ?? ""));
        const sig = allPolling
          ? ""
          : calls
              .map((c) => `${c.name ?? ""}|${Agent.stableStringify(c.args)}`)
              .sort()
              .join(";;");
        if (sig) {
          roundSigs.push(sig);
          const windowSigs = roundSigs.slice(-LOOP_WINDOW);
          const repeats = windowSigs.filter((s) => s === sig).length;
          // 双条件防误判：本回合签名重复≥3 次，且窗口内几乎没有新动作（不同签名≤2 种）。
          // 正常的「改→测→再改→再测」里测试命令虽重复，但每次改动不同（签名种类多），不会误伤。
          const distinct = new Set(windowSigs).size;
          if (repeats >= LOOP_REPEAT && distinct <= 2) {
            finalText = "（检测到模型在反复执行相同的操作、疑似陷入循环，已提前停止本次尝试。）";
            yield { type: "notice", text: finalText };
            currentChars = this.appendNoticeAndCommit(contents, currentChars, finalText);
            yield { type: "finish", reason: "stuck", loops: loop, stuckReason: "repeated_tool_calls" };
            this.triggerAutoMemory(contents, loop);
            break;
          }
        }
      }
    }
  }

  /** 异步触发自动记忆提取（不阻塞主流程，静默失败）。 */
  private triggerAutoMemory(contents: Content[], rounds: number): void {
    // 任务收尾统一节点：顺带触发 stop 生命周期钩子（后台运行，失败静默）。
    void this.options.hooks?.lifecycle?.("stop", { rounds }).catch(() => {});
    if (!this.autoMemory) return;
    // 异步执行，不 await：让主流程立即返回，记忆提取在后台完成
    this.autoMemory.extractAndSave(contents, rounds).catch(() => {
      // 静默忽略，自动记忆失败不影响主流程
    });
  }

  /**
   * 提交历史与字符缓存：原子替换 this.history 与 this.historyChars。
   * run 循环中每轮结束（最终回复/中断/上限）调用一次，保证压缩检查读到最新值。
   */
  private commitHistory(contents: Content[], chars: number): void {
    this.history = contents;
    this.historyChars = chars;
  }

  /**
   * 追加一条 model notice 消息并落库，返回更新后的字符数。
   * 统一处理 aborted/max_loops/error/无内容分支的落库逻辑，保证历史以 model 结尾可安全续接。
   */
  private appendNoticeAndCommit(
    contents: Content[],
    chars: number,
    noticeText: string,
  ): number {
    const msg: Content = { role: "model", parts: [{ text: noticeText }] };
    contents.push(msg);
    const newChars = chars + Agent.contentChars(msg);
    this.commitHistory(contents, newChars);
    return newChars;
  }

  /** 把工具参数稳定序列化（键按字典序），用于卡死探测时比较两次调用是否完全相同（不受键顺序影响）。 */
  private static stableStringify(value: unknown): string {
    if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
    if (Array.isArray(value)) return `[${value.map((v) => Agent.stableStringify(v)).join(",")}]`;
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${Agent.stableStringify(obj[k])}`).join(",")}}`;
  }

  /** 估算单条 Content 的字符数（用于增量累加，避免全量 JSON.stringify）。 */
  private static contentChars(c: Content): number {
    let n = 0;
    for (const p of c.parts ?? []) {
      if (typeof p.text === "string") {
        n += p.text.length;
      } else if (p.functionCall) {
        n += JSON.stringify(p.functionCall).length;
      } else if (p.functionResponse) {
        n += JSON.stringify(p.functionResponse).length;
      } else if (p.inlineData) {
        n += p.inlineData.data.length; // 图片按 base64 体积计入预算，避免带图历史绕过压缩
      }
    }
    return n;
  }

  /** 全量重算历史字符数（用于导入/压缩后整体替换场景）。 */
  private recomputeHistoryChars(): void {
    let n = 0;
    for (const c of this.history) n += Agent.contentChars(c);
    this.historyChars = n;
  }

  /**
   * 并行执行一批工具调用：前置检查（权限/确认/钩子）按顺序进行保证用户交互清晰，
   * 通过检查的工具并行执行提升吞吐，结果按原始 calls 顺序回传保证 id 配对。
   * 拒绝/拦截的调用直接生成错误响应，不参与并行执行。
   * 以 AsyncGenerator 形式产出 tool_call/tool_result 事件，return 最终的 responseParts。
   */
  private async *executeToolCalls(
    calls: FunctionCall[],
    _signal: AbortSignal | undefined,
  ): AsyncGenerator<AgentEvent, Part[], unknown> {
    // 阶段 1：按顺序做前置检查（权限/确认/钩子），收集每个调用的执行计划。
    // 顺序进行是为了让用户逐个确认，避免并行弹窗造成混乱。
    type Plan =
      | { kind: "rejected"; toolName: string; id?: string; reason: string }
      | { kind: "run"; toolName: string; id?: string; args: Record<string, unknown> };

    const plans: Plan[] = [];
    for (const call of calls) {
      const toolName = call.name ?? "";
      const args =
        call.args && typeof call.args === "object"
          ? (call.args as Record<string, unknown>)
          : {};
      const id = call.id;
      yield { type: "tool_call", name: toolName, args };

      // 权限判定：deny 直接拒绝、allow 直接放行、ask 走执行前确认。
      const decision = this.options.checkPermission?.(toolName, args) ?? "ask";
      if (decision === "deny") {
        const reason = "此操作被权限规则拒绝，已跳过。";
        plans.push({ kind: "rejected", toolName, id, reason });
        this.auditLogger?.log({
          timestamp: new Date().toISOString(),
          tool: toolName,
          args,
          outcome: "rejected",
          rejectReason: reason,
          callId: id,
        });
        continue;
      }

      // 执行前审批：改动类工具在未被规则放行时需用户确认。
      // --accept-edits 档位下，改文件类工具自动放行，命令类仍需确认。
      const needsAsk =
        this.mutatingTools.has(toolName) &&
        decision !== "allow" &&
        !(this.acceptEdits && EDIT_TOOLS.has(toolName));
      if (needsAsk) {
        const approved = await this.requestApproval(toolName, args);
        if (!approved) {
          const reason = "用户拒绝了此操作，已跳过。";
          plans.push({ kind: "rejected", toolName, id, reason });
          this.auditLogger?.log({
            timestamp: new Date().toISOString(),
            tool: toolName,
            args,
            outcome: "rejected",
            rejectReason: reason,
            callId: id,
          });
          continue;
        }
      }

      // preToolUse 钩子：命中且非零退出则拦截该调用。
      if (this.options.hooks) {
        const hook = await this.options.hooks.preToolUse(toolName, args);
        if (hook.block) {
          const reason = hook.reason ?? "被 preToolUse 钩子拦截。";
          plans.push({ kind: "rejected", toolName, id, reason });
          this.auditLogger?.log({
            timestamp: new Date().toISOString(),
            tool: toolName,
            args,
            outcome: "rejected",
            rejectReason: reason,
            callId: id,
          });
          continue;
        }
      }

      plans.push({ kind: "run", toolName, id, args });
    }

    // 阶段 2：并行执行所有通过前置检查的工具调用。
    // 每个执行单元返回带原始索引的结果，便于按顺序回传。
    const execResults = await Promise.all(
      plans.map(async (plan, index) => {
        if (plan.kind === "rejected") {
          return { index, ok: false, output: plan.reason, toolName: plan.toolName, id: plan.id, args: {} };
        }
        const startMs = Date.now();
        const result = await this.registry.execute(plan.toolName, plan.args);
        const durationMs = Date.now() - startMs;
        // postToolUse 钩子：工具成功后运行（如自动格式化），忽略其结果。
        if (result.ok && this.options.hooks) {
          await this.options.hooks.postToolUse(plan.toolName, plan.args);
        }
        // 审计日志：记录成功/失败的工具调用，含耗时与输出摘要。
        this.auditLogger?.log({
          timestamp: new Date().toISOString(),
          tool: plan.toolName,
          args: plan.args,
          outcome: result.ok ? "success" : "error",
          output: truncateForAudit(result.output),
          outputLength: result.output.length,
          durationMs,
          callId: plan.id,
        });
        return { index, ok: result.ok, output: result.output, toolName: plan.toolName, id: plan.id, args: plan.args };
      }),
    );

    // 阶段 3：按原始顺序产出 tool_result 事件并收集 responseParts。
    // 顺序回传保证 functionResponse 与 functionCall.id 精确配对，模型能正确关联结果。
    execResults.sort((a, b) => a.index - b.index);
    const responseParts: Part[] = [];
    for (const r of execResults) {
      const displayTruncated = r.output.length > MAX_TOOL_OUTPUT_TO_DISPLAY;
      const displayOutput = displayTruncated
        ? `${r.output.slice(0, MAX_TOOL_OUTPUT_TO_DISPLAY)}\n…(已截断，共 ${r.output.length} 字符)`
        : r.output;
      yield {
        type: "tool_result",
        name: r.toolName,
        ok: r.ok,
        output: displayOutput,
        truncated: displayTruncated,
      };

      // 回传给模型的输出也做截断，防止 context 爆炸。
      const returnedOutput =
        r.output.length > MAX_TOOL_OUTPUT_TO_MODEL
          ? `${r.output.slice(0, MAX_TOOL_OUTPUT_TO_MODEL)}\n…(已截断，共 ${r.output.length} 字符)`
          : r.output;
      // 组织 functionResponse（LLM 层再转成 OpenAI tool 消息）：
      // - response 用 "output" 键表示成功、"error" 键表示错误，模型据此区分成败；
      // - 模型给出 functionCall.id（并行调用场景）时，回传同一 id 以精确配对。
      responseParts.push({
        functionResponse: {
          ...(r.id ? { id: r.id } : {}),
          name: r.toolName,
          response: r.ok ? { output: returnedOutput } : { error: returnedOutput },
        },
      });
    }
    return responseParts;
  }

  /** 构造并发起一次执行前确认，返回是否允许。无回调或 autoApprove 时直接放行。 */
  private async requestApproval(
    name: string,
    args: Record<string, unknown>,
  ): Promise<boolean> {
    if (this.autoApprove || !this.confirm) return true;
    const req = buildApprovalRequest(name, args);
    req.args = args; // 透传原始参数，供 IDE 集成算出改动后内容做编辑器内联 diff
    return this.confirm(req);
  }

  /**
   * 是否需要压缩：已知模型窗口且服务器报告了真实 token 用量时，按窗口比例判断（准确）；
   * 否则退回字符预算估算（兜底）。chars 为当前待判断的字符数（历史或本轮 contents）。
   */
  private needsCompactFor(chars: number): boolean {
    if (this.contextWindow_ > 0 && this.lastPromptTokens_ > 0) {
      return this.lastPromptTokens_ > this.contextWindow_ * COMPACT_THRESHOLD;
    }
    return chars > this.contextBudget_;
  }

  /** 历史是否需要压缩（用增量缓存的 historyChars 判断）。 */
  private needsCompact(): boolean {
    return this.needsCompactFor(this.historyChars);
  }

  /** 历史超过预算时自动压缩；signal 可让压缩过程中的模型调用被中断。 */
  private async compactIfNeeded(
    signal?: AbortSignal,
  ): Promise<{ compacted: boolean; before: number; after: number }> {
    const before = this.history.length;
    if (!this.needsCompact()) return { compacted: false, before, after: before };
    await this.compactCore(signal);
    return { compacted: true, before, after: this.history.length };
  }

  /**
   * 在 run() 循环内压缩当前 contents：工具结果追加后检查是否超预算，
   * 超了就就地压缩 contents 并返回新字符数。
   * 之前只在 run() 起点检查压缩，单次长任务（多轮工具调用）中途历史无限增长会超窗失败。
   */
  private async compactContentsIfNeeded(
    contents: Content[],
    currentChars: number,
    signal?: AbortSignal,
  ): Promise<{ compacted: boolean; before: number; after: number; chars: number }> {
    if (!this.needsCompactFor(currentChars)) {
      return { compacted: false, before: contents.length, after: contents.length, chars: currentChars };
    }
    const r = await this.compactArray(contents, signal);
    return { compacted: r.compacted, before: r.before, after: r.after, chars: r.chars };
  }

  /** 手动触发压缩（如 REPL 的 /compact）。可附加"重点保留什么"的指示。返回压缩前后的历史条数。 */
  async compact(instruction?: string): Promise<{ before: number; after: number }> {
    const before = this.history.length;
    await this.compactCore(undefined, instruction);
    return { before, after: this.history.length };
  }

  /** 压缩核心：把较早的部分摘要化，保留最近若干条原文。 */
  private async compactCore(signal?: AbortSignal, instruction?: string): Promise<void> {
    const r = await this.compactArray(this.history, signal, instruction);
    if (r.compacted) {
      // compactArray 就地修改了 this.history 的内容（length=0 + push），引用不变。
      // 这里只需同步字符缓存；token 计数已在 compactArray 内清零。
      this.historyChars = r.chars;
    }
  }

  /**
   * 就地压缩给定内容数组：把较早部分摘要化，保留最近若干条原文。
   * 修改 arr 的内容（length=0 + push 新内容），保持引用不变；返回新字符数与前后条数。
   * 没有可压缩前缀时也清零 lastPromptTokens_，避免超标的旧用量每轮空触发压缩。
   */
  private async compactArray(
    arr: Content[],
    signal?: AbortSignal,
    instruction?: string,
  ): Promise<{ chars: number; before: number; after: number; compacted: boolean }> {
    const before = arr.length;
    // 找到保留后缀的起点：倒数 KEEP_RECENT 条起，向后对齐到一个"真实用户消息"的回合边界，
    // 避免保留的后缀以"孤立的工具结果"开头（其对应的 functionCall 已被摘要掉）。
    const fallback = Math.max(0, arr.length - this.keepRecent_);
    let cut = fallback;
    while (cut < arr.length) {
      const c = arr[cut];
      if (c && c.role === "user" && (c.parts ?? []).some((p) => typeof p.text === "string")) {
        break;
      }
      cut++;
    }
    // 末尾 KEEP_RECENT 条全是工具结果（无真实用户消息）时，回退到原始切分点，
    // 避免把最近上下文整体吞进摘要导致近期工具结果丢失。
    if (cut >= arr.length) cut = fallback;
    const older = arr.slice(0, cut);
    const recent = arr.slice(cut);
    if (older.length === 0) {
      // 没有可压缩的前缀（全在保留窗口内）：也要清零 token 计数，
      // 否则超标的旧用量会让每一轮都空触发一次"压缩"。
      this.lastPromptTokens_ = 0;
      return { chars: Agent.arrayChars(arr), before, after: arr.length, compacted: false };
    }

    const summary = await this.summarize(older, signal, instruction);
    // 摘要以 user+model 成对注入，保证与后续 recent（以 user 开头）交替合法。
    const compressed: Content[] = [
      { role: "user", parts: [{ text: "（以下是此前较早对话的压缩摘要，供你参考上下文）" }] },
      { role: "model", parts: [{ text: summary }] },
      ...recent,
    ];
    arr.length = 0;
    arr.push(...compressed);
    // 压缩后旧的 token 用量已失真（对应压缩前的历史），清零等下一次调用刷新，避免立即重复触发。
    this.lastPromptTokens_ = 0;
    return { chars: Agent.arrayChars(compressed), before, after: compressed.length, compacted: true };
  }

  /** 计算内容数组的总字符数（压缩后整体替换场景用，无法增量）。 */
  private static arrayChars(arr: Content[]): number {
    let n = 0;
    for (const c of arr) n += Agent.contentChars(c);
    return n;
  }

  /**
   * 把较早对话压缩为结构化摘要（对标 Claude Code 的 auto-compact 摘要模板），
   * 让压缩后的对话能"无缝衔接"：保留诉求、决定、文件、错误、待办与下一步。
   * 旧历史过长时分段滚动摘要（前段摘要作为下一段的上下文），避免摘要调用自身超窗。
   * 失败则退化为静态占位，不打断主流程。
   */
  private async summarize(older: Content[], signal?: AbortSignal, extra?: string): Promise<string> {
    const instruction = [
      "你是对话压缩器。把下面的对话历史压缩成一份结构化摘要，供后续无缝继续工作。",
      "用简洁中文按以下小节输出（某小节没有内容就写“无”）：",
      "1. 用户的核心诉求与任务背景",
      "2. 关键技术要点与已做的决定",
      "3. 动过的文件与关键改动",
      "4. 踩过的错误与修复方式",
      "5. 尚未解决的问题与待办",
      "6. 当前正在做的事与下一步",
      "保留具体的文件路径、命令、函数名、报错信息等细节；只输出摘要正文，不要寒暄。",
      ...(extra && extra.trim() ? [`用户特别要求在摘要中重点保留：${extra.trim()}`] : []),
    ].join("\n");
    try {
      const chunks = Agent.chunkByChars(older, SUMMARIZE_CHUNK_CHARS);
      let carry = "";
      for (const chunk of chunks) {
        const contents: Content[] = carry
          ? [
              { role: "user", parts: [{ text: `（此前分段已生成的部分摘要，请与后续内容合并）\n${carry}` }] },
              { role: "model", parts: [{ text: "收到，我会把它与后续对话合并成一份完整摘要。" }] },
              ...chunk,
            ]
          : chunk;
        const resp = await this.llm.generate(contents, [], instruction, signal);
        const text =
          resp.candidates?.[0]?.content?.parts
            ?.map((p) => (typeof p.text === "string" ? p.text : ""))
            .join("") ?? "";
        carry = text.trim() || carry;
      }
      return carry || "（此前对话摘要不可用）";
    } catch {
      return "（更早的对话历史因过长已省略，未能生成摘要。）";
    }
  }

  /** 按字符预算把 Content 序列切成若干段（每段至少 1 条，不拆单条）。 */
  private static chunkByChars(contents: Content[], limit: number): Content[][] {
    const out: Content[][] = [];
    let cur: Content[] = [];
    let n = 0;
    for (const c of contents) {
      const s = Agent.contentChars(c);
      if (cur.length > 0 && n + s > limit) {
        out.push(cur);
        cur = [];
        n = 0;
      }
      cur.push(c);
      n += s;
    }
    if (cur.length > 0) out.push(cur);
    return out;
  }
}

/** 根据工具名与参数生成对用户友好的确认预览。 */
function buildApprovalRequest(name: string, args: Record<string, unknown>): ApprovalRequest {
  if (name === "editFile") {
    const path = typeof args.path === "string" ? args.path : "(未知路径)";
    const oldStr = typeof args.oldString === "string" ? args.oldString : "";
    const newStr = typeof args.newString === "string" ? args.newString : "";
    return { tool: name, title: `编辑文件 ${path}`, detail: previewDiff(oldStr, newStr) };
  }
  if (name === "writeFile") {
    const path = typeof args.path === "string" ? args.path : "(未知路径)";
    const content = typeof args.content === "string" ? args.content : "";
    return {
      tool: name,
      title: `写入文件 ${path}（${content.length} 字节）`,
      detail: previewContent(content),
    };
  }
  if (name === "multiEdit") {
    const path = typeof args.path === "string" ? args.path : "(未知路径)";
    const edits = Array.isArray(args.edits) ? args.edits : [];
    const detail = edits
      .slice(0, 6)
      .map((e, i) => {
        const o = e as Record<string, unknown>;
        const oldS = typeof o.oldString === "string" ? o.oldString : "";
        const newS = typeof o.newString === "string" ? o.newString : "";
        return `#${i + 1}\n${previewDiff(oldS, newS)}`;
      })
      .join("\n");
    return { tool: name, title: `多处编辑 ${path}（${edits.length} 处）`, detail };
  }
  if (name === "applyPatch") {
    const changes = Array.isArray(args.changes) ? args.changes : [];
    const detail = changes
      .map((c) => {
        const o = c as Record<string, unknown>;
        const op = typeof o.op === "string" ? o.op : "?";
        const p = typeof o.path === "string" ? o.path : "?";
        return `${op}  ${p}`;
      })
      .join("\n");
    return { tool: name, title: `批量改动（${changes.length} 项）`, detail };
  }
  if (name === "executeCommand") {
    const command = typeof args.command === "string" ? args.command : "";
    return { tool: name, title: "执行命令", detail: `$ ${command}`, subject: command };
  }
  if (name === "bgStart") {
    const command = typeof args.command === "string" ? args.command : "";
    return { tool: name, title: "后台启动进程", detail: `$ ${command} &`, subject: command };
  }
  if (name === "gitBranch") {
    const bn = typeof args.name === "string" ? args.name : "?";
    const create = args.create !== false;
    return { tool: name, title: `${create ? "新建并切换" : "切换"}分支 ${bn}`, detail: `git checkout ${create ? "-b " : ""}${bn}`, subject: bn };
  }
  if (name === "createPR") {
    const t = typeof args.title === "string" ? args.title : "";
    const b = typeof args.body === "string" ? args.body : "";
    return { tool: name, title: "推送并创建 PR（对外发布）", detail: `标题：${t}\n\n${b.slice(0, 1200)}`, subject: t };
  }
  if (name === "gitCommit") {
    const message = typeof args.message === "string" ? args.message : "";
    const addAll = args.addAll !== false;
    const detail = `${addAll ? "git add -A（暂存全部改动）\n" : ""}提交信息：\n${message}`;
    return { tool: name, title: "提交改动 (git commit)", detail };
  }
  if (name === "computerClick") {
    const x = args.x, y = args.y;
    const btn = args.button === "right" ? "右键" : args.double ? "双击" : "点击";
    return { tool: name, title: `模拟鼠标${btn}屏幕 (${x}, ${y})`, detail: `将在屏幕坐标 (${x}, ${y}) 执行${btn}`, subject: name };
  }
  if (name === "computerType") {
    const text = typeof args.text === "string" ? args.text : "";
    return { tool: name, title: "模拟键盘输入文字", detail: text.slice(0, 200), subject: name };
  }
  if (name === "computerKey") {
    const key = typeof args.key === "string" ? args.key : "";
    return { tool: name, title: `模拟按键 ${key}`, detail: `按下按键：${key}`, subject: name };
  }
  if (name === "githubCreateRepo") {
    const repo = typeof args.name === "string" ? args.name : "";
    const priv = args.private !== false;
    return { tool: name, title: `在 GitHub 新建仓库 ${repo}`, detail: `名称：${repo}\n可见性：${priv ? "私有" : "公开"}\n（会在你的 GitHub 账号下创建一个新仓库）`, subject: name };
  }
  if (name === "githubPushProject") {
    const repo = typeof args.name === "string" ? args.name : "(当前项目)";
    return { tool: name, title: `上传项目到 GitHub：${repo}`, detail: `把当前项目的代码提交并推送到 GitHub 仓库 ${repo}（不存在会自动创建）。`, subject: name };
  }
  return { tool: name, title: `执行 ${name}`, detail: JSON.stringify(args) };
}

/** editFile 的 +/- 预览（对超长内容按行截断）。 */
function previewDiff(oldStr: string, newStr: string): string {
  const oldLines = oldStr.split("\n");
  const newLines = newStr.split("\n");
  const minus = oldLines.slice(0, PREVIEW_MAX_LINES).map((l) => `- ${l}`);
  if (oldLines.length > PREVIEW_MAX_LINES) minus.push(`- …（省略 ${oldLines.length - PREVIEW_MAX_LINES} 行）`);
  const plus = newLines.slice(0, PREVIEW_MAX_LINES).map((l) => `+ ${l}`);
  if (newLines.length > PREVIEW_MAX_LINES) plus.push(`+ …（省略 ${newLines.length - PREVIEW_MAX_LINES} 行）`);
  return [...minus, ...plus].join("\n");
}

/** writeFile 的内容预览（只展示前若干行）。 */
function previewContent(content: string): string {
  const lines = content.split("\n");
  const head = lines.slice(0, PREVIEW_MAX_LINES).map((l) => `+ ${l}`);
  if (lines.length > PREVIEW_MAX_LINES) head.push(`+ …（共 ${lines.length} 行）`);
  return head.join("\n");
}

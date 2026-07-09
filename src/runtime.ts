// 运行时装配：构造带子 Agent 调度器的工具上下文，供服务模式等按需新建 Agent 复用。

import { Agent, type PermissionDecision } from "./agent.js";
import { ToolRegistry } from "./tools/registry.js";
import { readOnlyTools } from "./tools/builtin.js";
import { ChangeTracker } from "./changes.js";
import { PlanStore } from "./plan.js";
import { findAgentDef, resolveTools, type AgentDef } from "./agents.js";
import type { LLM } from "./llm.js";
import type { ToolContext } from "./tools/types.js";
import type { AuditLogger } from "./audit.js";

/** delegate 调度器的可选配置：复用主 Agent 的窗口与审计配置。 */
export interface DelegateOptions {
  contextWindow?: number;
  contextBudget?: number;
  /** 获取父 Agent 上下文（goal + 最近对话摘要），注入到子 Agent 任务前让它知道父任务背景。 */
  getParentContext?: () => { goal?: string; recentSummary?: string };
  /**
   * 审计日志器：注入到子 Agent，让子 Agent 调用工具也留痕。
   * 之前完全不传，子 Agent 执行 writeFile/executeCommand 等敏感操作无审计记录，是合规漏洞。
   */
  auditLogger?: AuditLogger;
}

/** 构造 delegate 调度器：按名字选子 Agent 类型（无名字则用只读调研子 Agent）。 */
export function makeDelegate(
  llm: LLM,
  cwd: string,
  agentDefs: AgentDef[],
  projectConfig?: string,
  memory?: string,
  checkPermission?: (tool: string, args: Record<string, unknown>) => PermissionDecision,
  opts?: DelegateOptions,
): (task: string, agentName?: string) => Promise<string> {
  return async (task, agentName) => {
    const def = agentName ? findAgentDef(agentDefs, agentName) : undefined;
    const tools = def ? resolveTools(def.tools) : readOnlyTools;

    // 获取父上下文：goal + 最近若干轮对话摘要。
    // 之前完全不传，子 Agent 看不到父任务任何背景，task 必须写得完全自洽才行，实际很难做到。
    const parentCtx = opts?.getParentContext?.();
    let fullTask = task;
    let goal: string | undefined;
    if (parentCtx) {
      const prefix: string[] = [];
      if (parentCtx.recentSummary) {
        prefix.push(`【父任务最近上下文】\n${parentCtx.recentSummary}`);
      }
      if (parentCtx.goal) {
        goal = parentCtx.goal;
        prefix.push(`【长期目标】${parentCtx.goal}`);
      }
      if (prefix.length > 0) {
        fullTask = `${prefix.join("\n\n")}\n\n---\n\n【子任务】\n${task}`;
      }
    }

    const sub = new Agent(llm, new ToolRegistry({ cwd }, tools), {
      cwd,
      autoApprove: true,
      maxLoops: 20,
      projectConfig,
      memory,
      goal, // 传递长期目标，让子 Agent 的系统提示词与压缩摘要都带着目标走
      userSystemPrompt: def?.prompt,
      checkPermission, // 可写子 Agent 仍受 deny 规则保护
      // 子 Agent 独立上下文：用主模型真实窗口做 token 级压缩（不传则退回 24k 字符兜底，长任务会过早截断）。
      contextWindow: opts?.contextWindow,
      contextBudget: opts?.contextBudget,
      // 合规：子 Agent 调用工具也需留痕，复用主 Agent 的审计日志器（写入同一份 audit.log）。
      auditLogger: opts?.auditLogger,
    });
    let out = "";
    for await (const ev of sub.run(fullTask)) {
      if (ev.type === "text") out = ev.text;
    }
    return out || "（子 Agent 未返回结果）";
  };
}

/** 计划模式的系统提示：只调研、不动手，最后只输出执行计划。 */
export const PLAN_INSTRUCTION =
  "你现在处于「计划模式」：只调研、不动手。请用只读工具（readFile / grep / glob / listFiles / gitInfo / webSearch / webFetch）了解现状，" +
  "然后输出一份清晰的执行计划：分步骤说明每一步要做什么、涉及哪些文件、如何验证。不要执行任何改动，也不要调用会改文件或执行命令的工具（你也没有这些工具）。最后只输出计划本身。";

/** 构造一个「计划模式」Agent：只有只读工具，产出执行计划。 */
export function makePlanner(
  llm: LLM,
  cwd: string,
  projectConfig?: string,
  memory?: string,
): Agent {
  return new Agent(llm, new ToolRegistry({ cwd }, readOnlyTools), {
    cwd,
    autoApprove: true,
    maxLoops: 15,
    projectConfig,
    memory,
    userSystemPrompt: PLAN_INSTRUCTION,
  });
}

/** 构造一份工具上下文（含撤销追踪、计划、子 Agent 调度器）。 */
export function buildToolContext(
  llm: LLM,
  cwd: string,
  projectConfig?: string,
  agentDefs: AgentDef[] = [],
  delegateOpts?: DelegateOptions,
): ToolContext {
  const ctx: ToolContext = { cwd, tracker: new ChangeTracker(), plan: new PlanStore() };
  ctx.delegate = makeDelegate(llm, cwd, agentDefs, projectConfig, undefined, undefined, delegateOpts);
  return ctx;
}

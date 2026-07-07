// 运行时装配：构造带子 Agent 调度器的工具上下文，供服务模式等按需新建 Agent 复用。

import { Agent, type PermissionDecision } from "./agent.js";
import { ToolRegistry } from "./tools/registry.js";
import { readOnlyTools } from "./tools/builtin.js";
import { ChangeTracker } from "./changes.js";
import { PlanStore } from "./plan.js";
import { findAgentDef, resolveTools, type AgentDef } from "./agents.js";
import type { LLM } from "./llm.js";
import type { ToolContext } from "./tools/types.js";

/** 构造 delegate 调度器：按名字选子 Agent 类型（无名字则用只读调研子 Agent）。 */
export function makeDelegate(
  llm: LLM,
  cwd: string,
  agentDefs: AgentDef[],
  projectConfig?: string,
  memory?: string,
  checkPermission?: (tool: string, args: Record<string, unknown>) => PermissionDecision,
  opts?: { contextWindow?: number; contextBudget?: number },
): (task: string, agentName?: string) => Promise<string> {
  return async (task, agentName) => {
    const def = agentName ? findAgentDef(agentDefs, agentName) : undefined;
    const tools = def ? resolveTools(def.tools) : readOnlyTools;
    const sub = new Agent(llm, new ToolRegistry({ cwd }, tools), {
      cwd,
      autoApprove: true,
      maxLoops: 20,
      projectConfig,
      memory,
      userSystemPrompt: def?.prompt,
      checkPermission, // 可写子 Agent 仍受 deny 规则保护
      // 子 Agent 独立上下文：用主模型真实窗口做 token 级压缩（不传则退回 24k 字符兜底，长任务会过早截断）。
      contextWindow: opts?.contextWindow,
      contextBudget: opts?.contextBudget,
    });
    let out = "";
    for await (const ev of sub.run(task)) {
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
  delegateOpts?: { contextWindow?: number; contextBudget?: number },
): ToolContext {
  const ctx: ToolContext = { cwd, tracker: new ChangeTracker(), plan: new PlanStore() };
  ctx.delegate = makeDelegate(llm, cwd, agentDefs, projectConfig, undefined, undefined, delegateOpts);
  return ctx;
}

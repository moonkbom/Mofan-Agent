#!/usr/bin/env node
// CLI 入口：使用 commander 解析命令行参数，分发到单次问答或交互式 REPL。

import * as readline from "node:readline";
import * as path from "node:path";
import * as os from "node:os";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import { loadConfig } from "./config.js";
import { LLM } from "./llm.js";
import { RoutedLLM } from "./models/router.js";
import { createAutoMemory } from "./autoMemory.js";
import { Agent } from "./agent.js";
import { ToolRegistry } from "./tools/registry.js";
import type { ToolContext } from "./tools/types.js";
import { startRepl } from "./repl.js";
import { renderEvent } from "./render.js";
import { promptApproval } from "./approval.js";
import { loadSkillsFrom, findSkill, buildSkillInput } from "./skills.js";
import { loadMergedMemory } from "./memory.js";
import { ChangeTracker } from "./changes.js";
import { PlanStore } from "./plan.js";
import { loadProjectConfig } from "./project-config.js";
import { expandMentions } from "./mentions.js";
import { buildToolContext, makePlanner, makeDelegate, type DelegateOptions } from "./runtime.js";
import { loadAgentDefsFrom } from "./agents.js";
import { startServer } from "./server.js";
import { connectMcp } from "./mcp.js";
import { ShellSession } from "./shell.js";
import { BackgroundManager } from "./background.js";
import { loadPermissions } from "./permissions.js";
import { loadHooks } from "./hooks.js";
import { isSandboxAvailable, buildWorkspaceProfile } from "./sandbox.js";
import { createWorktree } from "./worktree.js";
import { color, logger } from "./logger.js";
import { AuditLogger } from "./audit.js";

const program = new Command();

program
  .name("agent")
  .description("一个类似 Claude Code 的微型命令行 AI Agent（带工具调用）")
  .version("0.1.0")
  .argument("[prompt]", "可选的提示词：提供则单次问答，省略则进入交互式会话")
  .option("-m, --model <model>", "覆盖 .env 中的 LLM_MODEL")
  .option("--max-loops <n>", "单次任务最大思考循环数", (v) => Number.parseInt(v, 10))
  .option("--auto", "跳过所有执行前确认，自动放行工具调用")
  .option("--accept-edits", "自动放行改文件类工具，命令类仍需确认")
  .option("--optimize", "先把口语需求优化成清晰提示词再执行")
  .option("--skill <name>", "使用指定技能（见 skills/ 目录，或用交互模式的 /skills 查看）")
  .option("--sandbox", "在沙箱中执行命令（仅 macOS；写入限制在项目目录与临时目录）")
  .option("--plan", "计划模式：只调研并给出方案，不执行任何改动")
  .option("--json", "单次任务以 JSON 输出结果（headless，自动放行工具）")
  .option("--worktree", "在独立的 git 工作树（新分支）里运行，不碰当前分支")
  .action(
    async (
      prompt: string | undefined,
      opts: {
        model?: string;
        maxLoops?: number;
        auto?: boolean;
        acceptEdits?: boolean;
        optimize?: boolean;
        skill?: string;
        sandbox?: boolean;
        plan?: boolean;
        json?: boolean;
        worktree?: boolean;
      },
    ) => {
      const config = loadConfig();
      if (opts.model) {
        config.model = opts.model;
      }

      // --worktree：在独立 git 工作树里运行，改动不碰当前分支/工作区。
      let worktree: { path: string; branch: string } | undefined;
      if (opts.worktree) {
        try {
          worktree = await createWorktree(process.cwd());
          process.chdir(worktree.path); // 后续一切以工作树为工作目录
          logger.info(`已创建隔离工作树：${color.gray(worktree.path)}（分支 ${worktree.branch}）`);
          logger.info(
            `改动都在这里，不影响你当前分支。完成后：合并 → 在原仓库 ${color.cyan(`git merge ${worktree.branch}`)}；丢弃 → ${color.cyan(`git worktree remove ${worktree.path} && git branch -D ${worktree.branch}`)}`,
          );
        } catch {
          logger.error("创建 git 工作树失败：当前目录需是一个 git 仓库。");
          process.exit(1);
        }
      }

      const cwd = process.cwd();
      logger.info(
        `模型：${color.cyan(config.model)} · 接口：${color.gray(config.baseUrl)} · 工作目录：${color.gray(cwd)}`,
      );

      const llm = createLLM(config);
      const tracker = new ChangeTracker();
      const plan = new PlanStore();
      // 沙箱：--sandbox 且系统支持时，用 workspace-write 档限制写入范围。
      let sandboxProfile: string | undefined;
      if (opts.sandbox) {
        if (isSandboxAvailable()) {
          sandboxProfile = buildWorkspaceProfile(cwd);
          logger.info("已启用沙箱：命令写入仅限项目目录与临时目录。");
        } else {
          logger.warn("当前系统不支持沙箱（仅 macOS），已忽略 --sandbox。");
        }
      }

      // 持久化 shell（cd/env 跨命令保留）与后台进程管理器，随进程退出清理。
      const shell = new ShellSession(cwd, sandboxProfile);
      const background = new BackgroundManager(sandboxProfile);
      process.on("exit", () => {
        shell.kill();
        background.stopAll();
      });

      const ctx: ToolContext = {
        cwd,
        tracker,
        plan,
        shell,
        background,
        confineWrites: sandboxProfile !== undefined,
      };
      const registry = new ToolRegistry(ctx);
      // 项目独立记忆路径：autoMemory 写入此处，启动时也要读回（之前只读全局，写入与读取分叉）。
      const projectMemoryFile = path.join(cwd, ".agent", "memory.md");
      // 合并全局用户偏好（如"永远用中文回复"）+ 项目独立记忆，两者都注入系统提示词。
      // 写入路径仍由 autoMemory.getFile 控制（项目本地），合并仅作用于读取侧。
      const memory = await loadMergedMemory(projectMemoryFile);
      const project = await loadProjectConfig(cwd);
      if (project) {
        logger.info(`已加载项目配置：${color.gray(project.path)}`);
      }
      const permissions = await loadPermissions(cwd);
      const hooks = await loadHooks(cwd);
      if (!hooks.isEmpty) {
        logger.info("已加载钩子配置（.agent/hooks.json）。");
      }

      // 加载子 Agent 定义：内置 agents/ + 当前目录 agents/（项目级可覆盖）。
      const builtinAgentsDir = fileURLToPath(new URL("../agents", import.meta.url));
      const agentDirs = process.env.AGENT_AGENTS_DIR
        ? [process.env.AGENT_AGENTS_DIR]
        : [...new Set([builtinAgentsDir, path.join(cwd, "agents")])];
      const agentDefs = await loadAgentDefsFrom(agentDirs);

      // 接入 MCP 外部工具（可选，读 .agent/mcp.json；无配置则零开销）。
      const mcpClients = await connectMcp(cwd, registry);
      if (mcpClients.length > 0) {
        process.on("exit", () => mcpClients.forEach((c) => c.stop()));
      }

      // 审计日志：之前 AuditLogger 代码完整但从未实例化，所有审计调用为空操作。
      // 这里在 Agent 创建时显式注入；filePath 存到 cwd 外（~/.agent/audit.log）防篡改，
      // 符合 project_memory 中"Audit logs must be stored outside the project directory"的硬约束。
      const auditLogger = new AuditLogger({
        cwd,
        filePath: path.join(os.homedir(), ".agent", "audit.log"),
        enabled: true,
      });
      // 自动记忆归并整理：之前 createAutoMemory 只传 llm，getStrongLLM 与 getFile 均缺失，
      // 导致归并整理永不触发、项目独立记忆未启用。这里补齐：
      // - getFile 返回当前项目专属记忆路径（每个项目独立 memory，避免跨项目串扰）
      // - getStrongLLM 找多模型配置中 roles 含 "reasoning" 的模型，构造独立 LLM 实例做归并
      const getStrongLLM = makeStrongLLMGetter(config);
      const agent = new Agent(llm, registry, {
        cwd,
        userSystemPrompt: config.systemPrompt,
        subAgents: agentDefs.map((d) => ({ name: d.name, description: d.description })),
        maxLoops: opts.maxLoops,
        autoApprove: opts.auto,
        acceptEdits: opts.acceptEdits,
        memory,
        projectConfig: project?.content,
        checkPermission: (tool, args) => permissions.check(tool, args),
        hooks,
        auditLogger,
        autoMemory: createAutoMemory(llm, true, () => projectMemoryFile, getStrongLLM),
      });

      // 子 Agent 调度器：按名字选类型（无名字则只读调研子 Agent），deny 规则仍生效。
      // 放在 agent 创建之后，以便通过 getParentContext 注入父 Agent 的 goal + 最近对话摘要，
      // 让子 Agent 知道父任务背景（之前完全不传，子 Agent 两眼一抹黑，task 必须完全自洽）。
      // 同时注入 auditLogger（合规：子 Agent 调用工具也要留痕）与 contextWindow/contextBudget
      // （长任务不会过早截断），从主 Agent 复用相同的窗口配置。
      ctx.delegate = makeDelegate(
        llm,
        cwd,
        agentDefs,
        project?.content,
        memory,
        (tool, args) => permissions.check(tool, args),
        {
          getParentContext: () => agent.getDelegateContext(),
          auditLogger,
          contextWindow: agent.contextWindow,
          contextBudget: agent.contextBudget,
        },
      );

      // 加载技能：内置 skills/（随程序发布）+ 当前目录 skills/（项目级，可覆盖内置）。
      const builtinSkillsDir = fileURLToPath(new URL("../skills", import.meta.url));
      const skillDirs = process.env.AGENT_SKILLS_DIR
        ? [process.env.AGENT_SKILLS_DIR]
        : [...new Set([builtinSkillsDir, path.join(cwd, "skills")])];
      const skills = await loadSkillsFrom(skillDirs);

      // 单次问答模式：消费事件流后退出。
      if (typeof prompt === "string" && prompt.length > 0) {
        // 先展开 @文件 提及，把引用的文件内容带进任务。
        const expanded = await expandMentions(cwd, prompt);
        if (expanded.notes.length > 0) {
          logger.info(expanded.notes.join("；"));
        }
        let task = expanded.text;

        // 计划模式：只调研给方案，不执行任何改动。
        if (opts.plan) {
          logger.info("计划模式：只调研并给出方案，不会改动任何东西。");
          const planner = makePlanner(llm, cwd, project?.content, memory);
          for await (const event of planner.run(task)) {
            renderEvent(event);
          }
          process.exit(0);
        }

        if (opts.optimize) {
          logger.info("正在优化提示词…");
          task = await agent.optimize(task);
          logger.info(`✨ 优化后的提示词：\n${task}`);
        }
        if (opts.skill) {
          const skill = findSkill(skills, opts.skill);
          if (!skill) {
            logger.error(
              `未找到技能：${opts.skill}。可用：${skills.map((s) => s.name).join(", ") || "（无）"}`,
            );
            process.exit(1);
          }
          logger.info(`使用技能：${skill.name}`);
          task = buildSkillInput(skill, task);
        }

        // JSON 输出模式：headless（不设确认回调=默认放行），收集事件后打印结构化结果。
        if (opts.json) {
          const steps: Array<Record<string, unknown>> = [];
          let text = "";
          let failedJson = false;
          for await (const event of agent.run(task)) {
            if (event.type === "tool_call") steps.push({ type: "tool_call", name: event.name, args: event.args });
            else if (event.type === "tool_result") steps.push({ type: "tool_result", name: event.name, ok: event.ok });
            else if (event.type === "text") text = event.text;
            else if (event.type === "notice" && text.length === 0) text = event.text;
            else if (event.type === "finish" && event.reason === "error") {
              failedJson = true;
              text = event.error ?? "运行出错";
            }
          }
          process.stdout.write(
            `${JSON.stringify({ ok: !failedJson, text, steps, ...(worktree ? { worktree } : {}) }, null, 2)}\n`,
          );
          process.exit(failedJson ? 1 : 0);
        }

        // 交互式终端且未 --auto 时提供执行前确认；管道/非 TTY 场景默认放行以免卡住。
        let rl: readline.Interface | undefined;
        if (!opts.auto && process.stdin.isTTY) {
          rl = readline.createInterface({ input: process.stdin, output: process.stderr });
          agent.setConfirm((req) => promptApproval(rl!, req));
        }

        let failed = false;
        try {
          for await (const event of agent.run(task)) {
            if (event.type === "finish" && event.reason === "error") {
              failed = true;
            }
            renderEvent(event);
          }
        } finally {
          rl?.close();
        }
        if (worktree) {
          logger.info(
            `改动在隔离工作树完成：${worktree.path}（分支 ${worktree.branch}）。合并或丢弃见上方提示。`,
          );
        }
        // 等待 fire-and-forget 的自动记忆抽取完成（triggerAutoMemory 不 await）。
        // 否则 process.exit 会立即终止异步任务，记忆无法写入文件。
        // 这个等待只在 CLI 单次模式生效；REPL/桌面应用进程长期运行，无需等待。
        await new Promise((r) => setTimeout(r, 8000));
        process.exit(failed ? 1 : 0);
      }

      // 无提示词则进入交互式 REPL。
      await startRepl(agent, skills, tracker, plan, permissions, () =>
        makePlanner(llm, cwd, project?.content, memory),
      );
    },
  );

// serve 子命令：以 HTTP 服务运行，供远程/程序化调用。
program
  .command("serve")
  .description("以 HTTP 服务运行，供远程/程序化调用（POST /run）")
  .option("--host <host>", "监听地址，默认仅本地", "127.0.0.1")
  .option("--port <port>", "监听端口，默认 8787", (v) => Number.parseInt(v, 10), 8787)
  .option("--token <token>", "访问令牌（也可用环境变量 AGENT_SERVE_TOKEN）")
  .option("-m, --model <model>", "覆盖 .env 中的 LLM_MODEL")
  .action(async (opts: { host: string; port: number; token?: string; model?: string }) => {
    const config = loadConfig();
    if (opts.model) config.model = opts.model;

    const cwd = process.cwd();
    const llm = createLLM(config);
    // serve 模式同样合并全局 + 项目独立记忆（与 CLI 模式保持一致）。
    const projectMemoryFile = path.join(cwd, ".agent", "memory.md");
    const memory = await loadMergedMemory(projectMemoryFile);
    const project = await loadProjectConfig(cwd);
    const token = opts.token || process.env.AGENT_SERVE_TOKEN || undefined;

    logger.info(
      `模型：${color.cyan(config.model)} · 接口：${color.gray(config.baseUrl)} · 工作目录：${color.gray(cwd)}`,
    );

    // 服务模式无法交互确认，故自动放行（危险命令黑名单仍生效）。
    const auditLogger = new AuditLogger({
      cwd,
      filePath: path.join(os.homedir(), ".agent", "audit.log"),
      enabled: true,
    });
    const getStrongLLM = makeStrongLLMGetter(config);
    // serve 模式同样为子 Agent 注入审计日志器（合规：所有工具调用都要留痕）。
    const delegateOpts: DelegateOptions = { auditLogger };
    startServer({
      host: opts.host,
      port: opts.port,
      token,
      makeAgent: () =>
        new Agent(llm, new ToolRegistry(buildToolContext(llm, cwd, project?.content, [], delegateOpts)), {
          cwd,
          autoApprove: true,
          memory,
          projectConfig: project?.content,
          maxLoops: 30,
          auditLogger,
          autoMemory: createAutoMemory(llm, true, () => projectMemoryFile, getStrongLLM),
        }),
    });
  });

/** 创建 LLM 实例：有多模型配置时启用智能路由，否则保持单模型行为。 */
function createLLM(config: ReturnType<typeof loadConfig>): LLM {
  if (config.modelsConfig) {
    const routed = new RoutedLLM(config.modelsConfig);
    const enabled = routed.enabledModels;
    logger.info(`多模型路由已启用：${enabled.length} 个模型可用（${enabled.join(", ")}）`);
    return new LLM(config, routed);
  }
  return new LLM(config);
}

/**
 * 构造 getStrongLLM 函数：自动记忆归并整理时需要一个"强模型"做摘要合成。
 * 优先选多模型配置中 roles 含 "reasoning" 的模型；找不到则退回 reasoning/coding 角色任意一个；
 * 单模型模式下直接返回当前 llm（让归并逻辑自身判断是否触发，避免完全无强模型时记忆无限增长）。
 * 返回 null 时 autoMemory 会跳过归并（保护记忆不被弱模型乱改）。
 *
 * 之前此函数缺失，导致 createAutoMemory 永不调用 consolidateIfNeeded，
 * 记忆文件无限增长超过阈值也不整理。
 */
function makeStrongLLMGetter(
  config: ReturnType<typeof loadConfig>,
): () => Promise<LLM | null> {
  // 单模型模式：没有 modelsConfig，直接用主 llm 做归并（虽然没有"强模型"标签，
  // 但单模型场景下用户唯一可用模型就是它，不做归并只会让记忆无限增长更糟）。
  if (!config.modelsConfig) {
    return async () => new LLM(config);
  }
  const models = config.modelsConfig.models.filter((m) => m.enabled);
  // 优先 reasoning 角色
  const reasoning = models.find((m) => m.roles.includes("reasoning"));
  // 次选任意启用模型（按 priority 排序，越小越优先）
  const fallback = reasoning ?? [...models].sort((a, b) => a.priority - b.priority)[0];
  if (!fallback) return async () => null;
  // 用选定模型的 config 构造一个独立 LLM 实例（不带路由，直连该模型）
  const strongConfig = {
    ...config,
    model: fallback.name,
    baseUrl: fallback.baseUrl,
    apiKey: fallback.apiKey ?? config.apiKey,
  };
  return async () => new LLM(strongConfig);
}

program.parseAsync(process.argv).catch((err: unknown) => {
  logger.error(
    `发生未捕获的错误：${err instanceof Error ? err.message : String(err)}`,
  );
  if (process.env.AGENT_DEBUG === "1" && err instanceof Error && err.stack) {
    logger.debug(err.stack);
  }
  process.exit(1);
});

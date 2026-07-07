// 交互式 REPL：基于 node:readline，消费 Agent 事件流渲染思考过程。
// 保持零额外依赖，符合"微型 Agent"的定位。

import * as readline from "node:readline";
import { Agent } from "./agent.js";
import { renderEvent } from "./render.js";
import { promptApproval } from "./approval.js";
import { buildSkillInput, findSkill, type Skill } from "./skills.js";
import { appendMemory, loadMemory, memoryPath } from "./memory.js";
import { loadProjectConfig, INIT_PROMPT } from "./project-config.js";
import {
  saveSession,
  loadSession,
  latestSession,
  listSessions,
  searchSessions,
  newSessionId,
} from "./session.js";
import { expandMentions } from "./mentions.js";
import { savePermissions, type Permissions } from "./permissions.js";
import type { ChangeTracker } from "./changes.js";
import type { PlanStore } from "./plan.js";
import { color, logger } from "./logger.js";

const PROMPT = color.bold(color.cyan("❯ "));

const HELP_TEXT = [
  "可用命令：",
  `  ${color.cyan("/help")}            显示帮助`,
  `  ${color.cyan("/opt <需求>")}      先把大白话优化成清晰提示词，再照着执行`,
  `  ${color.cyan("/plan-mode <任务>")} 先只调研给出方案，批准后再执行`,
  `  ${color.cyan("/skills")}          列出可用技能`,
  `  ${color.cyan("/skill <名> [补充]")} 按指定技能的工作流执行`,
  `  ${color.cyan("/init")}            分析项目并生成 AGENTS.md 配置`,
  `  ${color.cyan("/sessions")}        列出本项目历史会话`,
  `  ${color.cyan("/resume [id]")}     恢复会话（省略 id 则恢复最近一条）`,
  `  ${color.cyan("/fork")}            从当前对话分叉出一条新会话`,
  `  ${color.cyan("/save [标题]")}      保存当前会话（可命名）`,
  `  ${color.cyan("/search <词>")}     在历史会话里搜索`,
  `  ${color.cyan("/plan")}            查看当前任务计划`,
  `  ${color.cyan("/undo")}            撤销上一次文件改动`,
  `  ${color.cyan("/allow <规则>")}     加一条放行规则（如 executeCommand:npm test）`,
  `  ${color.cyan("/deny <规则>")}      加一条禁止规则（如 executeCommand:rm *）`,
  `  ${color.cyan("/permissions")}     查看当前权限规则`,
  `  ${color.cyan("/remember <内容>")}  记住一条你的偏好/习惯`,
  `  ${color.cyan("/memory")}          查看已记住的内容`,
  `  ${color.cyan("/compact")}         压缩较早的对话历史（省 token）`,
  `  ${color.cyan("/clear")}           清空对话历史，开启新会话`,
  `  ${color.cyan("/history")}         查看当前历史消息条数`,
  `  ${color.cyan("/tools")}           列出已注册工具`,
  `  ${color.cyan("/exit")}            退出程序（也可 Ctrl+C 或 Ctrl+D）`,
  "",
  `提示：消息里用 ${color.cyan("@路径")} 可直接带入文件内容，如 ${color.cyan("@src/agent.ts")}`,
].join("\n");

/** 处理斜杠命令，返回 true 表示已消费该输入，false 表示不是命令。 */
function handleSlashCommand(input: string, agent: Agent): boolean {
  const cmd = input.trim();
  if (!cmd.startsWith("/")) {
    return false;
  }

  switch (cmd) {
    case "/help":
      process.stdout.write(`${HELP_TEXT}\n`);
      return true;
    case "/clear":
      agent.clearHistory();
      logger.success("已清空对话历史。");
      return true;
    case "/history": {
      const pct = Math.round((agent.contextChars / agent.contextBudget) * 100);
      logger.info(
        `历史 ${agent.historyLength} 条 · 约 ${agent.contextChars} 字符（占压缩阈值 ${pct}%，超 100% 会自动压缩）。`,
      );
      return true;
    }
    case "/tools":
      logger.info(`已注册工具：${agent.toolNames.join(", ")}`);
      return true;
    case "/exit":
    case "/quit":
      logger.info("再见！");
      process.exit(0);
      break; // 不可达：process.exit 不返回；为 no-fallthrough 与读者留个边界
    default:
      logger.warn(`未知命令：${cmd}。输入 /help 查看可用命令。`);
      return true;
  }
}

/** 打印启动横幅与帮助提示。 */
function printBanner(): void {
  const banner = [
    "",
    color.bold(color.cyan(" Agent CLI")),
    color.gray(" 微型命令行 AI Agent · 自主调用工具完成任务 · 输入 /help 查看命令"),
    "",
  ].join("\n");
  process.stdout.write(`${banner}\n`);
}

/** 打印可用技能清单。 */
function printSkills(skills: Skill[]): void {
  if (skills.length === 0) {
    logger.info("暂无可用技能。可在 skills/ 目录下新增 .md 技能文件。");
    return;
  }
  const lines = ["可用技能（用 /skill <名> 调用）："];
  for (const s of skills) {
    lines.push(`  ${color.cyan(s.name)} — ${s.description || "（无描述）"}`);
  }
  process.stderr.write(`${lines.join("\n")}\n`);
}

/** 启动交互式会话。 */
export async function startRepl(
  agent: Agent,
  skills: Skill[],
  tracker: ChangeTracker,
  plan: PlanStore,
  permissions: Permissions,
  makePlanner: () => Agent,
): Promise<void> {
  printBanner();

  const cwd = process.cwd();

  // 本次会话 id（自动保存到它；/fork 会切到新 id）。
  let currentSessionId = newSessionId();

  // 检测本项目已有的会话，提示可恢复。
  const existing = await listSessions(cwd);
  if (existing.length > 0) {
    logger.info(
      `本项目有 ${existing.length} 条历史会话。${color.cyan("/resume")} 恢复最近一条，${color.cyan("/sessions")} 列出全部。`,
    );
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: PROMPT,
  });

  // 执行前确认复用同一个 readline，由 promptApproval 在需要时读取 y/N。
  agent.setConfirm((req) => promptApproval(rl, req));

  // 生成或确认进行中时忽略额外的整行输入，避免与思考过程/确认提示交错。
  let busy = false;
  // 当前运行的中断控制器；Ctrl+C 在运行中时中断本次任务，空闲时退出。
  let currentAbort: AbortController | null = null;

  rl.prompt();

  rl.on("line", async (line: string) => {
    if (busy) {
      return;
    }
    const input = line.trim();

    if (input === "") {
      rl.prompt();
      return;
    }

    // 需要异步执行或依赖运行时状态的命令，在 handleSlashCommand 之前拦截。
    if (input === "/sessions") {
      const metas = await listSessions(cwd);
      if (metas.length === 0) {
        logger.info("本项目暂无历史会话。");
      } else {
        const lines = metas.map(
          (m) => `  ${color.cyan(m.id)}  ${m.title}  ${color.gray(`(${m.count} 条 · ${m.updatedAt.slice(0, 19)})`)}`,
        );
        process.stderr.write(`历史会话（/resume <id> 恢复）：\n${lines.join("\n")}\n`);
      }
      rl.prompt();
      return;
    }
    const resumeMatch = input.match(/^\/resume(?:\s+(\S+))?$/);
    if (resumeMatch) {
      const id = resumeMatch[1];
      const sess = id ? await loadSession(cwd, id) : await latestSession(cwd);
      if (sess) {
        agent.importHistory(sess.history);
        currentSessionId = sess.id;
        logger.success(`已恢复会话 ${color.cyan(sess.id)}「${sess.title}」（${sess.history.length} 条），可接着聊。`);
      } else {
        logger.info(id ? `未找到会话：${id}` : "没有可恢复的会话。");
      }
      rl.prompt();
      return;
    }
    if (input === "/fork") {
      const hist = agent.exportHistory();
      if (hist.length === 0) {
        logger.info("当前会话为空，无需分叉。");
      } else {
        currentSessionId = newSessionId();
        await saveSession(cwd, currentSessionId, hist);
        logger.success(`已分叉为新会话 ${color.cyan(currentSessionId)}，后续对话记在新线上（原会话保留）。`);
      }
      rl.prompt();
      return;
    }
    const saveMatch = input.match(/^\/save(?:\s+([\s\S]+))?$/);
    if (saveMatch) {
      const hist = agent.exportHistory();
      if (hist.length === 0) {
        logger.info("当前会话为空，无内容可保存。");
      } else {
        await saveSession(cwd, currentSessionId, hist, saveMatch[1]?.trim());
        logger.success(`已保存会话 ${color.cyan(currentSessionId)}。`);
      }
      rl.prompt();
      return;
    }
    const searchMatch = input.match(/^\/search\s+([\s\S]+)$/);
    if (searchMatch) {
      const hits = await searchSessions(cwd, (searchMatch[1] ?? "").trim());
      if (hits.length === 0) {
        logger.info("没有匹配的会话。");
      } else {
        const lines = hits.map((h) => `  ${color.cyan(h.id)}  ${h.title}  ${color.gray(`…${h.snippet}…`)}`);
        process.stderr.write(`匹配的会话：\n${lines.join("\n")}\n`);
      }
      rl.prompt();
      return;
    }
    if (input === "/init") {
      busy = true;
      rl.pause();
      logger.info("正在分析项目并生成 AGENTS.md…");
      try {
        for await (const event of agent.run(INIT_PROMPT)) {
          renderEvent(event);
        }
        await saveSession(cwd, currentSessionId, agent.exportHistory());
        const cfg = await loadProjectConfig(process.cwd());
        if (cfg) {
          agent.setProjectConfig(cfg.content);
          logger.success(`已生成并加载项目配置：${cfg.path}`);
        } else {
          logger.warn("未检测到生成的 AGENTS.md，可稍后手动创建。");
        }
      } catch (err) {
        logger.error(`运行失败：${err instanceof Error ? err.message : String(err)}`);
      }
      busy = false;
      rl.resume();
      rl.prompt();
      return;
    }
    const planModeMatch = input.match(/^\/plan-mode\s+([\s\S]+)$/);
    if (planModeMatch) {
      const task = (planModeMatch[1] ?? "").trim();
      busy = true;
      rl.pause();
      logger.info("计划模式：先调研并给出方案（不会改动任何东西）…");
      try {
        const planner = makePlanner();
        let planText = "";
        for await (const event of planner.run(task)) {
          renderEvent(event);
          if (event.type === "text") planText = event.text;
        }
        const approved = await promptApproval(rl, {
          tool: "planMode",
          title: "按以上计划执行吗？",
          detail: "",
        });
        if (approved) {
          logger.info("已批准，开始执行…");
          const runInput = `${task}\n\n已批准的执行计划：\n${planText}\n请按此计划执行。`;
          for await (const event of agent.run(runInput)) {
            renderEvent(event);
          }
          await saveSession(cwd, currentSessionId, agent.exportHistory());
        } else {
          logger.info("已取消，未执行任何改动。");
        }
      } catch (err) {
        logger.error(`运行失败：${err instanceof Error ? err.message : String(err)}`);
      }
      busy = false;
      rl.resume();
      rl.prompt();
      return;
    }
    if (input === "/plan-mode") {
      logger.info("用法：/plan-mode <任务>——我会先只调研给出方案，你批准后再执行。");
      rl.prompt();
      return;
    }
    if (input === "/plan") {
      process.stderr.write(
        plan.isEmpty ? "（还没有计划。复杂任务时我会自动列出）\n" : `${plan.format()}\n`,
      );
      rl.prompt();
      return;
    }
    if (input === "/compact") {
      busy = true;
      rl.pause();
      logger.info("正在压缩对话历史…");
      try {
        const r = await agent.compact();
        if (r.after < r.before) logger.success(`已压缩历史：${r.before} → ${r.after} 条。`);
        else logger.info("历史较短，暂无需压缩。");
      } catch (err) {
        logger.error(`压缩失败：${err instanceof Error ? err.message : String(err)}`);
      }
      busy = false;
      rl.resume();
      rl.prompt();
      return;
    }
    if (input === "/permissions") {
      const s = permissions.snapshot();
      process.stderr.write(
        permissions.isEmpty
          ? "（暂无权限规则。用 /allow 或 /deny 添加）\n"
          : `允许：\n${s.allow.map((r) => `  + ${r}`).join("\n") || "  (无)"}\n禁止：\n${s.deny.map((r) => `  - ${r}`).join("\n") || "  (无)"}\n`,
      );
      rl.prompt();
      return;
    }
    const allowMatch = input.match(/^\/allow\s+(.+)$/);
    if (allowMatch) {
      const rule = (allowMatch[1] ?? "").trim();
      permissions.addAllow(rule);
      await savePermissions(cwd, permissions.snapshot());
      logger.success(`已放行：${rule}`);
      rl.prompt();
      return;
    }
    const denyMatch = input.match(/^\/deny\s+(.+)$/);
    if (denyMatch) {
      const rule = (denyMatch[1] ?? "").trim();
      permissions.addDeny(rule);
      await savePermissions(cwd, permissions.snapshot());
      logger.success(`已禁止：${rule}`);
      rl.prompt();
      return;
    }
    if (input === "/allow" || input === "/deny") {
      logger.info(`用法：${input} <规则>，如 ${input} executeCommand:npm test（或工具名如 editFile）`);
      rl.prompt();
      return;
    }
    if (input === "/undo") {
      const msg = await tracker.undo();
      if (msg) logger.success(msg);
      else logger.info("没有可撤销的改动。");
      rl.prompt();
      return;
    }
    if (input === "/memory") {
      const mem = await loadMemory();
      process.stderr.write(
        mem
          ? `${color.gray(memoryPath())}\n${mem}\n`
          : "（还没有记住任何内容。用 /remember <内容> 添加）\n",
      );
      rl.prompt();
      return;
    }
    const rememberMatch = input.match(/^\/remember\s+([\s\S]+)$/);
    if (rememberMatch) {
      const note = (rememberMatch[1] ?? "").trim();
      await appendMemory(note);
      agent.addMemory(note);
      logger.success(`已记住：${note}`);
      rl.prompt();
      return;
    }
    if (input === "/remember") {
      logger.info("用法：/remember <你的偏好/习惯>，例如：/remember 回复我时都用中文");
      rl.prompt();
      return;
    }

    const optMatch = input.match(/^\/(?:opt|优化)\s+([\s\S]+)$/);
    const skillMatch = input.match(/^\/skill\s+(\S+)\s*([\s\S]*)$/);

    if (input === "/skills") {
      printSkills(skills);
      rl.prompt();
      return;
    }
    if (input === "/skill") {
      logger.info("用法：/skill <技能名> [补充]。用 /skills 查看可用技能。");
      rl.prompt();
      return;
    }
    if (!optMatch && !skillMatch) {
      if (/^\/(?:opt|优化)\s*$/.test(input)) {
        logger.info("用法：/opt <你的大白话需求>——我会先把它优化成清晰的提示词，再照着执行。");
        rl.prompt();
        return;
      }
      if (handleSlashCommand(input, agent)) {
        rl.prompt();
        return;
      }
    }

    // 技能调用：先解析出技能，找不到就提示并返回（不进入生成流程）。
    let skillInput: string | null = null;
    if (skillMatch) {
      const skill = findSkill(skills, skillMatch[1] ?? "");
      if (!skill) {
        logger.warn(`未找到技能：${skillMatch[1]}。用 /skills 查看可用技能。`);
        rl.prompt();
        return;
      }
      logger.info(`使用技能：${color.cyan(skill.name)}`);
      skillInput = buildSkillInput(skill, skillMatch[2] ?? "");
    }

    // 暂停 readline 避免生成期间用户输入与思考过程交错。
    busy = true;
    rl.pause();

    try {
      let runInput = skillInput ?? input;
      if (optMatch) {
        logger.info("正在优化提示词…");
        const optimized = await agent.optimize(optMatch[1] ?? "");
        process.stderr.write(`${color.cyan("✨ 优化后的提示词：")}\n${optimized}\n\n`);
        runInput = optimized;
      } else if (skillInput === null) {
        // 纯用户输入：展开 @文件 提及。
        const expanded = await expandMentions(cwd, input);
        if (expanded.notes.length > 0) {
          process.stderr.write(`${color.gray(expanded.notes.map((n) => `  · ${n}`).join("\n"))}\n`);
        }
        runInput = expanded.text;
      }
      currentAbort = new AbortController();
      for await (const event of agent.run(runInput, currentAbort.signal)) {
        renderEvent(event);
      }
      await saveSession(cwd, currentSessionId, agent.exportHistory()); // 每轮结束自动保存，便于下次 /resume
    } catch (err) {
      logger.error(
        `运行失败：${err instanceof Error ? err.message : String(err)}`,
      );
    }

    currentAbort = null;
    busy = false;
    rl.resume();
    rl.prompt();
  });

  rl.on("SIGINT", () => {
    // 运行中：中断本次任务（不退出）；空闲：退出。
    if (busy && currentAbort && !currentAbort.signal.aborted) {
      currentAbort.abort();
      process.stderr.write(color.gray("\n（正在中断本次任务…再次 Ctrl+C 可退出）\n"));
      return;
    }
    process.stdout.write("\n");
    rl.close();
    process.exit(0);
  });

  rl.on("close", () => {
    process.stdout.write(color.gray("再见！\n"));
    process.exit(0);
  });
}

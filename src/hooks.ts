// 钩子（Hooks）：在工具调用前后自动运行你指定的脚本。
// preToolUse 命中的钩子若非零退出，则拦截该工具调用（可用于自定义拦截）；
// postToolUse 在工具成功后运行（如改完文件自动格式化）。
// 配置：~/.agent/hooks.json（全局）+ 项目 .agent/hooks.json，字段 { preToolUse: [...], postToolUse: [...] }，
// 每项 { matcher: "工具名正则", command: "shell 命令" }。运行时注入环境变量 AGENT_TOOL_NAME / AGENT_TOOL_ARGS / AGENT_CWD。

import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

const HOOK_TIMEOUT_MS = 30_000;

export interface HookRule {
  matcher: string;
  command: string;
}

export interface HooksConfig {
  preToolUse?: HookRule[];
  postToolUse?: HookRule[];
  /** 会话开始时运行（如拉起依赖服务、打声招呼）。matcher 留空或 ".*" 即恒运行。 */
  sessionStart?: HookRule[];
  /** 任务结束时运行（final/max_loops/aborted 均触发；如发通知、收尾脚本）。 */
  stop?: HookRule[];
}

function toolMatches(matcher: string, tool: string): boolean {
  try {
    return new RegExp(`^(?:${matcher})$`).test(tool);
  } catch {
    return matcher === tool;
  }
}

function runHookCommand(
  command: string,
  tool: string,
  args: Record<string, unknown>,
  cwd: string,
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const shell = process.env.SHELL || "/bin/bash";
    const proc = spawn(shell, ["-c", command], {
      cwd,
      env: {
        ...process.env,
        AGENT_TOOL_NAME: tool,
        AGENT_TOOL_ARGS: JSON.stringify(args),
        AGENT_CWD: cwd,
      },
    });
    let output = "";
    proc.stdout?.on("data", (c: Buffer) => (output += c.toString()));
    proc.stderr?.on("data", (c: Buffer) => (output += c.toString()));
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      resolve({ code: 124, output: `${output}\n[钩子超时]` });
    }, HOOK_TIMEOUT_MS);
    proc.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 0, output });
    });
    proc.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: 127, output: `钩子启动失败：${err.message}` });
    });
  });
}

export class Hooks {
  constructor(
    private readonly cfg: HooksConfig,
    private readonly cwd: string,
  ) {}

  get isEmpty(): boolean {
    return !(
      this.cfg.preToolUse?.length ||
      this.cfg.postToolUse?.length ||
      this.cfg.sessionStart?.length ||
      this.cfg.stop?.length
    );
  }

  /** 工具执行前：命中的钩子非零退出则拦截。 */
  async preToolUse(
    tool: string,
    args: Record<string, unknown>,
  ): Promise<{ block: boolean; reason?: string }> {
    for (const rule of this.cfg.preToolUse ?? []) {
      if (!toolMatches(rule.matcher, tool)) continue;
      const r = await runHookCommand(rule.command, tool, args, this.cwd);
      if (r.code !== 0) {
        return {
          block: true,
          reason: `被 preToolUse 钩子拦截（${rule.command}）：${(r.output || `退出码 ${r.code}`).trim()}`,
        };
      }
    }
    return { block: false };
  }

  /** 工具成功后：运行命中的钩子（忽略结果，如自动格式化）。 */
  async postToolUse(tool: string, args: Record<string, unknown>): Promise<void> {
    for (const rule of this.cfg.postToolUse ?? []) {
      if (!toolMatches(rule.matcher, tool)) continue;
      await runHookCommand(rule.command, tool, args, this.cwd);
    }
  }

  /** 生命周期钩子：sessionStart（会话开始）/ stop（任务结束）。matcher 留空即恒运行。 */
  async lifecycle(event: "sessionStart" | "stop", info: Record<string, unknown> = {}): Promise<void> {
    for (const rule of this.cfg[event] ?? []) {
      if (rule.matcher && rule.matcher.trim() && !toolMatches(rule.matcher, event)) continue;
      await runHookCommand(rule.command, event, info, this.cwd);
    }
  }
}

/** 读取并合并全局 + 项目钩子配置。 */
export async function loadHooks(cwd: string): Promise<Hooks> {
  const merged: HooksConfig = { preToolUse: [], postToolUse: [], sessionStart: [], stop: [] };
  const files = [
    path.join(os.homedir(), ".agent", "hooks.json"),
    path.join(cwd, ".agent", "hooks.json"),
  ];
  for (const file of files) {
    try {
      const cfg = JSON.parse(await fs.readFile(file, "utf-8")) as HooksConfig;
      if (Array.isArray(cfg.preToolUse)) merged.preToolUse!.push(...cfg.preToolUse);
      if (Array.isArray(cfg.postToolUse)) merged.postToolUse!.push(...cfg.postToolUse);
      if (Array.isArray(cfg.sessionStart)) merged.sessionStart!.push(...cfg.sessionStart);
      if (Array.isArray(cfg.stop)) merged.stop!.push(...cfg.stop);
    } catch {
      // 无配置或解析失败则跳过
    }
  }
  return new Hooks(merged, cwd);
}

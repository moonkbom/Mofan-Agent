// 细粒度权限：allow/deny 规则决定某个工具调用是「直接放行 / 直接拒绝 / 照常询问」。
// 规则形如 "工具名" 或 "工具名:通配模式"（模式对命令/路径等主体做 * ? 匹配）。
// 配置：~/.agent/permissions.json（全局）+ 项目 .agent/permissions.json，字段 { allow: [], deny: [] }。
// 安全加固（P1-P4）：
//   P1 路径规范化：对 writeFile/editFile 同时用原始路径与 path.resolve 后的绝对路径匹配规则，防止 ../ 绕过 deny。
//   P2 TOCTOU：本模块只做规则判定，实际执行前的二次校验由调用方在执行时用 realpath 复核。
//   P4 规则分隔使用 lastIndexOf(":")，避免与盘符冲突（虽 macOS/Linux 不需要，但稳妥）。

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

export type PermissionDecision = "allow" | "deny" | "ask";

export interface PermissionRules {
  allow: string[];
  deny: string[];
}

/**
 * 取工具调用的「主体」：命令类取 command，写/改文件取 path，其余为空。
 * 返回原始字符串（不做 resolve），路径规范化在 matchRule 中处理。
 */
function subjectFor(tool: string, args: Record<string, unknown>): string {
  if (tool === "executeCommand" || tool === "bgStart") {
    return typeof args.command === "string" ? args.command.trim() : "";
  }
  if (tool === "writeFile" || tool === "editFile") {
    return typeof args.path === "string" ? args.path : "";
  }
  return "";
}

/** 把通配模式（* ?）转成锚定正则（大小写不敏感，便于命令匹配）。 */
function globToRe(pattern: string): RegExp {
  let re = "";
  for (const ch of pattern) {
    if (ch === "*") re += ".*";
    else if (ch === "?") re += ".";
    else re += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

/**
 * 判断一条规则是否命中该工具调用。
 * 规则格式："工具名" 或 "工具名:通配模式"。
 * P1: 对路径类工具（writeFile/editFile），同时用原始 subject 与 resolve 后的绝对路径匹配，
 *     防止 ../ 绕过 deny 规则（如 editFile:/etc/* 应拦截 ../etc/passwd）。
 * P4: 使用 lastIndexOf(":") 分隔，避免与 Windows 盘符冲突。
 */
function matchRule(rule: string, tool: string, subject: string, resolvedSubject: string): boolean {
  const idx = rule.lastIndexOf(":");
  if (idx === -1) return rule === tool; // 工具级：严格相等匹配该工具的任意调用
  if (rule.slice(0, idx) !== tool) return false;
  const pattern = rule.slice(idx + 1);
  const re = globToRe(pattern);
  // 先用原始 subject 匹配（保持向后兼容，如 editFile:src/* 匹配 src/a.ts）
  if (re.test(subject.trim())) return true;
  // 再用 resolve 后的绝对路径匹配（防 ../ 绕过，如 editFile:/etc/* 拦截 ../etc/passwd）
  if (resolvedSubject && re.test(resolvedSubject)) return true;
  return false;
}

export class Permissions {
  private readonly allow: string[];
  private readonly deny: string[];
  private readonly cwd: string;

  constructor(rules: PermissionRules, cwd: string = process.cwd()) {
    this.allow = [...rules.allow];
    this.deny = [...rules.deny];
    this.cwd = cwd;
  }

  /** 判定一次工具调用：deny 优先，其次 allow，否则 ask。 */
  check(tool: string, args: Record<string, unknown>): PermissionDecision {
    const subject = subjectFor(tool, args);
    // P1: 对路径类工具计算 resolve 后的绝对路径，用于匹配绝对路径规则
    const isPathTool = tool === "writeFile" || tool === "editFile";
    const resolvedSubject = isPathTool && subject.length > 0
      ? path.resolve(this.cwd, subject)
      : "";
    if (this.deny.some((r) => matchRule(r, tool, subject, resolvedSubject))) return "deny";
    if (this.allow.some((r) => matchRule(r, tool, subject, resolvedSubject))) return "allow";
    return "ask";
  }

  addAllow(rule: string): void {
    if (rule && !this.allow.includes(rule)) this.allow.push(rule);
  }

  addDeny(rule: string): void {
    if (rule && !this.deny.includes(rule)) this.deny.push(rule);
  }

  snapshot(): PermissionRules {
    return { allow: [...this.allow], deny: [...this.deny] };
  }

  get isEmpty(): boolean {
    return this.allow.length === 0 && this.deny.length === 0;
  }
}

function permissionFiles(cwd: string): string[] {
  return [
    path.join(os.homedir(), ".agent", "permissions.json"),
    path.join(cwd, ".agent", "permissions.json"),
  ];
}

/** 读取并合并全局 + 项目权限规则。 */
export async function loadPermissions(cwd: string): Promise<Permissions> {
  const merged: PermissionRules = { allow: [], deny: [] };
  for (const file of permissionFiles(cwd)) {
    try {
      const cfg = JSON.parse(await fs.readFile(file, "utf-8")) as Partial<PermissionRules>;
      if (Array.isArray(cfg.allow)) merged.allow.push(...cfg.allow.filter((r) => typeof r === "string"));
      if (Array.isArray(cfg.deny)) merged.deny.push(...cfg.deny.filter((r) => typeof r === "string"));
    } catch {
      // 无配置或解析失败则跳过
    }
  }
  return new Permissions(merged, cwd);
}

/** 把规则写入项目 .agent/permissions.json。 */
export async function savePermissions(cwd: string, rules: PermissionRules): Promise<void> {
  const dir = path.join(cwd, ".agent");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "permissions.json"), `${JSON.stringify(rules, null, 2)}\n`, "utf-8");
}

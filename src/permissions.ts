// 细粒度权限：allow/deny 规则决定某个工具调用是「直接放行 / 直接拒绝 / 照常询问」。
// 规则形如 "工具名" 或 "工具名:通配模式"（模式对命令/路径等主体做 * ? 匹配）。
// 配置：~/.agent/permissions.json（全局）+ 项目 .agent/permissions.json，字段 { allow: [], deny: [] }。

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

export type PermissionDecision = "allow" | "deny" | "ask";

export interface PermissionRules {
  allow: string[];
  deny: string[];
}

/** 取工具调用的「主体」：命令类取 command，写/改文件取 path，其余为空。 */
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

/** 判断一条规则是否命中该工具调用。 */
function matchRule(rule: string, tool: string, subject: string): boolean {
  const idx = rule.indexOf(":");
  if (idx === -1) return rule === tool; // 工具级：匹配该工具的任意调用
  if (rule.slice(0, idx) !== tool) return false;
  return globToRe(rule.slice(idx + 1)).test(subject.trim());
}

export class Permissions {
  private readonly allow: string[];
  private readonly deny: string[];

  constructor(rules: PermissionRules) {
    this.allow = [...rules.allow];
    this.deny = [...rules.deny];
  }

  /** 判定一次工具调用：deny 优先，其次 allow，否则 ask。 */
  check(tool: string, args: Record<string, unknown>): PermissionDecision {
    const subject = subjectFor(tool, args);
    if (this.deny.some((r) => matchRule(r, tool, subject))) return "deny";
    if (this.allow.some((r) => matchRule(r, tool, subject))) return "allow";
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
  return new Permissions(merged);
}

/** 把规则写入项目 .agent/permissions.json。 */
export async function savePermissions(cwd: string, rules: PermissionRules): Promise<void> {
  const dir = path.join(cwd, ".agent");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "permissions.json"), `${JSON.stringify(rules, null, 2)}\n`, "utf-8");
}

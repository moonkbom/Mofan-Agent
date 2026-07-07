// 可配置子 Agent：从 Markdown 定义若干「子 Agent 类型」，各有自己的提示词与可用工具。
// delegate 工具按名字挑选；没挑就用默认的只读调研子 Agent。
// 定义放 agents/ 目录（内置随程序发布 + 项目级），前置元数据：name / description / tools。
//   tools: read（只读，默认）| all（全部，含写/执行）| 逗号分隔的工具名（子集）。正文即系统提示词。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "./tools/types.js";
import { builtinTools, readOnlyTools } from "./tools/builtin.js";

export interface AgentDef {
  name: string;
  description: string;
  /** read | all | 逗号分隔工具名 */
  tools: string;
  /** 系统提示词（人设/工作方式）。 */
  prompt: string;
}

function parseAgentDef(raw: string, fallbackName: string): AgentDef {
  let name = fallbackName;
  let description = "";
  let tools = "read";
  let body = raw;
  const fm = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (fm) {
    const meta = fm[1] ?? "";
    body = fm[2] ?? "";
    const n = meta.match(/^name:\s*(.+)$/m);
    const d = meta.match(/^description:\s*(.+)$/m);
    const t = meta.match(/^tools:\s*(.+)$/m);
    if (n?.[1]) name = n[1].trim();
    if (d?.[1]) description = d[1].trim();
    if (t?.[1]) tools = t[1].trim();
  }
  return { name, description, tools, prompt: body.trim() };
}

async function loadFromDir(dir: string): Promise<AgentDef[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const defs: AgentDef[] = [];
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith(".md")) continue;
    try {
      const raw = await fs.readFile(path.join(dir, e.name), "utf-8");
      defs.push(parseAgentDef(raw, e.name.replace(/\.md$/, "")));
    } catch {
      /* 单个失败不影响其它 */
    }
  }
  return defs;
}

/** 从多个目录加载子 Agent 定义，后者同名覆盖前者。 */
export async function loadAgentDefsFrom(dirs: string[]): Promise<AgentDef[]> {
  const byName = new Map<string, AgentDef>();
  for (const dir of dirs) {
    for (const def of await loadFromDir(dir)) byName.set(def.name, def);
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** 按名字查找（大小写不敏感）。 */
export function findAgentDef(defs: AgentDef[], name: string): AgentDef | undefined {
  const key = name.trim().toLowerCase();
  return defs.find((d) => d.name.toLowerCase() === key);
}

/** 把 tools 规格解析为工具集合；始终排除 delegate 以杜绝递归派生。 */
export function resolveTools(spec: string): Tool[] {
  const s = spec.trim().toLowerCase();
  if (s === "" || s === "read" || s === "readonly" || s === "read-only") return readOnlyTools;
  const noDelegate = (t: Tool) => t.name !== "delegate" && t.name !== "delegateMany";
  if (s === "all" || s === "*") return builtinTools.filter(noDelegate);
  const names = new Set(spec.split(",").map((x) => x.trim()).filter(Boolean));
  return builtinTools.filter((t) => names.has(t.name) && noDelegate(t));
}

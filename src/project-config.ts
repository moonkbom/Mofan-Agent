// 项目配置：读取项目根的 AGENTS.md（社区标准）/ AGENT.md，注入系统提示词，
// 让 Agent 了解本项目的构建方式、约定与注意事项（类似 Claude Code 的 CLAUDE.md）。

import * as fs from "node:fs/promises";
import * as path from "node:path";

/** 依次尝试的配置文件名（取第一个存在且非空的）。 */
const CONFIG_NAMES = ["AGENTS.md", "AGENT.md", path.join(".agent", "AGENT.md")];

export interface ProjectConfig {
  path: string;
  content: string;
}

/** 展开配置里的 @import：整行形如 `@相对路径` 的行替换为该文件内容（限深度、防环）。 */
async function expandImports(content: string, baseDir: string, depth = 0, seen = new Set<string>()): Promise<string> {
  if (depth > 3) return content;
  const lines = content.split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const m = line.match(/^\s*@(\S+)\s*$/);
    if (!m) {
      out.push(line);
      continue;
    }
    const target = path.resolve(baseDir, m[1] ?? "");
    if (seen.has(target)) {
      out.push(`（已跳过重复引用 ${m[1]}）`);
      continue;
    }
    try {
      const raw = (await fs.readFile(target, "utf-8")).trim();
      seen.add(target);
      out.push(await expandImports(raw, path.dirname(target), depth + 1, seen));
    } catch {
      out.push(line); // 引用文件不存在则原样保留
    }
  }
  return out.join("\n");
}

/** 扫描子目录配置时跳过的重目录。 */
const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "release", "out", ".next",
  "coverage", "vendor", "hud", ".agent", "target", "__pycache__",
]);
/** 子目录配置的数量与单文件字符上限（防系统提示词膨胀）。 */
const NESTED_MAX_FILES = 5;
const NESTED_MAX_CHARS = 4000;
const NESTED_MAX_DEPTH = 3;

/** 找出子目录里的 AGENTS.md（不含根目录本身），限深度、跳过重目录、限数量。 */
async function findNestedConfigs(root: string): Promise<string[]> {
  const found: string[] = [];
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > NESTED_MAX_DEPTH || found.length >= NESTED_MAX_FILES) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (found.length >= NESTED_MAX_FILES) return;
      if (!e.isDirectory() || e.name.startsWith(".") || SKIP_DIRS.has(e.name)) continue;
      const sub = path.join(dir, e.name);
      try {
        await fs.access(path.join(sub, "AGENTS.md"));
        found.push(path.join(sub, "AGENTS.md"));
      } catch {
        // 该子目录没有配置
      }
      await walk(sub, depth + 1);
    }
  }
  await walk(root, 1);
  return found;
}

/**
 * 从工作目录查找并读取项目配置（支持 @import 引用其它文件）；找不到返回 null。
 * 子目录里的 AGENTS.md（如 monorepo 的 packages/xxx/AGENTS.md）也会带路径标头并入，
 * 对标 Claude Code 的嵌套 CLAUDE.md：每个模块的约定就近生效。
 */
export async function loadProjectConfig(cwd: string): Promise<ProjectConfig | null> {
  let rootPath: string | null = null;
  let rootContent = "";
  for (const name of CONFIG_NAMES) {
    const p = path.resolve(cwd, name);
    try {
      const raw = (await fs.readFile(p, "utf-8")).trim();
      if (raw) {
        rootPath = p;
        rootContent = (await expandImports(raw, path.dirname(p))).trim();
        break;
      }
    } catch {
      // 该文件不存在，继续尝试下一个
    }
  }

  const nestedParts: string[] = [];
  for (const p of await findNestedConfigs(cwd)) {
    try {
      let raw = (await fs.readFile(p, "utf-8")).trim();
      if (!raw) continue;
      raw = (await expandImports(raw, path.dirname(p))).trim();
      if (raw.length > NESTED_MAX_CHARS) raw = `${raw.slice(0, NESTED_MAX_CHARS)}\n…（此子目录约定过长已截断）`;
      const rel = path.relative(cwd, path.dirname(p)) || ".";
      nestedParts.push(`## 子目录约定：${rel}/\n${raw}`);
    } catch {
      // 读失败跳过该子目录
    }
  }

  if (!rootContent && nestedParts.length === 0) return null;
  const content = [rootContent, ...nestedParts].filter(Boolean).join("\n\n");
  return { path: rootPath ?? path.resolve(cwd, "AGENTS.md"), content };
}

/** /init 让模型自动摸清项目并生成 AGENTS.md 的引导提示。 */
export const INIT_PROMPT =
  "请分析当前项目并生成一个 AGENTS.md 文件。为节省步骤，请高效行事：" +
  "先 listFiles 根目录，读 package.json 和 README（若有），大致浏览 src 结构即可，" +
  "不要逐个读源码文件；掌握大概后就尽快用 writeFile 写入 AGENTS.md。" +
  "内容简洁实用，包含：项目是做什么的、技术栈、如何安装/构建/运行/测试、代码约定与注意事项。" +
  "只写从项目里读到的事实，不要编造不存在的脚本或命令。";

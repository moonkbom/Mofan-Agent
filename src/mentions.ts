// @提到文件：把输入里的 @路径 展开为文件内容，直接带进对话，省去手动让模型 readFile。
// 只匹配以空白或行首开头的 @token，避免误伤邮箱、价格等中缀 @。

import * as fs from "node:fs/promises";
import type { Dirent } from "node:fs";
import * as path from "node:path";

// 只取常见路径字符，避免把中文/标点/整句都吞进一个"提及"里。
const MENTION_RE = /(?:^|\s)@([\w./~-]+)/g;
const MAX_FILE_BYTES = 100_000; // 单个 @文件最多注入 100KB，防止上下文爆炸
const MAX_TREE_ENTRIES = 200; // @目录最多列出的条目数
const SKIP_DIRS = new Set([
  ".git", "node_modules", ".venv", "venv", "dist", "build", "out",
  "__pycache__", ".next", ".cache", "target", ".idea", "release",
]);

/** 列出目录结构（缩进树，跳过重目录，有上限）。 */
async function listDirTree(root: string, maxEntries = MAX_TREE_ENTRIES): Promise<string> {
  const lines: string[] = [];
  let count = 0;
  async function walk(dir: string, prefix: string): Promise<void> {
    if (count >= maxEntries) return;
    let entries: Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) =>
      a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1,
    );
    for (const e of entries) {
      if (count >= maxEntries) {
        lines.push(`${prefix}…（已截断）`);
        return;
      }
      if (e.name.startsWith(".") && e.name !== ".env") continue;
      if (e.isDirectory() && SKIP_DIRS.has(e.name)) continue;
      count++;
      lines.push(`${prefix}${e.name}${e.isDirectory() ? "/" : ""}`);
      if (e.isDirectory()) await walk(path.join(dir, e.name), `${prefix}  `);
    }
  }
  await walk(root, "");
  return lines.join("\n") || "（空目录）";
}

/** 供界面「文件」侧栏用：返回项目根的缩进树文本（跳过隐藏文件，有上限）。 */
export function listProjectTree(root: string, maxEntries = MAX_TREE_ENTRIES): Promise<string> {
  return listDirTree(root, maxEntries);
}

export interface MentionResult {
  /** 展开后的文本（无提及则等于原文）。 */
  text: string;
  /** 每个提及的处理说明，供界面提示。 */
  notes: string[];
}

/** 展开输入中的 @文件 提及。 */
export async function expandMentions(cwd: string, input: string): Promise<MentionResult> {
  const paths: string[] = [];
  MENTION_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MENTION_RE.exec(input)) !== null) {
    const p = m[1];
    if (p) paths.push(p);
  }
  if (paths.length === 0) return { text: input, notes: [] };

  const notes: string[] = [];
  const blocks: string[] = [];
  const seen = new Set<string>();
  for (const rel of paths) {
    if (seen.has(rel)) continue;
    seen.add(rel);
    const abs = path.resolve(cwd, rel);
    try {
      const stat = await fs.stat(abs);
      if (stat.isDirectory()) {
        const tree = await listDirTree(abs);
        blocks.push(`## @${rel}/ （目录结构）\n\`\`\`\n${tree}\n\`\`\``);
        notes.push(`已附加目录 @${rel}`);
        continue;
      }
      if (!stat.isFile()) {
        notes.push(`@${rel} 不是文件，已跳过`);
        continue;
      }
      if (stat.size > MAX_FILE_BYTES) {
        notes.push(`@${rel} 太大（${stat.size} 字节），已跳过`);
        continue;
      }
      const content = await fs.readFile(abs, "utf-8");
      blocks.push(`## @${rel}\n\`\`\`\n${content}\n\`\`\``);
      notes.push(`已附加 @${rel}`);
    } catch {
      notes.push(`@${rel} 未找到，已跳过`);
    }
  }

  if (blocks.length === 0) return { text: input, notes };
  const header = "# 引用的文件内容（已直接附在下方，无需再用 readFile 读取）";
  return { text: `${input}\n\n${header}\n${blocks.join("\n\n")}`, notes };
}

// 文件系统共享工具：路径判定、存在性检查、递归遍历。
// 供 files/、search/ 等工具复用。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { IGNORED_DIRS } from "./constants.js";

/** 判断目标路径是否在根目录内（用于沙箱写入约束）。 */
export function isInsideDir(target: string, root: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(target));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/** 文件是否存在。 */
export async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.stat(p);
    return true;
  } catch {
    return false;
  }
}

/** 递归收集目录下的文件路径，跳过 IGNORED_DIRS 与隐藏目录，带数量上限防失控。 */
export async function collectFiles(root: string, maxFiles = 5000): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string): Promise<void> {
    if (out.length >= maxFiles) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return; // 读不了的目录直接跳过
    }
    for (const e of entries) {
      if (out.length >= maxFiles) return;
      if (e.isDirectory()) {
        if (e.name.startsWith(".") || IGNORED_DIRS.has(e.name)) continue;
        await walk(path.join(dir, e.name));
      } else if (e.isFile()) {
        out.push(path.join(dir, e.name));
      }
    }
  }
  await walk(root);
  return out;
}

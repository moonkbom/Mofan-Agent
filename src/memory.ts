// 长期记忆：把用户的偏好/习惯/约定持久化到全局文件，跨会话生效。
// 启动时读入并注入系统提示词；用户 /remember 或模型 remember 工具可追加。
// 路径可用 AGENT_MEMORY_FILE 覆盖（便于测试与自定义）。

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

/** 记忆文件路径（惰性读取环境变量，默认 ~/.agent/memory.md）。 */
function memoryFile(): string {
  return process.env.AGENT_MEMORY_FILE || path.join(os.homedir(), ".agent", "memory.md");
}

/** 记忆文件的绝对路径（供展示）。可传入自定义路径（如项目独立记忆）。 */
export function memoryPath(file?: string): string {
  return file || memoryFile();
}

/** 读取全部记忆内容；不存在则返回空串。可传入自定义文件路径（如项目独立记忆）。 */
export async function loadMemory(file?: string): Promise<string> {
  try {
    return (await fs.readFile(file || memoryFile(), "utf-8")).trim();
  } catch {
    return "";
  }
}

/** 追加一条记忆（带日期），自动创建目录。空内容忽略。可传入自定义文件路径。 */
export async function appendMemory(note: string, file?: string): Promise<void> {
  const line = note.trim();
  if (line.length === 0) return;
  const target = file || memoryFile();
  await fs.mkdir(path.dirname(target), { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  await fs.appendFile(target, `- (${date}) ${line}\n`, "utf-8");
}

/** 整体重写记忆文件（用于归并整理：去重、删噪音后回写）。可传入自定义文件路径。 */
export async function writeMemory(content: string, file?: string): Promise<void> {
  const target = file || memoryFile();
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content.trim() + "\n", "utf-8");
}

/**
 * 同时读取全局记忆 + 项目独立记忆，合并后注入系统提示词。
 * 之前 index.ts 启动时 `loadMemory()` 无参只读全局 ~/.agent/memory.md，
 * 但 createAutoMemory 写入项目本地 .agent/memory.md —— 读与写路径分叉，项目独立记忆永不生效。
 * 这里合并：全局用户偏好（如"永远用中文回复"）始终生效；项目记忆在存在时追加在后。
 * 写入路径仍由 autoMemory.getFile 控制（项目本地），不会被合并逻辑污染全局文件。
 */
export async function loadMergedMemory(projectFile?: string): Promise<string> {
  const globalMemory = await loadMemory();
  if (!projectFile) return globalMemory;
  const projectMemory = await loadMemory(projectFile);
  if (!projectMemory) return globalMemory;
  if (!globalMemory) return projectMemory;
  return `${globalMemory}\n\n# --- 项目独立记忆 ---\n${projectMemory}`;
}

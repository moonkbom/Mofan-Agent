// 改动追踪与撤销：在写/改文件前记录旧状态，支持逐步撤销（类似 Claude Code 的回滚）。
// 生命周期为一次进程会话；REPL 提供 /undo 命令。

import * as fs from "node:fs/promises";
import * as path from "node:path";

interface Change {
  /** 目标文件绝对路径。 */
  path: string;
  /** 改动前的内容；null 表示该文件原本不存在（撤销即删除）。 */
  before: string | null;
}

export class ChangeTracker {
  private readonly stack: Change[] = [];

  /** 在改动某文件前记录其当前状态。读不到则视为不存在。 */
  async snapshot(absPath: string): Promise<void> {
    let before: string | null = null;
    try {
      before = await fs.readFile(absPath, "utf-8");
    } catch {
      before = null;
    }
    this.stack.push({ path: absPath, before });
  }

  get canUndo(): boolean {
    return this.stack.length > 0;
  }

  get size(): number {
    return this.stack.length;
  }

  /**
   * 回溯到指定栈深度（检查点）：从最新开始依次撤销，直到栈深度降到 targetSize。
   * 返回实际撤销的条数。用于「回到某条消息时把之后的文件改动一并撤销」。
   */
  async undoTo(targetSize: number): Promise<number> {
    const target = Math.max(0, targetSize);
    let n = 0;
    while (this.stack.length > target) {
      await this.undo();
      n++;
    }
    return n;
  }

  /** 撤销最近一次改动，返回描述；无可撤销返回 null。 */
  async undo(): Promise<string | null> {
    const change = this.stack.pop();
    if (!change) return null;
    if (change.before === null) {
      // 原本不存在 → 删除新建的文件。
      try {
        await fs.rm(change.path);
      } catch {
        // 已不存在也算撤销成功
      }
      return `已撤销：删除了新建的文件 ${change.path}`;
    }
    await fs.mkdir(path.dirname(change.path), { recursive: true });
    await fs.writeFile(change.path, change.before, "utf-8");
    return `已撤销：恢复了文件 ${change.path}`;
  }
}

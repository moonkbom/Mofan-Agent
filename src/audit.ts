// 审计日志：把每次工具调用落盘为 JSON Lines，便于合规审查与事后排查。
// 格式：每行一个 JSON 对象，含时间戳、工具名、参数、结果、耗时等字段。
// 落盘位置默认 .agent/audit.log，可通过构造参数自定义。

import * as fs from "node:fs/promises";
import * as path from "node:path";

/** 单条审计记录。 */
export interface AuditEntry {
  /** ISO 8601 时间戳。 */
  timestamp: string;
  /** 工具名，如 writeFile/executeCommand。 */
  tool: string;
  /** 工具调用参数（原始对象）。 */
  args: Record<string, unknown>;
  /** 执行结果：success（成功）/ error（失败）/ rejected（被权限/确认/钩子拒绝）。 */
  outcome: "success" | "error" | "rejected";
  /** 拒绝原因（outcome=rejected 时填写）。 */
  rejectReason?: string;
  /** 输出内容（成功/失败时填写，超长截断到 2000 字符）。 */
  output?: string;
  /** 输出长度（原始，未截断）。 */
  outputLength?: number;
  /** 执行耗时（毫秒，不含前置检查时间）。 */
  durationMs?: number;
  /** 本次任务的第几轮循环。 */
  loop?: number;
  /** 调用 ID（并行场景用于配对）。 */
  callId?: string;
}

/** 审计日志写入器：以 JSON Lines 格式追加写入文件。 */
export class AuditLogger {
  private readonly filePath: string;
  private readonly enabled: boolean;
  private writeQueue: Promise<void> = Promise.resolve();

  /**
   * @param cwd 工作目录，审计日志默认写到 ${cwd}/.agent/audit.log
   * @param filePath 自定义文件路径，优先于 cwd 拼接
   * @param enabled 是否启用，默认 true
   */
  constructor(opts: { cwd: string; filePath?: string; enabled?: boolean }) {
    this.enabled = opts.enabled ?? true;
    if (!this.enabled) {
      this.filePath = "";
      return;
    }
    this.filePath = opts.filePath ?? path.join(opts.cwd, ".agent", "audit.log");
  }

  /** 记录一条审计日志（异步落盘，不阻塞主流程）。 */
  log(entry: AuditEntry): void {
    if (!this.enabled) return;
    // 串行化写入，避免并发追加导致行交错。
    this.writeQueue = this.writeQueue
      .then(() => this.appendLine(entry))
      .catch(() => {
        // 审计日志失败不应打断主流程，仅忽略。
      });
  }

  /** 等待所有挂起的写入完成（用于测试与优雅关闭）。 */
  async flush(): Promise<void> {
    await this.writeQueue;
  }

  private async appendLine(entry: AuditEntry): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const line = JSON.stringify(entry) + "\n";
    await fs.appendFile(this.filePath, line, "utf-8");
  }
}

/** 截断输出到指定长度，超长时追加截断标记。 */
export function truncateForAudit(output: string, maxLen = 2000): string {
  if (output.length <= maxLen) return output;
  return output.slice(0, maxLen) + `…(已截断，共 ${output.length} 字符)`;
}

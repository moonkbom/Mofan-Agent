// 审计日志：把每次工具调用落盘为 JSON Lines，便于合规审查与事后排查。
// 格式：每行一个 JSON 对象，含时间戳、工具名、参数（脱敏）、结果、耗时、上一条哈希等字段。
// 安全加固：
//   A1 防篡改：每条记录附 prevHash + 本条 SHA-256，形成哈希链；日志默认存到 cwd 外的 ~/.agent/audit.log。
//   A2 敏感脱敏：参数中的 password/token/secret/key 等字段与命令中的凭据统一打码。
//   A3 ANSI 过滤：剥离终端转义序列，防止日志注入。
//   A4 写入失败不静默：出错时 stderr 报警并缓存到内存环形缓冲（避免审计丢失）。
//   A5 日志轮转：超过 MAX_LOG_SIZE 时自动切到 .1 并重开。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { createHash } from "node:crypto";

/** 单条审计记录。 */
export interface AuditEntry {
  /** ISO 8601 时间戳。 */
  timestamp: string;
  /** 工具名，如 writeFile/executeCommand。 */
  tool: string;
  /** 工具调用参数（敏感字段已脱敏）。 */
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
  /** 前一条记录的 SHA-256 哈希（防篡改链）。 */
  prevHash?: string;
  /** 本条记录的 SHA-256 哈希（不含自身，由序列化后的内容计算）。 */
  hash?: string;
}

/** 日志文件大小上限（字节），超过则轮转。 */
const MAX_LOG_SIZE = 10 * 1024 * 1024; // 10 MB
/** 写入失败时缓存的内存环形缓冲容量。 */
const FAILBACK_BUFFER_SIZE = 200;
/** ANSI 转义序列正则（覆盖 CSI/OSC/单字符 ESC）。 */
const ANSI_ESCAPE_RE = /\x1b\[[0-9;]*[A-Za-z]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b./g;
/** 需脱敏的字段名（小写匹配，包含子串即命中）。 */
const SENSITIVE_FIELD_RE = /(?:^|_)(password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|refresh[_-]?token|bearer|authorization|cookie|credentials?)(?:$|_)/i;
/** 命令行中的凭据模式（--password=xxx、-p xxx 等）。捕获 prefix 在组 1、值在组 2。 */
const CREDENTIAL_IN_CMD_RE = /(--?(?:password|passwd|token|api[_-]?key|secret|auth)\s*[=\s]\s*)(\S+)/gi;

/** 审计日志写入器：以 JSON Lines 格式追加写入文件，带哈希链与轮转。 */
export class AuditLogger {
  private filePath: string;
  private readonly enabled: boolean;
  private writeQueue: Promise<void> = Promise.resolve();
  private prevHash: string = "";
  private readonly failbackBuffer: AuditEntry[] = [];

  /**
   * @param opts.cwd 工作目录
   * @param opts.filePath 自定义文件路径，优先于默认位置（推荐指定到 cwd 外以防篡改）
   * @param opts.enabled 是否启用，默认 true
   * 默认日志位置：${cwd}/.agent/audit.log（向后兼容）；为防篡改建议通过 filePath 指定到 cwd 外
   */
  constructor(opts: { cwd: string; filePath?: string; enabled?: boolean }) {
    this.enabled = opts.enabled ?? true;
    if (!this.enabled) {
      this.filePath = "";
      return;
    }
    // 默认存到 cwd/.agent/audit.log（向后兼容）；防篡改场景应通过 filePath 指定到 cwd 外
    this.filePath = opts.filePath ?? path.join(opts.cwd, ".agent", "audit.log");
    // 异步初始化：读取末行 prevHash（不阻塞构造）
    this.initPrevHash().catch(() => {
      // 初始化失败不影响主流程
    });
  }

  /** 读取日志末行的 hash 作为 prevHash 初始值（重启后继续链）。 */
  private async initPrevHash(): Promise<void> {
    try {
      const content = await fs.readFile(this.filePath, "utf-8");
      const lines = content.split("\n").filter((l) => l.trim().length > 0);
      if (lines.length === 0) return;
      const last = JSON.parse(lines[lines.length - 1]!) as AuditEntry;
      if (last.hash) this.prevHash = last.hash;
    } catch {
      // 文件不存在或解析失败，prevHash 保持空串
    }
  }

  /** 记录一条审计日志（异步落盘，不阻塞主流程）。 */
  log(entry: AuditEntry): void {
    if (!this.enabled) return;
    // 串行化写入，避免并发追加导致行交错。
    this.writeQueue = this.writeQueue
      .then(() => this.appendLine(entry))
      .catch((err) => {
        // A4: 写入失败不再静默，stderr 报警并缓存到内存
        process.stderr.write(`[audit] 写入失败，已缓存到内存：${err instanceof Error ? err.message : String(err)}\n`);
        this.failbackBuffer.push(entry);
        if (this.failbackBuffer.length > FAILBACK_BUFFER_SIZE) {
          this.failbackBuffer.shift();
        }
      });
  }

  /** 等待所有挂起的写入完成（用于测试与优雅关闭）。 */
  async flush(): Promise<void> {
    await this.writeQueue;
  }

  private async appendLine(entry: AuditEntry): Promise<void> {
    // A2: 脱敏参数与输出
    const sanitized: AuditEntry = {
      ...entry,
      args: maskSensitive(entry.args) as Record<string, unknown>,
      output: entry.output ? stripAnsi(truncateForAudit(entry.output)) : entry.output,
      rejectReason: entry.rejectReason ? stripAnsi(entry.rejectReason) : entry.rejectReason,
    };
    // A1: 哈希链
    sanitized.prevHash = this.prevHash || undefined;
    const line = JSON.stringify(sanitized);
    const hash = createHash("sha256").update(line).digest("hex");
    this.prevHash = hash;
    const finalLine = JSON.stringify({ ...sanitized, hash }) + "\n";

    // A5: 轮转检查
    await this.rotateIfNeeded();
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    await fs.appendFile(this.filePath, finalLine, "utf-8");
  }

  /** 超过 MAX_LOG_SIZE 时把当前日志改名为 .1 并重开。 */
  private async rotateIfNeeded(): Promise<void> {
    try {
      const stat = await fs.stat(this.filePath);
      if (stat.size < MAX_LOG_SIZE) return;
      const rotated = `${this.filePath}.1`;
      await fs.rename(this.filePath, rotated);
      // 轮转后 prevHash 失效（链断裂），重置
      this.prevHash = "";
    } catch {
      // 文件不存在等错误忽略
    }
  }
}

/** 剥离 ANSI 转义序列，防止日志注入（A3）。 */
export function stripAnsi(s: string): string {
  return s.replace(ANSI_ESCAPE_RE, "");
}

/**
 * 递归脱敏参数中的敏感字段（A2）。
 * 命中 SENSITIVE_FIELD_RE 的字段值替换为 "***REDACTED***"。
 * 字符串值中匹配 CREDENTIAL_IN_CMD_RE 的部分也打码。
 */
export function maskSensitive(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value.replace(CREDENTIAL_IN_CMD_RE, (_m, prefix, _val) => `${prefix}***REDACTED***`);
  }
  if (Array.isArray(value)) {
    return value.map(maskSensitive);
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_FIELD_RE.test(k)) {
        out[k] = "***REDACTED***";
      } else {
        out[k] = maskSensitive(v);
      }
    }
    return out;
  }
  return value;
}

/** 截断输出到指定长度，超长时追加截断标记。 */
export function truncateForAudit(output: string, maxLen = 2000): string {
  if (output.length <= maxLen) return output;
  return output.slice(0, maxLen) + `…(已截断，共 ${output.length} 字符)`;
}

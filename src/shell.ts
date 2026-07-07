// 持久化 Shell 会话：用一个长驻 shell 进程顺序执行命令，cd、export 等状态跨命令保留。
// 通过在每条命令后打印带退出码的哨兵来界定输出边界；stderr 合并进 stdout 以保证顺序。
// 无 PTY，故命令超时时无法只中断当前命令 —— 直接重置会话（丢失 cd/env），下次惰性重启。

import { spawn, type ChildProcess } from "node:child_process";
import { sandboxWrap } from "./sandbox.js";

export interface ShellResult {
  output: string;
  code: number | null;
  timedOut: boolean;
}

const DEFAULT_TIMEOUT_MS = 120_000;

export class ShellSession {
  private proc?: ChildProcess;
  private alive = false;
  private buffer = "";
  private waiter?: () => void;
  private activeFinish?: (r: ShellResult) => void;
  private readonly marker = `__AGENT_DONE_${Math.random().toString(36).slice(2)}__`;

  constructor(
    private readonly cwd: string,
    private readonly sandboxProfile?: string,
  ) {}

  private ensure(): ChildProcess {
    if (this.proc && this.alive) return this.proc;
    const shell = process.env.SHELL || "/bin/bash";
    // 沙箱开启时用 sandbox-exec 包一层。
    const spec = this.sandboxProfile
      ? sandboxWrap(this.sandboxProfile, shell, [])
      : { command: shell, args: [] as string[] };
    // detached: 自成进程组，便于超时/退出时连同子进程整组清理，避免孤儿占住管道。
    // stderr: "ignore"——命令 stderr 由下面的 exec 2>&1 并入 stdout，故无需单独的 stderr 管道
    //（留着不读会成为常开句柄、让 Node 无法退出）。
    const proc = spawn(spec.command, spec.args, {
      cwd: this.cwd,
      env: { ...process.env },
      detached: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    proc.unref();
    proc.stdout?.setEncoding("utf-8");
    proc.stdout?.on("data", (chunk: string) => {
      this.buffer += chunk;
      this.waiter?.();
    });
    proc.on("exit", () => {
      // 只在退出的正是当前 proc 时清空，避免旧 shell 的迟到 exit 事件把新 shell 引用抹掉。
      if (this.proc === proc) {
        this.alive = false;
        this.proc = undefined;
      }
    });
    this.proc = proc;
    this.alive = true;
    proc.stdin?.write("exec 2>&1\n"); // 把 stderr 并入 stdout，保证与哨兵顺序一致
    return proc;
  }

  /** 顺序执行一条命令，返回其输出与退出码。 */
  async run(command: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<ShellResult> {
    const proc = this.ensure();
    this.buffer = "";
    const re = new RegExp(`${this.marker}(\\d+)${this.marker}`);
    proc.stdin?.write(`${command}\nprintf '\\n${this.marker}%d${this.marker}\\n' "$?"\n`);

    return new Promise<ShellResult>((resolve) => {
      let done = false;
      const finish = (result: ShellResult) => {
        if (done) return;
        done = true;
        this.waiter = undefined;
        this.activeFinish = undefined;
        clearTimeout(timer);
        resolve(result);
      };
      this.activeFinish = finish;
      const timer = setTimeout(() => {
        const partial = this.buffer.replace(re, "").trim();
        this.kill(); // 无法只中断当前命令，重置整个会话
        finish({ output: partial, code: null, timedOut: true });
      }, timeoutMs);
      this.waiter = () => {
        const m = this.buffer.match(re);
        if (!m) return;
        const output = this.buffer.slice(0, m.index).replace(/\n+$/, "");
        finish({ output, code: Number.parseInt(m[1] ?? "0", 10), timedOut: false });
      };
      this.waiter(); // 输出可能已经在缓冲里
    });
  }

  /**
   * 用户中断：杀掉 shell（含进程组里正在跑的命令），并立刻让挂起的 run() 返回，
   * 不必等到超时。否则「停止」按钮要等长命令自然结束才生效。
   */
  interrupt(): void {
    const finish = this.activeFinish;
    const partial = this.buffer.replace(new RegExp(`${this.marker}(\\d+)${this.marker}`), "").trim();
    this.kill();
    if (finish) finish({ output: `${partial}${partial ? "\n" : ""}（命令已被用户中断）`, code: null, timedOut: false });
  }

  kill(): void {
    const p = this.proc;
    this.proc = undefined;
    this.alive = false;
    this.waiter = undefined;
    if (!p) return;
    p.stdout?.removeAllListeners();
    p.stdin?.destroy(); // 关闭 stdin 写端，否则开着的可写管道会让 Node 无法退出
    p.stdout?.destroy();
    killGroup(p);
  }
}

/** 杀掉进程整组（含子进程如 sleep）与本体，双保险，忽略已退出的错误。 */
function killGroup(p: ChildProcess): void {
  if (!p.pid) return;
  try {
    process.kill(-p.pid, "SIGKILL"); // 进程组（detached 下 = 本体+子进程）
  } catch {
    /* 无进程组或已退出 */
  }
  try {
    process.kill(p.pid, "SIGKILL"); // 直杀本体，确保 shell 本身也死
  } catch {
    /* 已退出 */
  }
}

export { killGroup };

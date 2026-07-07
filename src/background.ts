// 后台进程管理：启动长驻进程（如 dev server），累积其输出供增量读取，可随时停止。
// 输出带上限，超出丢弃最旧部分，避免长时间运行内存无限增长。

import { spawn, type ChildProcess } from "node:child_process";
import { killGroup } from "./shell.js";
import { sandboxWrap } from "./sandbox.js";

const MAX_OUTPUT = 512 * 1024; // 每个进程最多保留 512KB 输出

interface BgProc {
  id: string;
  command: string;
  proc: ChildProcess;
  output: string;
  readOffset: number;
  done: boolean;
  code: number | null;
}

export interface BgRead {
  found: boolean;
  command?: string;
  output?: string;
  done?: boolean;
  code?: number | null;
}

function appendCapped(entry: BgProc, chunk: string): void {
  entry.output += chunk;
  if (entry.output.length > MAX_OUTPUT) {
    const drop = entry.output.length - MAX_OUTPUT;
    entry.output = entry.output.slice(drop);
    entry.readOffset = Math.max(0, entry.readOffset - drop);
  }
}

export class BackgroundManager {
  private readonly procs = new Map<string, BgProc>();
  private counter = 0;

  constructor(private readonly sandboxProfile?: string) {}

  /** 启动一个后台进程，返回其 id。 */
  start(command: string, cwd: string): string {
    const id = `bg${++this.counter}`;
    const shell = process.env.SHELL || "/bin/bash";
    const spec = this.sandboxProfile
      ? sandboxWrap(this.sandboxProfile, shell, ["-c", command])
      : { command: shell, args: ["-c", command] };
    const proc = spawn(spec.command, spec.args, { cwd, env: { ...process.env }, detached: true });
    proc.unref();
    const entry: BgProc = { id, command, proc, output: "", readOffset: 0, done: false, code: null };
    proc.stdout?.setEncoding("utf-8");
    proc.stderr?.setEncoding("utf-8");
    proc.stdout?.on("data", (c: string) => appendCapped(entry, c));
    proc.stderr?.on("data", (c: string) => appendCapped(entry, c));
    proc.on("exit", (code) => {
      entry.done = true;
      entry.code = code;
    });
    proc.on("error", (err) => {
      appendCapped(entry, `\n[启动失败] ${err.message}\n`);
      entry.done = true;
      entry.code = null;
    });
    this.procs.set(id, entry);
    return id;
  }

  /** 读取自上次以来的新增输出与状态。 */
  read(id: string): BgRead {
    const e = this.procs.get(id);
    if (!e) return { found: false };
    const chunk = e.output.slice(e.readOffset);
    e.readOffset = e.output.length;
    return { found: true, command: e.command, output: chunk, done: e.done, code: e.code };
  }

  /** 停止指定后台进程。 */
  stop(id: string): boolean {
    const e = this.procs.get(id);
    if (!e) return false;
    e.proc.stdin?.destroy();
    e.proc.stdout?.destroy();
    e.proc.stderr?.destroy();
    killGroup(e.proc);
    return true;
  }

  /** 列出所有后台进程。 */
  list(): Array<{ id: string; command: string; done: boolean; code: number | null }> {
    return [...this.procs.values()].map((e) => ({ id: e.id, command: e.command, done: e.done, code: e.code }));
  }

  /** 只读快照：返回全部输出与状态，不影响增量读取偏移（供界面面板刷新用）。 */
  snapshot(id: string): BgRead {
    const e = this.procs.get(id);
    if (!e) return { found: false };
    return { found: true, command: e.command, output: e.output, done: e.done, code: e.code };
  }

  /** 停止全部（退出时清理）。 */
  stopAll(): void {
    for (const e of this.procs.values()) {
      e.proc.stdin?.destroy();
      e.proc.stdout?.destroy();
      e.proc.stderr?.destroy();
      killGroup(e.proc);
    }
  }
}

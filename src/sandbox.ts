// 沙箱隔离执行（仅 macOS，基于 sandbox-exec/seatbelt）。
// 采用 "workspace-write" 模型：允许读取/联网/运行程序，但文件写入仅限项目目录与临时/缓存目录，
// 从源头挡住对系统其它位置的改动。写坏 profile 会连 shell 输出都挡掉，故需实测校准。

import * as os from "node:os";
import { existsSync, realpathSync } from "node:fs";

const SANDBOX_EXEC = "/usr/bin/sandbox-exec";

/** 当前系统是否支持沙箱。 */
export function isSandboxAvailable(): boolean {
  return process.platform === "darwin" && existsSync(SANDBOX_EXEC);
}

/** 转义 SBPL 字符串字面量里的反斜杠与引号。 */
function esc(p: string): string {
  return p.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function realOrSelf(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

/** 生成 workspace-write 的 seatbelt profile：写入仅限 cwd + 临时/缓存目录。 */
export function buildWorkspaceProfile(cwd: string): string {
  const home = os.homedir();
  const writable = [
    realOrSelf(cwd),
    "/private/tmp",
    "/private/var/folders", // macOS 临时目录（TMPDIR）
    "/private/var/tmp",
    `${home}/.npm`,
    `${home}/.cache`,
    `${home}/Library/Caches`,
  ];
  const subpaths = writable.map((p) => `  (subpath "${esc(p)}")`).join("\n");
  return [
    "(version 1)",
    "(allow default)", // 默认放行（读取、联网、运行程序）
    "(deny file-write*)", // 先禁所有写
    "(allow file-write*", // 再放行工作区与临时/缓存目录
    subpaths,
    ")",
    // 允许写常见字符设备与已打开的管道/描述符，否则连命令输出都会被挡。
    '(allow file-write-data',
    '  (regex #"^/dev/"))',
  ].join("\n");
}

/** 把要 spawn 的 (命令, 参数) 包一层 sandbox-exec。 */
export function sandboxWrap(
  profile: string,
  command: string,
  args: string[],
): { command: string; args: string[] } {
  return { command: SANDBOX_EXEC, args: ["-p", profile, command, ...args] };
}

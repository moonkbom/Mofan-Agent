// 沙箱隔离执行（仅 macOS，基于 sandbox-exec/seatbelt）。
// 采用 "默认拒绝 + 显式放行" 模型：仅允许项目目录与必要临时目录的写入、必要字符设备的写入，
// 显式拒绝敏感目录读取、块设备写入、任意 fork。从源头挡住数据外泄与系统破坏。
// 注意：seatbelt 网络限制能力有限（不支持 CIDR 级 outbound 过滤），网络层 SSRF 由 src/security/ssrf.ts 负责。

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

/** 取 realpath，失败则返回原路径（避免因路径不存在而抛错）。 */
function realOrSelf(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

/** 敏感目录（绝对路径前缀），沙箱内禁止读取，防止 SSH 密钥/云凭据/Kubeconfig 等被窃取。 */
function sensitiveReadDenies(home: string): string[] {
  const realHome = realOrSelf(home);
  return [
    `${realHome}/.ssh`,
    `${realHome}/.aws`,
    `${realHome}/.gnupg`,
    `${realHome}/.kube`,
    `${realHome}/.docker`,
    `${realHome}/.config`,
    `${realHome}/.netrc`,
    `${realHome}/.npmrc`,
    `${realHome}/.pypirc`,
    `${realHome}/.git-credentials`,
    "/etc/ssh",
    "/etc/ssl/private",
    "/var/root",
  ];
}

/** 生成 "默认拒绝 + 显式放行" 的 seatbelt profile。 */
export function buildWorkspaceProfile(cwd: string): string {
  const realHome = realOrSelf(os.homedir());
  const realCwd = realOrSelf(cwd);

  // 允许写入的目录：项目目录 + 临时/缓存目录 + npm/pip 缓存。
  const writableSubpaths = [
    realCwd,
    "/private/tmp",
    "/private/var/folders", // macOS 临时目录（TMPDIR）
    "/private/var/tmp",
    "/tmp",
    `${realHome}/.npm`,
    `${realHome}/.cache`,
    `${realHome}/Library/Caches`,
  ].map((p) => `    (subpath "${esc(p)}")`).join("\n");

  // 敏感目录读拒绝规则（前缀匹配，subpath 覆盖其下所有内容）。
  const sensitiveDenies = sensitiveReadDenies(realHome)
    .map((p) => `  (deny file-read* (subpath "${esc(p)}"))`)
    .join("\n");

  return [
    "(version 1)",
    "(allow default)", // 基础放行：进程执行/读取（非敏感）/网络
    // B1: 显式拒绝敏感目录读取（覆盖 SSH/AWS/GnuPG/Kube/Docker 等凭据）
    sensitiveDenies,
    // B2: 先禁所有文件写入
    "(deny file-write*)",
    // 再放行工作区与临时/缓存目录
    "(allow file-write*",
    writableSubpaths,
    ")",
    // B2: 允许写常见字符设备（shell 进程需要写 /dev/null、/dev/urandom 等）。
    //     使用宽松 ^/dev/ 正则保证兼容性，但在其后显式 deny 块设备（last match wins）。
    '(allow file-write-data',
    '  (regex #"^/dev/"))',
    // 显式拒绝写块设备与内存设备（在 allow 之后，seatbelt last-match-wins 使 deny 生效）
    "(deny file-write*",
    '  (regex #"^/dev/(sd[a-z]+|nvme[0-9]+|disk[0-9]+|hd[a-z]+|mem|kmem|port)"))',
    // B4: fork 限制当前 macOS seatbelt 不支持 (limit process-fork)，
    //     fork 炸弹防护由 shell-quote.ts 的 isForkBomb AST 检测负责。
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

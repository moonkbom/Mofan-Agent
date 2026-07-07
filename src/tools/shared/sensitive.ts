// 敏感文件检测：扫描暂存区是否含疑似密钥/凭证文件，防止误提交。
// 供 git/gitCommit 复用。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CMD_TIMEOUT_MS, CMD_MAX_BUFFER } from "./constants.js";

const execFileAsync = promisify(execFile);

/** 疑似密钥/凭证文件名模式，命中则拒绝提交（防止误入库）。 */
export const SENSITIVE_FILE_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /(^|\/)\.env(\.|$)/i, reason: "环境变量文件" },
  { pattern: /(^|\/)credentials\.json$/i, reason: "凭证文件" },
  { pattern: /\.pem$/i, reason: "PEM 私钥" },
  { pattern: /\.key$/i, reason: "私钥文件" },
  { pattern: /(^|\/)(id_rsa|id_ed25519|id_ecdsa|id_dsa)$/i, reason: "SSH 私钥" },
  { pattern: /(^|\/)\.npmrc$/i, reason: "npm 凭证" },
  { pattern: /(^|\/)\.pypirc$/i, reason: "PyPI 凭证" },
  { pattern: /(^|\/)\.aws\/credentials$/i, reason: "AWS 凭证" },
  { pattern: /(^|\/)\.git-credentials$/i, reason: "git 凭证" },
  { pattern: /\.p12$/i, reason: "PKCS12 证书" },
];

/** 扫描暂存区是否有疑似密钥/凭证文件，返回命中的文件路径列表。 */
export async function findSensitiveStagedFiles(cwd: string): Promise<string[]> {
  const { stdout } = await execFileAsync("git", ["diff", "--cached", "--name-only"], {
    cwd,
    timeout: CMD_TIMEOUT_MS,
    maxBuffer: CMD_MAX_BUFFER,
  });
  const files = stdout
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const flagged: string[] = [];
  for (const f of files) {
    if (SENSITIVE_FILE_PATTERNS.some(({ pattern }) => pattern.test(f))) {
      flagged.push(f);
    }
  }
  return flagged;
}

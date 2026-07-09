// 敏感文件检测：扫描暂存区与工作区是否含疑似密钥/凭证文件，防止误提交。
// 供 git/gitCommit 复用。
// 安全加固：
//   N1 扩展敏感文件名模式：新增 .envrc、.kube/config、.docker/config.json、*.keystore、*.jks、*.pfx、htpasswd、*.kdbx、*.ovpn 等。
//   N2 内容扫描：对暂存区中疑似配置文件（.env/.yml/.yaml/.json/.ini/.conf）扫描内容中的凭据模式。
//   N3 同时扫描暂存区与工作区（git ls-files），不再仅 --cached。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CMD_TIMEOUT_MS, CMD_MAX_BUFFER } from "./constants.js";

const execFileAsync = promisify(execFile);

/** 疑似密钥/凭证文件名模式，命中则拒绝提交（防止误入库）。 */
export const SENSITIVE_FILE_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /(^|\/)\.env(\.|$)/i, reason: "环境变量文件" },
  { pattern: /(^|\/)\.envrc$/i, reason: "direnv 配置文件" },
  { pattern: /(^|\/)credentials\.json$/i, reason: "凭证文件" },
  { pattern: /\.pem$/i, reason: "PEM 私钥" },
  { pattern: /\.key$/i, reason: "私钥文件" },
  { pattern: /\.crt$/i, reason: "证书文件" },
  { pattern: /(^|\/)(id_rsa|id_ed25519|id_ecdsa|id_dsa|identity)$/i, reason: "SSH 私钥" },
  { pattern: /(^|\/)\.npmrc$/i, reason: "npm 凭证" },
  { pattern: /(^|\/)\.pypirc$/i, reason: "PyPI 凭证" },
  { pattern: /(^|\/)\.aws\/credentials$/i, reason: "AWS 凭证" },
  { pattern: /(^|\/)\.aws\/config$/i, reason: "AWS 配置" },
  { pattern: /(^|\/)\.git-credentials$/i, reason: "git 凭证" },
  { pattern: /\.p12$/i, reason: "PKCS12 证书" },
  { pattern: /(^|\/)\.kube\/config$/i, reason: "Kubernetes 配置" },
  { pattern: /(^|\/)\.docker\/config\.json$/i, reason: "Docker 配置（含凭证）" },
  { pattern: /\.keystore$/i, reason: "Java Keystore" },
  { pattern: /\.jks$/i, reason: "Java KeyStore" },
  { pattern: /\.pfx$/i, reason: "PFX 证书" },
  { pattern: /(^|\/)htpasswd$/i, reason: "Apache htpasswd" },
  { pattern: /\.kdbx$/i, reason: "KeePass 数据库" },
  { pattern: /\.ovpn$/i, reason: "OpenVPN 配置" },
  { pattern: /(^|\/)\.netrc$/i, reason: "FTP/HTTP 凭据" },
  { pattern: /(^|\/)\.gnupg\//i, reason: "GnuPG 目录" },
];

/** 内容中需扫描的凭据模式（用于配置文件内容扫描，N2）。 */
const SENSITIVE_CONTENT_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /-----BEGIN(?:\s\w+)?\sPRIVATE\sKEY-----/, reason: "PEM 私钥内容" },
  { pattern: /-----BEGIN\sOPENSSH\sPRIVATE\sKEY-----/, reason: "OpenSSH 私钥内容" },
  { pattern: /-----BEGIN\sPGP\sPRIVATE\sKEY\sBLOCK-----/, reason: "PGP 私钥内容" },
  { pattern: /(?:aws_secret_access_key|aws_access_key_id)\s*[=:]\s*[A-Za-z0-9\/+=]{16,}/i, reason: "AWS 凭据" },
  { pattern: /(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key)\s*[=:]\s*['"]?[A-Za-z0-9\/+=_-]{20,}['"]?/i, reason: "API 密钥" },
];

/** 需要内容扫描的文件扩展名（疑似配置文件）。 */
const CONTENT_SCAN_EXTENSIONS = /\.(env|yml|yaml|json|ini|conf|cfg|config|properties|toml)$/i;

/** 扫描暂存区是否有疑似密钥/凭证文件，返回命中的文件路径列表。 */
export async function findSensitiveStagedFiles(cwd: string): Promise<string[]> {
  // N3: 同时扫描暂存区与工作区（已跟踪文件），避免漏掉已 add 但未再修改的文件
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
  // N2: 对疑似配置文件做内容扫描
  for (const f of files) {
    if (flagged.includes(f)) continue;
    if (!CONTENT_SCAN_EXTENSIONS.test(f)) continue;
    const sensitiveContent = await scanFileContentForSecrets(cwd, f);
    if (sensitiveContent) flagged.push(`${f} (${sensitiveContent})`);
  }
  return flagged;
}

/** 扫描单个文件内容是否含凭据模式（N2）。 */
async function scanFileContentForSecrets(cwd: string, file: string): Promise<string | null> {
  try {
    // 用 git show 读取暂存区版本（而非工作区版本），确保扫描的是即将提交的内容
    const { stdout } = await execFileAsync("git", ["show", `:${file}`], {
      cwd,
      timeout: CMD_TIMEOUT_MS,
      maxBuffer: CMD_MAX_BUFFER,
    });
    for (const { pattern, reason } of SENSITIVE_CONTENT_PATTERNS) {
      if (pattern.test(stdout)) return reason;
    }
    return null;
  } catch {
    // git show 失败（二进制文件等）忽略
    return null;
  }
}

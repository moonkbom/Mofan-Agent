// 危险命令检测：AST 级分析（主）+ 正则黑名单（补充）。
// S1-4 升级：用 shell-quote AST 解析替代纯正则，识别管道执行远程脚本、
// 命令链中的 sudo、rm -rf 根目录等结构，显著降低绕过风险。
// 供 shell/executeCommand、bg/bgStart 复用。

import { findDangerousByAst } from "../../security/shell-quote.js";

/**
 * 危险命令正则黑名单（补充层）。
 * AST 分析覆盖不到的边缘情况（如变形写法）仍由正则兜底。
 */
export const DANGEROUS_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /\brm\s+-[rfRF]*r?f?\s+(\/|~|\$HOME|\*|\.\s*$)/, reason: "递归删除根/家目录/通配" },
  { pattern: /\brm\s+-rf?\s+\/\s/, reason: "递归删除绝对路径" },
  { pattern: /\bsudo\b/, reason: "提权命令" },
  { pattern: /\bmkfs\b/, reason: "格式化文件系统" },
  { pattern: /\bdd\b[^|]*\bof=\/dev\//, reason: "裸写块设备" },
  { pattern: /:\s*\(\s*\)\s*\{\s*:\|/, reason: "fork 炸弹" },
  { pattern: /\b(curl|wget)\b[^|]*\|\s*(sh|bash|zsh)\b/, reason: "管道执行远程脚本" },
  { pattern: />\s*\/dev\/(sd|nvme|disk)/, reason: "覆写块设备" },
  { pattern: /\bchmod\s+-R\s+777\b/, reason: "递归 777" },
  { pattern: /\bgit\s+push\s+.*--force\b/, reason: "强推覆盖远端" },
  { pattern: /\b(npm\s+publish|yarn\s+publish)\b/, reason: "发布包到仓库" },
];

/** 正则黑名单检查：命中返回原因，否则返回 null。 */
export function findDangerousByRegex(command: string): string | null {
  for (const { pattern, reason } of DANGEROUS_PATTERNS) {
    if (pattern.test(command)) {
      return reason;
    }
  }
  return null;
}

/**
 * 危险命令检测：先走 AST 分析（主），再走正则黑名单（补充）。
 * 两层任一命中即拒绝，最大化拦截率。
 */
export function findDangerous(command: string): string | null {
  // 第一层：AST 级分析（识别结构化危险，难以绕过）
  const astDanger = findDangerousByAst(command);
  if (astDanger) return astDanger;
  // 第二层：正则黑名单（兜底，覆盖 AST 未识别的变形写法）
  return findDangerousByRegex(command);
}

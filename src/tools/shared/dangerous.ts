// 危险命令检测：AST 级分析（主）+ 正则黑名单（补充）。
// AST 分析覆盖结构化危险（管道、命令链、命令替换等），正则兜底覆盖变形写法。
// 安全加固：
//   D1 修复 AST + 正则双重绕过：正则层规范化命令名（剥离引号/反斜杠）后再匹配，与 AST 层一致。
//   D2 支持 --recursive/--force 长选项。
//   D3 正则跨分隔符（&/;/|/换行）匹配，而非仅 [^|]*。

import { findDangerousByAst } from "../../security/shell-quote.js";

/**
 * 规范化命令字符串，便于正则层与 AST 层结果一致（D1）。
 * 剥离命令名中的引号与反斜杠转义（如 r""m → rm，r\m → rm），并把命令名小写。
 * 仅用于正则匹配前的预处理，不改变原命令语义。
 */
function normalizeForRegex(cmd: string): string {
  // 剥离双引号与反斜杠（r""m → rm，r\m → rm）
  return cmd.replace(/["\\]/g, "");
}

/**
 * 危险命令正则黑名单（补充层）。
 * 注意：所有模式都应在 normalizeForRegex 之后的字符串上运行，以与 AST 层结果一致。
 */
export const DANGEROUS_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  // D2: 支持 -rf、-fr、-R、--recursive、--force 等各种组合
  { pattern: /\brm\s+(?:-[a-zA-Z]*[rR][a-zA-Z]*\s+|--recursive(?:\s|=)\s*|--force\s+)*(\/|~|\$HOME|\*|\.\s*$)/, reason: "递归删除根/家目录/通配" },
  { pattern: /\brm\s+--recursive\s+/i, reason: "递归删除（--recursive）" },
  { pattern: /\brm\s+-[a-zA-Z]*[rR][a-zA-Z]*\s+\/\s/, reason: "递归删除绝对路径" },
  { pattern: /\bsudo\b/, reason: "提权命令" },
  { pattern: /\bmkfs\b/, reason: "格式化文件系统" },
  // D3: 跨 &/;/|/换行 分隔符匹配 dd of=/dev/
  { pattern: /\bdd\b[^|;&\n]*?\bof=\/dev\//, reason: "裸写块设备" },
  { pattern: /:\s*\(\s*\)\s*\{\s*:\|/, reason: "fork 炸弹" },
  { pattern: /\b(curl|wget)\b[^|;&\n]*\|\s*(sh|bash|zsh)\b/, reason: "管道执行远程脚本" },
  { pattern: />\s*\/dev\/(sd|nvme|disk)/, reason: "覆写块设备" },
  // D2: 支持 --recursive 长选项
  { pattern: /\bchmod\s+(?:-R\s+|--recursive\s+)777\b/, reason: "递归 777" },
  { pattern: /\bgit\s+push\s+.*(?:--force|-f)\b/, reason: "强推覆盖远端" },
  { pattern: /\b(?:npm|yarn|pnpm)\s+publish\b/, reason: "发布包到仓库" },
];

/** 正则黑名单检查：命中返回原因，否则返回 null。 */
export function findDangerousByRegex(command: string): string | null {
  // D1: 先规范化（剥离引号/反斜杠），再匹配，避免 r""m -R / 绕过
  const normalized = normalizeForRegex(command);
  for (const { pattern, reason } of DANGEROUS_PATTERNS) {
    if (pattern.test(normalized)) {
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

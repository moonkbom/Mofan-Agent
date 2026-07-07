// 工具共享常量：跨工具复用的阈值、超时、目录黑名单等。
// 集中定义避免散落各处，便于统一调整。

/** 抓取网页/搜索时使用的 User-Agent，避免被简单拦截。 */
export const WEB_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36";

/** 单次读取文件的上限（1MB），避免吞掉超大文件。 */
export const READ_MAX_BYTES = 1024 * 1024;

/** 单条命令最长执行时间（30s），超时则终止。 */
export const CMD_TIMEOUT_MS = 30_000;

/** 命令输出上限（1MB），超出会抛错。 */
export const CMD_MAX_BUFFER = 1024 * 1024;

/** 搜索/遍历时跳过的目录，避免把 node_modules / .git 等噪音扫进来。 */
export const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".next",
  ".cache",
  "coverage",
]);

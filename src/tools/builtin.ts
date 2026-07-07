// 内置工具聚合入口：re-export 所有工具与共享纯函数，保持向后兼容。
// 工具按类别拆分到子目录，调用方（registry/runtime/agents/tests）无需改动。
//
// 目录结构：
//   shared/  — 跨工具复用的纯函数与常量
//   files/   — 文件操作类（read/write/edit/multiEdit/applyPatch/editNotebook/listFiles）
//   search/  — 搜索类（grep/glob）
//   shell/   — 命令执行类（executeCommand）
//   bg/      — 后台进程类（bgStart/bgOutput/bgStop/bgList）
//   web/     — 网络类（webSearch/webFetch）
//   git/     — Git 类（gitInfo/gitCommit/gitBranch/createPR）
//   meta/    — 元工具类（remember/updatePlan/delegate/delegateMany）

// ---- 共享纯函数（供 tests 与内部复用）----
export { applyEdit, parseEdits, buildSimpleDiff } from "./shared/edit.js";
export { isInsideDir, fileExists, collectFiles } from "./shared/fs-utils.js";
export { globToRegExp, hasRipgrep } from "./shared/glob.js";
export { stripTags, htmlToText, decodeDuckUrl, parseDuckResults } from "./shared/html.js";
export { findDangerous, DANGEROUS_PATTERNS } from "./shared/dangerous.js";
export { findSensitiveStagedFiles, SENSITIVE_FILE_PATTERNS } from "./shared/sensitive.js";
export { validateArgs } from "./shared/validate.js";
export {
  WEB_UA,
  READ_MAX_BYTES,
  CMD_TIMEOUT_MS,
  CMD_MAX_BUFFER,
  IGNORED_DIRS,
} from "./shared/constants.js";

// ---- 文件操作类工具 ----
export { readFileTool } from "./files/readFile.js";
export { writeFileTool } from "./files/writeFile.js";
export { editFileTool } from "./files/editFile.js";
export { multiEditTool } from "./files/multiEdit.js";
export { applyPatchTool } from "./files/applyPatch.js";
export { editNotebookTool } from "./files/editNotebook.js";
export { listFilesTool } from "./files/listFiles.js";

// ---- 搜索类工具 ----
export { grepTool } from "./search/grep.js";
export { globTool } from "./search/glob.js";

// ---- 命令执行类工具 ----
export { executeCommandTool } from "./shell/executeCommand.js";

// ---- 后台进程类工具 ----
export { bgStartTool } from "./bg/bgStart.js";
export { bgOutputTool } from "./bg/bgOutput.js";
export { bgStopTool } from "./bg/bgStop.js";
export { bgListTool } from "./bg/bgList.js";

// ---- 网络类工具 ----
export { webSearchTool } from "./web/webSearch.js";
export { webFetchTool } from "./web/webFetch.js";

// ---- Git 类工具 ----
export { gitInfoTool } from "./git/gitInfo.js";
export { gitCommitTool } from "./git/gitCommit.js";
export { gitBranchTool } from "./git/gitBranch.js";
export { createPRTool } from "./git/createPR.js";

// ---- 元工具类 ----
export { rememberTool } from "./meta/remember.js";
export { updatePlanTool } from "./meta/updatePlan.js";
export { delegateTool } from "./meta/delegate.js";
export { delegateManyTool } from "./meta/delegateMany.js";

// ---- 工具集合 ----
import type { Tool } from "./types.js";
import { readFileTool } from "./files/readFile.js";
import { writeFileTool } from "./files/writeFile.js";
import { editFileTool } from "./files/editFile.js";
import { multiEditTool } from "./files/multiEdit.js";
import { applyPatchTool } from "./files/applyPatch.js";
import { editNotebookTool } from "./files/editNotebook.js";
import { listFilesTool } from "./files/listFiles.js";
import { grepTool } from "./search/grep.js";
import { globTool } from "./search/glob.js";
import { executeCommandTool } from "./shell/executeCommand.js";
import { bgStartTool } from "./bg/bgStart.js";
import { bgOutputTool } from "./bg/bgOutput.js";
import { bgStopTool } from "./bg/bgStop.js";
import { bgListTool } from "./bg/bgList.js";
import { webSearchTool } from "./web/webSearch.js";
import { webFetchTool } from "./web/webFetch.js";
import { gitInfoTool } from "./git/gitInfo.js";
import { gitCommitTool } from "./git/gitCommit.js";
import { gitBranchTool } from "./git/gitBranch.js";
import { createPRTool } from "./git/createPR.js";
import { rememberTool } from "./meta/remember.js";
import { updatePlanTool } from "./meta/updatePlan.js";
import { delegateTool } from "./meta/delegate.js";
import { delegateManyTool } from "./meta/delegateMany.js";

/** 只读工具子集：给子 Agent 使用，杜绝改动文件/执行命令/递归派生。 */
export const readOnlyTools: Tool[] = [
  readFileTool,
  listFilesTool,
  grepTool,
  globTool,
  gitInfoTool,
  webSearchTool,
  webFetchTool,
];

/** 内置工具集合，registry 会逐个注册。 */
export const builtinTools: Tool[] = [
  readFileTool,
  writeFileTool,
  editFileTool,
  multiEditTool,
  applyPatchTool,
  editNotebookTool,
  listFilesTool,
  grepTool,
  globTool,
  gitInfoTool,
  gitCommitTool,
  gitBranchTool,
  createPRTool,
  webSearchTool,
  webFetchTool,
  executeCommandTool,
  bgStartTool,
  bgOutputTool,
  bgStopTool,
  bgListTool,
  updatePlanTool,
  delegateTool,
  delegateManyTool,
  rememberTool,
];

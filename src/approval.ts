// 执行前确认：渲染改动预览并读取用户 y/N。REPL 与单次问答模式共用。
// 复用调用方的 readline，临时 resume/pause，确保只在此刻接收这一行输入。

import type * as readline from "node:readline";
import type { ApprovalRequest } from "./agent.js";
import { color } from "./logger.js";
import { colorizeDiff } from "./render.js";

/** 渲染确认请求并读取用户输入，返回是否允许（默认 N）。 */
export function promptApproval(
  rl: readline.Interface,
  req: ApprovalRequest,
): Promise<boolean> {
  process.stderr.write(`\n${color.yellow("⚠ 需要确认：")}${color.bold(req.title)}\n`);
  if (req.detail.length > 0) {
    const body = colorizeDiff(req.detail)
      .split("\n")
      .map((l) => `    ${l}`)
      .join("\n");
    process.stderr.write(`${body}\n`);
  }
  return new Promise((resolve) => {
    rl.resume();
    rl.question(color.yellow("允许执行？[y/N] "), (ans) => {
      rl.pause();
      resolve(/^\s*y(es)?\s*$/i.test(ans));
    });
  });
}

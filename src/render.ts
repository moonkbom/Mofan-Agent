// 事件渲染器：把 Agent 事件流统一渲染为终端输出。
// 思考过程与流式正文写到 stderr，最终文本在被管道重定向时才写到 stdout，便于 `agent "..." | 下游` 组合。

import type { AgentEvent } from "./agent.js";
import { color, logger } from "./logger.js";

// 流式输出没有自带换行，midLine 记录当前是否停在半行上，遇到其它事件先补一个换行。
let midLine = false;
function flush(): void {
  if (midLine) {
    process.stderr.write("\n");
    midLine = false;
  }
}

// "思考中"转圈：仅 TTY 下显示，等待模型输出期间给出反馈；任何新事件到来即清除。
const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
let spinnerTimer: ReturnType<typeof setInterval> | null = null;
function startSpinner(label: string): void {
  if (!process.stderr.isTTY || spinnerTimer) return;
  let i = 0;
  spinnerTimer = setInterval(() => {
    process.stderr.write(`\r${color.cyan(SPINNER_FRAMES[i++ % SPINNER_FRAMES.length]!)} ${color.gray(label)}`);
  }, 80);
}
function stopSpinner(): void {
  if (spinnerTimer) {
    clearInterval(spinnerTimer);
    spinnerTimer = null;
    process.stderr.write("\r\x1b[K"); // 回到行首并清除本行
  }
}

/** 给 +/- 开头的 diff 行上色，便于一眼看出增删。其它行原样返回。 */
export function colorizeDiff(text: string): string {
  return text
    .split("\n")
    .map((l) => {
      if (l.startsWith("+")) return color.green(l);
      if (l.startsWith("-")) return color.red(l);
      return l;
    })
    .join("\n");
}

/** 渲染单个 Agent 事件。 */
export function renderEvent(event: AgentEvent): void {
  // 任何新事件先停掉转圈动画（若在转）。
  stopSpinner();
  switch (event.type) {
    case "text_delta":
      // 流式正文实时打到 stderr，营造打字机效果。
      process.stderr.write(event.text);
      midLine = true;
      break;

    case "loop":
      flush();
      process.stderr.write(
        `\n${color.gray(`── 思考循环 第 ${event.index}/${event.max} 轮 ──`)}\n`,
      );
      startSpinner("思考中…"); // 等待模型这一轮的输出
      break;

    case "tool_call": {
      flush();
      const argsStr =
        Object.keys(event.args).length > 0 ? JSON.stringify(event.args) : "{}";
      process.stderr.write(
        `${color.cyan(`🔧 ${event.name}`)} ${color.gray(argsStr)}\n`,
      );
      break;
    }

    case "tool_result": {
      flush();
      const tag = event.ok ? color.green("✔") : color.red("✖");
      const indented = colorizeDiff(event.output)
        .split("\n")
        .map((l) => `    ${l}`)
        .join("\n");
      process.stderr.write(`${tag} ${color.gray(event.name)}\n${indented}\n`);
      break;
    }

    case "text":
      flush();
      // TTY 下正文已在流式阶段实时显示，无需重复；被管道重定向时才写 stdout 供下游使用。
      if (!process.stdout.isTTY) {
        process.stdout.write(`${event.text}\n`);
      }
      break;

    case "notice":
      // 非流式的系统提示（如未返回内容/达到循环上限），始终写到 stderr。
      flush();
      process.stderr.write(`${color.gray(event.text)}\n`);
      break;

    case "finish":
      flush();
      if (event.reason === "final") {
        // 非 STOP 的 finishReason（如 MAX_TOKENS/SAFETY/RECITATION）提示用户结束原因
        const fr = event.finishReason && event.finishReason !== "STOP" ? `，finishReason=${event.finishReason}` : "";
        process.stderr.write(color.gray(`（完成，共 ${event.loops} 轮${fr}）\n`));
      } else if (event.reason === "aborted") {
        process.stderr.write(color.gray("（已中断）\n"));
      } else if (event.reason === "max_loops") {
        logger.warn(`已达最大循环数 ${event.loops}，任务可能未完成。`);
      } else if (event.reason === "error") {
        logger.error(`生成失败：${event.error ?? "未知错误"}`);
      }
      break;
  }
}

// editFile 工具：对已存在文件做精确文本替换（外科手术式改动）。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "../types.js";
import { isInsideDir } from "../shared/fs-utils.js";
import { buildSimpleDiff } from "../shared/edit.js";

/** 对已存在文件做精确文本替换（外科手术式改动）。 */
export const editFileTool: Tool = {
  name: "editFile",
  description:
    "对已存在文件做精确文本替换：把 oldString 替换为 newString。oldString 必须与文件内容逐字匹配（含缩进与换行），且默认要求在文件中唯一出现——请提供足够上下文保证唯一。设 replaceAll=true 可替换全部匹配。注意 oldString 不要包含 readFile 输出的行号前缀。",
  parameters: {
    type: "OBJECT",
    properties: {
      path: { type: "STRING", description: "文件路径" },
      oldString: { type: "STRING", description: "要被替换的原文（逐字匹配，含缩进与换行）" },
      newString: { type: "STRING", description: "替换后的新内容" },
      replaceAll: {
        type: "BOOLEAN",
        description: "是否替换所有匹配，默认 false（此时要求唯一匹配）",
      },
    },
    required: ["path", "oldString", "newString"],
  },
  async execute(args, ctx) {
    const rawPath = args.path;
    const oldString = args.oldString;
    const newString = args.newString;
    if (typeof rawPath !== "string" || rawPath.length === 0) {
      return { ok: false, output: "参数 path 必须为非空字符串" };
    }
    if (typeof oldString !== "string" || oldString.length === 0) {
      return { ok: false, output: "参数 oldString 必须为非空字符串" };
    }
    if (typeof newString !== "string") {
      return { ok: false, output: "参数 newString 必须为字符串" };
    }
    if (oldString === newString) {
      return { ok: false, output: "oldString 与 newString 相同，无需替换" };
    }
    const target = path.resolve(ctx.cwd, rawPath);
    if (ctx.confineWrites && !isInsideDir(target, ctx.cwd)) {
      return { ok: false, output: `沙箱模式下不允许写工作区外的文件：${target}` };
    }
    let content: string;
    try {
      const stat = await fs.stat(target);
      if (!stat.isFile()) {
        return { ok: false, output: `路径不是文件：${target}` };
      }
      content = await fs.readFile(target, "utf-8");
    } catch (err) {
      return {
        ok: false,
        output: `读取失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
    // 用字符串字面量计数出现次数（非正则），避免特殊字符干扰。
    let count = 0;
    let idx = content.indexOf(oldString);
    while (idx !== -1) {
      count++;
      idx = content.indexOf(oldString, idx + oldString.length);
    }
    if (count === 0) {
      return {
        ok: false,
        output: "未找到匹配的 oldString，请先用 readFile 确认原文（空格、缩进、换行需逐字一致）。",
      };
    }
    const replaceAll = args.replaceAll === true;
    if (count > 1 && !replaceAll) {
      return {
        ok: false,
        output: `oldString 在文件中出现 ${count} 次，无法唯一定位。请在 oldString 中包含更多上下文，或设 replaceAll=true 替换全部。`,
      };
    }
    const updated = replaceAll
      ? content.split(oldString).join(newString)
      : content.replace(oldString, newString);
    try {
      await ctx.tracker?.snapshot(target); // 落盘前记录旧状态，支持 /undo
      await fs.writeFile(target, updated, "utf-8");
    } catch (err) {
      return {
        ok: false,
        output: `写入失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
    return {
      ok: true,
      output: `已在 ${target} 完成 ${count} 处替换：\n${buildSimpleDiff(oldString, newString)}`,
    };
  },
};

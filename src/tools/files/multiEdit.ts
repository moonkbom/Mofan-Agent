// multiEdit 工具：在单个文件里一次做多处精确替换（原子：全部成功才落盘）。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "../types.js";
import { isInsideDir } from "../shared/fs-utils.js";
import { applyEdit, parseEdits } from "../shared/edit.js";

/** 在单个文件里一次做多处精确替换（原子：全部成功才落盘）。 */
export const multiEditTool: Tool = {
  name: "multiEdit",
  description:
    "在一个文件里按顺序做多处精确替换，原子生效（任一处失败则整体不改）。每处规则同 editFile：oldString 需逐字匹配且默认唯一。适合一次完成一个文件里的成套修改。",
  parameters: {
    type: "OBJECT",
    properties: {
      path: { type: "STRING", description: "文件路径" },
      edits: {
        type: "ARRAY",
        description: "按顺序应用的多处替换",
        items: {
          type: "OBJECT",
          properties: {
            oldString: { type: "STRING", description: "要替换的原文（逐字匹配，含缩进换行）" },
            newString: { type: "STRING", description: "替换后的新内容" },
            replaceAll: { type: "BOOLEAN", description: "是否替换全部匹配，默认 false（要求唯一）" },
          },
          required: ["oldString", "newString"],
        },
      },
    },
    required: ["path", "edits"],
  },
  async execute(args, ctx) {
    const rawPath = args.path;
    if (typeof rawPath !== "string" || rawPath.length === 0) {
      return { ok: false, output: "参数 path 必须为非空字符串" };
    }
    const edits = parseEdits(args.edits);
    if (!edits || edits.length === 0) {
      return { ok: false, output: "参数 edits 必须为非空数组，每项含 oldString/newString" };
    }
    const target = path.resolve(ctx.cwd, rawPath);
    if (ctx.confineWrites && !isInsideDir(target, ctx.cwd)) {
      return { ok: false, output: `沙箱模式下不允许写工作区外的文件：${target}` };
    }
    let working: string;
    try {
      const stat = await fs.stat(target);
      if (!stat.isFile()) return { ok: false, output: `路径不是文件：${target}` };
      working = await fs.readFile(target, "utf-8");
    } catch (err) {
      return { ok: false, output: `读取失败：${err instanceof Error ? err.message : String(err)}` };
    }
    for (let i = 0; i < edits.length; i++) {
      const e = edits[i]!;
      const res = applyEdit(working, e.oldString, e.newString, e.replaceAll);
      if (!res.ok) {
        return { ok: false, output: `第 ${i + 1} 处替换失败：${res.error}（文件未改动）` };
      }
      working = res.content;
    }
    try {
      await ctx.tracker?.snapshot(target);
      await fs.writeFile(target, working, "utf-8");
    } catch (err) {
      return { ok: false, output: `写入失败：${err instanceof Error ? err.message : String(err)}` };
    }
    return { ok: true, output: `已在 ${target} 应用 ${edits.length} 处替换。` };
  },
};

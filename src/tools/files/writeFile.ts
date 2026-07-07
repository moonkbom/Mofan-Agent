// writeFile 工具：写入文件（整体覆盖/新建），自动创建父目录。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "../types.js";
import { isInsideDir } from "../shared/fs-utils.js";

/** 写入文件（整体覆盖/新建），自动创建父目录。 */
export const writeFileTool: Tool = {
  name: "writeFile",
  description:
    "将文本内容写入指定路径，若父目录不存在则自动创建，已存在则整体覆盖。仅用于新建文件或整体重写；改动已有文件的局部内容请优先用 editFile。",
  parameters: {
    type: "OBJECT",
    properties: {
      path: { type: "STRING", description: "文件路径" },
      content: { type: "STRING", description: "要写入的完整文本内容" },
    },
    required: ["path", "content"],
  },
  async execute(args, ctx) {
    const rawPath = args.path;
    const content = args.content;
    if (typeof rawPath !== "string" || rawPath.length === 0) {
      return { ok: false, output: "参数 path 必须为非空字符串" };
    }
    if (typeof content !== "string") {
      return { ok: false, output: "参数 content 必须为字符串" };
    }
    const target = path.resolve(ctx.cwd, rawPath);
    if (ctx.confineWrites && !isInsideDir(target, ctx.cwd)) {
      return { ok: false, output: `沙箱模式下不允许写工作区外的文件：${target}` };
    }
    try {
      await ctx.tracker?.snapshot(target); // 落盘前记录旧状态，支持 /undo
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, content, "utf-8");
      return { ok: true, output: `已写入 ${content.length} 字节到 ${target}` };
    } catch (err) {
      return {
        ok: false,
        output: `写入失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

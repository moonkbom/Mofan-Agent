// listFiles 工具：列出目录下的条目。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "../types.js";

/** 列出目录下的条目。 */
export const listFilesTool: Tool = {
  name: "listFiles",
  description: "列出指定目录下的文件与子目录名。省略 dir 时列出工作目录。",
  parameters: {
    type: "OBJECT",
    properties: {
      dir: { type: "STRING", description: "目录路径，默认为工作目录" },
    },
    required: [],
  },
  async execute(args, ctx) {
    const dir = typeof args.dir === "string" && args.dir.length > 0 ? args.dir : ".";
    const target = path.resolve(ctx.cwd, dir);
    try {
      const stat = await fs.stat(target);
      if (!stat.isDirectory()) {
        return { ok: false, output: `路径不是目录：${target}` };
      }
      const entries = await fs.readdir(target, { withFileTypes: true });
      if (entries.length === 0) {
        return { ok: true, output: "(空目录)" };
      }
      const lines = entries.map((e) => {
        const type = e.isDirectory() ? "D" : e.isFile() ? "F" : "?";
        return `[${type}] ${e.name}`;
      });
      return { ok: true, output: lines.join("\n") };
    } catch (err) {
      return {
        ok: false,
        output: `列目录失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

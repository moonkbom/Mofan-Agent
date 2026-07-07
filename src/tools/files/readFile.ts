// readFile 工具：读取文件文本内容，输出带行号，支持 offset/limit 分段读取大文件。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "../types.js";
import { READ_MAX_BYTES } from "../shared/constants.js";

/** 读取文件内容，输出带行号，支持 offset/limit 分段。 */
export const readFileTool: Tool = {
  name: "readFile",
  description:
    "读取文件文本内容，输出每行带行号（形如「     1\\t内容」）。可选 offset（起始行，从 1 计）与 limit（最多行数）分段读取大文件。注意：行号只是辅助显示，调用 editFile 时 oldString 不要包含行号前缀。",
  parameters: {
    type: "OBJECT",
    properties: {
      path: { type: "STRING", description: "文件路径（相对路径基于工作目录）" },
      offset: { type: "INTEGER", description: "起始行号（从 1 开始），默认 1" },
      limit: { type: "INTEGER", description: "最多读取的行数，省略则读到文件末尾" },
    },
    required: ["path"],
  },
  async execute(args, ctx) {
    const raw = args.path;
    if (typeof raw !== "string" || raw.length === 0) {
      return { ok: false, output: "参数 path 必须为非空字符串" };
    }
    const target = path.resolve(ctx.cwd, raw);
    try {
      const stat = await fs.stat(target);
      if (!stat.isFile()) {
        return { ok: false, output: `路径不是文件：${target}` };
      }
      if (stat.size > READ_MAX_BYTES) {
        return {
          ok: false,
          output: `文件过大（${stat.size} 字节），超过 ${READ_MAX_BYTES} 字节上限。可用 offset/limit 分段读取。`,
        };
      }
      const content = await fs.readFile(target, "utf-8");
      const allLines = content.split("\n");
      // 末尾换行会产生一个空串元素，去掉避免多显示一行空行。
      if (allLines.length > 0 && allLines[allLines.length - 1] === "") {
        allLines.pop();
      }
      const total = allLines.length;
      if (total === 0) {
        return { ok: true, output: "（空文件）" };
      }
      const offset =
        typeof args.offset === "number" && args.offset > 0 ? Math.floor(args.offset) : 1;
      const limit =
        typeof args.limit === "number" && args.limit > 0 ? Math.floor(args.limit) : total;
      const start = offset - 1;
      if (start >= total) {
        return { ok: true, output: `（offset=${offset} 超出范围：文件共 ${total} 行）` };
      }
      const slice = allLines.slice(start, start + limit);
      const numbered = slice.map(
        (line, idx) => `${String(start + idx + 1).padStart(6)}\t${line}`,
      );
      let output = numbered.join("\n");
      const shown = start + slice.length;
      if (shown < total) {
        output += `\n…（还有 ${total - shown} 行未显示，可用 offset=${shown + 1} 继续读取）`;
      }
      return { ok: true, output };
    } catch (err) {
      return {
        ok: false,
        output: `读取失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

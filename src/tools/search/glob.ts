// glob 工具：按 glob 模式查找文件路径。优先 ripgrep --files，回退纯 Node。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as path from "node:path";
import type { Tool } from "../types.js";
import { CMD_TIMEOUT_MS, CMD_MAX_BUFFER } from "../shared/constants.js";
import { globToRegExp, hasRipgrep } from "../shared/glob.js";
import { collectFiles } from "../shared/fs-utils.js";

const execFileAsync = promisify(execFile);

/** 按 glob 模式查找文件路径。优先 ripgrep --files，回退纯 Node。 */
export const globTool: Tool = {
  name: "glob",
  description:
    "按通配模式查找文件路径，支持 ** / * / ?，如 src/**/*.ts。返回相对工作目录的文件列表。可选 path 指定搜索根目录。",
  parameters: {
    type: "OBJECT",
    properties: {
      pattern: { type: "STRING", description: "glob 模式，如 **/*.ts、src/*.json" },
      path: { type: "STRING", description: "搜索根目录，默认工作目录" },
    },
    required: ["pattern"],
  },
  async execute(args, ctx) {
    const pattern = typeof args.pattern === "string" ? args.pattern : "";
    if (pattern.length === 0) {
      return { ok: false, output: "参数 pattern 必须为非空字符串" };
    }
    const root =
      typeof args.path === "string" && args.path.length > 0
        ? path.resolve(ctx.cwd, args.path)
        : ctx.cwd;
    const MAX_FILES = 500;

    if (await hasRipgrep()) {
      try {
        const { stdout } = await execFileAsync("rg", ["--files", "--glob", pattern, root], {
          cwd: ctx.cwd,
          maxBuffer: CMD_MAX_BUFFER,
          timeout: CMD_TIMEOUT_MS,
        });
        const lines = stdout
          .split("\n")
          .filter((l) => l.length > 0)
          .map((l) => path.relative(ctx.cwd, l) || l);
        if (lines.length === 0) return { ok: true, output: "（无匹配文件）" };
        let out = lines.slice(0, MAX_FILES).join("\n");
        if (lines.length > MAX_FILES) out += `\n…（超过 ${MAX_FILES} 个，已截断）`;
        return { ok: true, output: out };
      } catch (err) {
        const e = err as { code?: number };
        if (e.code === 1) return { ok: true, output: "（无匹配文件）" };
        // 其余错误落到 Node 回退。
      }
    }

    const globRe = globToRegExp(pattern);
    let files: string[];
    try {
      files = await collectFiles(root, 20000);
    } catch (err) {
      return {
        ok: false,
        output: `遍历失败：${err instanceof Error ? err.message : String(err)}`,
      };
    }
    const matched = files
      .map((f) => ({ abs: f, rel: path.relative(root, f) }))
      .filter(({ rel }) => globRe.test(rel))
      .map(({ abs }) => path.relative(ctx.cwd, abs) || abs);
    if (matched.length === 0) return { ok: true, output: "（无匹配文件）" };
    let out = matched.slice(0, MAX_FILES).join("\n");
    if (matched.length > MAX_FILES) out += `\n…（超过 ${MAX_FILES} 个，已截断）`;
    return { ok: true, output: out };
  },
};

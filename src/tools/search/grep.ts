// grep 工具：在文件内容中按正则搜索，返回「文件:行号:内容」。优先 ripgrep，回退纯 Node。

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "../types.js";
import { READ_MAX_BYTES, CMD_TIMEOUT_MS, CMD_MAX_BUFFER } from "../shared/constants.js";
import { globToRegExp, hasRipgrep } from "../shared/glob.js";
import { collectFiles } from "../shared/fs-utils.js";

const execFileAsync = promisify(execFile);

/** 在文件内容中按正则搜索，返回「文件:行号:内容」。优先 ripgrep，回退纯 Node。 */
export const grepTool: Tool = {
  name: "grep",
  description:
    "在文件内容中按正则搜索，返回「文件:行号:内容」。可选 path 限定目录或文件（默认工作目录）、glob 过滤文件名、ignoreCase 忽略大小写。",
  parameters: {
    type: "OBJECT",
    properties: {
      pattern: { type: "STRING", description: "正则表达式" },
      path: { type: "STRING", description: "搜索的目录或文件，默认工作目录" },
      glob: { type: "STRING", description: "文件名过滤，如 *.ts 或 src/**/*.ts" },
      ignoreCase: { type: "BOOLEAN", description: "是否忽略大小写，默认否" },
    },
    required: ["pattern"],
  },
  async execute(args, ctx) {
    const pattern = typeof args.pattern === "string" ? args.pattern : "";
    if (pattern.length === 0) {
      return { ok: false, output: "参数 pattern 必须为非空字符串" };
    }
    const searchPath =
      typeof args.path === "string" && args.path.length > 0
        ? path.resolve(ctx.cwd, args.path)
        : ctx.cwd;
    const glob = typeof args.glob === "string" && args.glob.length > 0 ? args.glob : undefined;
    const ignoreCase = args.ignoreCase === true;
    const MAX_MATCHES = 200;

    if (await hasRipgrep()) {
      const rgArgs = ["--line-number", "--no-heading", "--with-filename", "--max-count", "50"];
      if (ignoreCase) rgArgs.push("--ignore-case");
      if (glob) rgArgs.push("--glob", glob);
      rgArgs.push("--regexp", pattern, searchPath);
      try {
        const { stdout } = await execFileAsync("rg", rgArgs, {
          cwd: ctx.cwd,
          maxBuffer: CMD_MAX_BUFFER,
          timeout: CMD_TIMEOUT_MS,
        });
        const lines = stdout.split("\n").filter((l) => l.length > 0);
        if (lines.length === 0) return { ok: true, output: "（无匹配）" };
        // 把绝对路径前缀去掉，展示相对工作目录的路径。
        const rel = lines
          .slice(0, MAX_MATCHES)
          .map((l) => l.replace(ctx.cwd + path.sep, ""));
        let out = rel.join("\n");
        if (lines.length > MAX_MATCHES) out += `\n…（超过 ${MAX_MATCHES} 条，已截断）`;
        return { ok: true, output: out };
      } catch (err) {
        // rg 无匹配时退出码为 1 且 stdout 为空；其余错误落到 Node 回退。
        const e = err as { code?: number; stdout?: string };
        if (e.code === 1 && (!e.stdout || e.stdout.length === 0)) {
          return { ok: true, output: "（无匹配）" };
        }
        // 非「无匹配」错误：继续走下面的 Node 回退，尽量给出结果。
      }
    }

    // 回退：纯 Node 遍历搜索。
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, ignoreCase ? "i" : "");
    } catch (err) {
      return {
        ok: false,
        output: `无效的正则：${err instanceof Error ? err.message : String(err)}`,
      };
    }
    const globRe = glob ? globToRegExp(glob) : null;
    let files: string[];
    try {
      const stat = await fs.stat(searchPath);
      files = stat.isFile() ? [searchPath] : await collectFiles(searchPath);
    } catch (err) {
      return {
        ok: false,
        output: `路径无效：${err instanceof Error ? err.message : String(err)}`,
      };
    }
    const results: string[] = [];
    for (const file of files) {
      if (results.length >= MAX_MATCHES) break;
      if (globRe) {
        const relToSearch = path.relative(searchPath, file) || path.basename(file);
        if (!globRe.test(relToSearch) && !globRe.test(path.basename(file))) continue;
      }
      let text: string;
      try {
        const st = await fs.stat(file);
        if (st.size > READ_MAX_BYTES) continue;
        text = await fs.readFile(file, "utf-8");
      } catch {
        continue;
      }
      if (text.includes("\u0000")) continue; // 含 NUL 字节则视为二进制，跳过
      const fileLines = text.split("\n");
      const relToCwd = path.relative(ctx.cwd, file) || path.basename(file);
      for (let i = 0; i < fileLines.length; i++) {
        if (results.length >= MAX_MATCHES) break;
        const line = fileLines[i]!;
        if (regex.test(line)) {
          results.push(`${relToCwd}:${i + 1}:${line}`);
        }
      }
    }
    if (results.length === 0) return { ok: true, output: "（无匹配）" };
    let out = results.join("\n");
    if (results.length >= MAX_MATCHES) out += `\n…（达到上限 ${MAX_MATCHES} 条，已截断）`;
    return { ok: true, output: out };
  },
};

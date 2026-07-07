// applyPatch 工具：跨多个文件一次性新增/更新/删除，原子生效（Codex 式补丁）。
// 含 TOCTOU 检测：第二遍应用时重 stat 比对 mtime，文件被外部改动则中止。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "../types.js";
import { isInsideDir, fileExists } from "../shared/fs-utils.js";
import { applyEdit, parseEdits } from "../shared/edit.js";

/** 跨多个文件一次性新增/更新/删除，原子生效（Codex 式补丁）。 */
export const applyPatchTool: Tool = {
  name: "applyPatch",
  description:
    "跨多个文件一次性应用一组改动，原子生效（先全部校验，任一失败则整体不改）。每项 op 为 add（新增，需 content）/ update（多处替换，需 edits）/ delete（删除）。",
  parameters: {
    type: "OBJECT",
    properties: {
      changes: {
        type: "ARRAY",
        description: "跨文件的一组改动",
        items: {
          type: "OBJECT",
          properties: {
            op: { type: "STRING", description: "add / update / delete", enum: ["add", "update", "delete"] },
            path: { type: "STRING", description: "文件路径" },
            content: { type: "STRING", description: "op=add 时的完整文件内容" },
            edits: {
              type: "ARRAY",
              description: "op=update 时的多处替换",
              items: {
                type: "OBJECT",
                properties: {
                  oldString: { type: "STRING" },
                  newString: { type: "STRING" },
                  replaceAll: { type: "BOOLEAN" },
                },
                required: ["oldString", "newString"],
              },
            },
          },
          required: ["op", "path"],
        },
      },
    },
    required: ["changes"],
  },
  async execute(args, ctx) {
    const raw = args.changes;
    if (!Array.isArray(raw) || raw.length === 0) {
      return { ok: false, output: "参数 changes 必须为非空数组" };
    }
    // 第一遍：全部校验并计算结果，任何一处不通过就整体放弃。
    // update 操作记录 mtimeMs，供第二遍 TOCTOU 检测比对。
    const planned: Array<{ op: string; target: string; rel: string; content?: string; mtimeMs?: number }> = [];
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i] as Record<string, unknown>;
      const op = typeof c?.op === "string" ? c.op : "";
      const p = typeof c?.path === "string" ? c.path : "";
      if (!p) return { ok: false, output: `第 ${i + 1} 项缺少 path（未改动任何文件）` };
      const target = path.resolve(ctx.cwd, p);
      if (ctx.confineWrites && !isInsideDir(target, ctx.cwd)) {
        return { ok: false, output: `沙箱模式下不允许写工作区外的文件：${p}（未改动任何文件）` };
      }
      if (op === "add") {
        if (typeof c.content !== "string") return { ok: false, output: `第 ${i + 1} 项 add 缺少 content` };
        if (await fileExists(target)) return { ok: false, output: `第 ${i + 1} 项 add 失败：${p} 已存在，请改用 update` };
        planned.push({ op, target, rel: p, content: c.content });
      } else if (op === "update") {
        const edits = parseEdits(c.edits);
        if (!edits || edits.length === 0) return { ok: false, output: `第 ${i + 1} 项 update 缺少有效 edits` };
        const stat = await fs.stat(target).catch(() => null);
        if (!stat) return { ok: false, output: `第 ${i + 1} 项 update 失败：${p} 不存在` };
        let working = await fs.readFile(target, "utf-8");
        for (let j = 0; j < edits.length; j++) {
          const res = applyEdit(working, edits[j]!.oldString, edits[j]!.newString, edits[j]!.replaceAll);
          if (!res.ok) return { ok: false, output: `第 ${i + 1} 项 update 第 ${j + 1} 处失败：${res.error}（未改动任何文件）` };
          working = res.content;
        }
        planned.push({ op, target, rel: p, content: working, mtimeMs: stat.mtimeMs });
      } else if (op === "delete") {
        if (!(await fileExists(target))) return { ok: false, output: `第 ${i + 1} 项 delete 失败：${p} 不存在` };
        planned.push({ op, target, rel: p });
      } else {
        return { ok: false, output: `第 ${i + 1} 项 op 非法：${op}` };
      }
    }
    // 第二遍：全部应用，带 TOCTOU 检测（文件在校验后被外部改动则中止）。
    const done: string[] = [];
    for (const pl of planned) {
      await ctx.tracker?.snapshot(pl.target);
      if (pl.op === "delete") {
        try {
          await fs.rm(pl.target);
        } catch (err) {
          const code = (err as NodeJS.ErrnoException).code;
          if (code === "ENOENT") {
            return { ok: false, output: `TOCTOU 检测失败：${pl.rel} 在校验后被外部删除，已中止。已应用：${done.length} 项。` };
          }
          throw err;
        }
        done.push(`删除 ${pl.rel}`);
      } else if (pl.op === "add") {
        // 用 wx 标志原子创建：若期间被其他进程创建则抛 EEXIST，避免静默覆盖。
        await fs.mkdir(path.dirname(pl.target), { recursive: true });
        try {
          await fs.writeFile(pl.target, pl.content ?? "", { encoding: "utf-8", flag: "wx" });
        } catch (err) {
          const code = (err as NodeJS.ErrnoException).code;
          if (code === "EEXIST") {
            return { ok: false, output: `TOCTOU 检测失败：${pl.rel} 在校验后被外部创建，已中止。已应用：${done.length} 项。` };
          }
          throw err;
        }
        done.push(`新增 ${pl.rel}`);
      } else {
        // update：第二遍重 stat 比对 mtime，文件被改动则中止。
        const stat = await fs.stat(pl.target).catch(() => null);
        if (!stat || stat.mtimeMs !== pl.mtimeMs) {
          return { ok: false, output: `TOCTOU 检测失败：${pl.rel} 在校验后被外部改动（mtime 变化），已中止。已应用：${done.length} 项。` };
        }
        await fs.writeFile(pl.target, pl.content ?? "", "utf-8");
        done.push(`更新 ${pl.rel}`);
      }
    }
    return { ok: true, output: `已原子应用 ${planned.length} 项改动：\n${done.join("\n")}` };
  },
};

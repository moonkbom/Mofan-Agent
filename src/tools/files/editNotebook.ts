// editNotebook 工具：编辑 Jupyter Notebook (.ipynb) 的单元格。

import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Tool } from "../types.js";
import { isInsideDir } from "../shared/fs-utils.js";

/** 编辑 Jupyter Notebook (.ipynb) 的单元格。 */
export const editNotebookTool: Tool = {
  name: "editNotebook",
  description:
    "编辑 Jupyter Notebook (.ipynb) 的单元格：op=replace 替换某格源码 / insert 在某位置插入新格 / delete 删除某格。",
  parameters: {
    type: "OBJECT",
    properties: {
      path: { type: "STRING", description: ".ipynb 文件路径" },
      cellIndex: { type: "INTEGER", description: "单元格序号（从 0 开始）" },
      op: { type: "STRING", description: "replace / insert / delete，默认 replace", enum: ["replace", "insert", "delete"] },
      source: { type: "STRING", description: "replace/insert 时的单元格源码" },
      cellType: { type: "STRING", description: "insert 时的单元格类型，默认 code", enum: ["code", "markdown"] },
    },
    required: ["path", "cellIndex"],
  },
  async execute(args, ctx) {
    const rawPath = typeof args.path === "string" ? args.path : "";
    if (rawPath.length === 0) return { ok: false, output: "参数 path 必须为非空字符串" };
    const target = path.resolve(ctx.cwd, rawPath);
    if (ctx.confineWrites && !isInsideDir(target, ctx.cwd)) {
      return { ok: false, output: `沙箱模式下不允许写工作区外的文件：${target}` };
    }
    const op = typeof args.op === "string" ? args.op : "replace";
    const idx = typeof args.cellIndex === "number" ? Math.floor(args.cellIndex) : -1;
    if (idx < 0) return { ok: false, output: "cellIndex 必须为非负整数" };

    let nb: { cells?: Array<Record<string, unknown>> };
    try {
      nb = JSON.parse(await fs.readFile(target, "utf-8"));
    } catch (err) {
      return { ok: false, output: `读取/解析失败：${err instanceof Error ? err.message : String(err)}` };
    }
    if (!Array.isArray(nb.cells)) return { ok: false, output: "不是合法的 .ipynb（缺少 cells 数组）" };

    const toSource = (s: string): string[] => (s.length > 0 ? s.split(/(?<=\n)/) : []);
    if (op === "delete") {
      if (idx >= nb.cells.length) return { ok: false, output: `cellIndex 超出范围（共 ${nb.cells.length} 格）` };
      nb.cells.splice(idx, 1);
    } else if (op === "insert") {
      const source = typeof args.source === "string" ? args.source : "";
      const cellType = args.cellType === "markdown" ? "markdown" : "code";
      const cell: Record<string, unknown> = { cell_type: cellType, source: toSource(source), metadata: {} };
      if (cellType === "code") {
        cell.outputs = [];
        cell.execution_count = null;
      }
      nb.cells.splice(Math.min(idx, nb.cells.length), 0, cell);
    } else {
      if (idx >= nb.cells.length) return { ok: false, output: `cellIndex 超出范围（共 ${nb.cells.length} 格）` };
      const source = typeof args.source === "string" ? args.source : "";
      const cell = nb.cells[idx]!;
      cell.source = toSource(source);
      if (cell.cell_type === "code") cell.outputs = [];
    }

    try {
      await ctx.tracker?.snapshot(target);
      await fs.writeFile(target, `${JSON.stringify(nb, null, 1)}\n`, "utf-8");
    } catch (err) {
      return { ok: false, output: `写入失败：${err instanceof Error ? err.message : String(err)}` };
    }
    return { ok: true, output: `已对 ${target} 执行 ${op}（cell ${idx}）。` };
  },
};

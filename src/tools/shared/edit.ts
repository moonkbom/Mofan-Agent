// 文本编辑共享工具：精确替换、编辑数组解析、极简 diff 生成。
// 供 editFile/multiEdit/applyPatch 复用，统一替换语义与错误格式。

/** 对内容做一处精确替换（唯一匹配，除非 replaceAll）；供 editFile/multiEdit/applyPatch 复用。 */
export function applyEdit(
  content: string,
  oldString: string,
  newString: string,
  replaceAll: boolean,
): { ok: true; content: string } | { ok: false; error: string } {
  if (oldString.length === 0) return { ok: false, error: "oldString 为空" };
  if (oldString === newString) return { ok: false, error: "oldString 与 newString 相同" };
  let count = 0;
  let idx = content.indexOf(oldString);
  while (idx !== -1) {
    count++;
    idx = content.indexOf(oldString, idx + oldString.length);
  }
  const preview = oldString.replace(/\n/g, "⏎").slice(0, 40);
  if (count === 0) return { ok: false, error: `未找到原文「${preview}…」` };
  if (count > 1 && !replaceAll) {
    return { ok: false, error: `原文「${preview}…」出现 ${count} 次不唯一，请补上下文或设 replaceAll` };
  }
  const updated = replaceAll
    ? content.split(oldString).join(newString)
    : content.replace(oldString, newString);
  return { ok: true, content: updated };
}

/** 从工具参数里解析一组 {oldString,newString,replaceAll} 编辑。 */
export function parseEdits(
  raw: unknown,
): { oldString: string; newString: string; replaceAll: boolean }[] | null {
  if (!Array.isArray(raw)) return null;
  const edits: { oldString: string; newString: string; replaceAll: boolean }[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const o = item as Record<string, unknown>;
    if (typeof o.oldString !== "string" || typeof o.newString !== "string") return null;
    edits.push({ oldString: o.oldString, newString: o.newString, replaceAll: o.replaceAll === true });
  }
  return edits;
}

/** 生成极简的 +/- diff（editFile 反馈用），对超长内容做行数截断。 */
export function buildSimpleDiff(oldString: string, newString: string): string {
  const MAX = 30;
  const oldLines = oldString.split("\n");
  const newLines = newString.split("\n");
  const minus = oldLines.slice(0, MAX).map((l) => `- ${l}`);
  if (oldLines.length > MAX) minus.push(`- …（省略 ${oldLines.length - MAX} 行）`);
  const plus = newLines.slice(0, MAX).map((l) => `+ ${l}`);
  if (newLines.length > MAX) plus.push(`+ …（省略 ${newLines.length - MAX} 行）`);
  return [...minus, ...plus].join("\n");
}

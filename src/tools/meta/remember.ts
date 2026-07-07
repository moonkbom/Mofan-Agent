// remember 工具：记住用户的长期偏好/习惯（写入全局记忆，跨会话生效）。

import type { Tool } from "../types.js";
import { appendMemory } from "../../memory.js";

/** 记住用户的长期偏好/习惯（写入全局记忆，跨会话生效）。 */
export const rememberTool: Tool = {
  name: "remember",
  description:
    "记住关于用户的长期偏好/习惯/约定，写入全局记忆，后续会话也会遵循。仅在用户明确表达偏好或要求记住时使用。",
  parameters: {
    type: "OBJECT",
    properties: {
      note: { type: "STRING", description: "要记住的一句话（用户的偏好/习惯/约定）" },
    },
    required: ["note"],
  },
  async execute(args) {
    const note = typeof args.note === "string" ? args.note.trim() : "";
    if (note.length === 0) return { ok: false, output: "参数 note 必须为非空字符串" };
    try {
      await appendMemory(note);
      return { ok: true, output: `已记住：${note}` };
    } catch (err) {
      return { ok: false, output: `记忆写入失败：${err instanceof Error ? err.message : String(err)}` };
    }
  },
};

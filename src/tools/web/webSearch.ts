// webSearch 工具：联网搜索（DuckDuckGo，无需 API Key）。

import type { Tool } from "../types.js";
import { WEB_UA } from "../shared/constants.js";
import { parseDuckResults } from "../shared/html.js";
import { safeFetch } from "../../security/ssrf.js";

/** 联网搜索（DuckDuckGo，无需 API Key）。 */
export const webSearchTool: Tool = {
  name: "webSearch",
  description:
    "联网搜索：给定查询词，返回若干条网络搜索结果（标题、链接、摘要）。用于获取最新或外部信息。",
  parameters: {
    type: "OBJECT",
    properties: {
      query: { type: "STRING", description: "搜索关键词" },
    },
    required: ["query"],
  },
  async execute(args) {
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (query.length === 0) return { ok: false, output: "参数 query 必须为非空字符串" };
    try {
      const res = await safeFetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
        headers: { "User-Agent": WEB_UA },
      });
      if (!res.ok) return { ok: false, output: `搜索失败：HTTP ${res.status}` };
      const results = parseDuckResults(await res.text()).slice(0, 8);
      if (results.length === 0) return { ok: true, output: "（无搜索结果）" };
      const out = results
        .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}${r.snippet ? `\n   ${r.snippet}` : ""}`)
        .join("\n\n");
      return { ok: true, output: out };
    } catch (err) {
      return { ok: false, output: `搜索失败：${err instanceof Error ? err.message : String(err)}` };
    }
  },
};

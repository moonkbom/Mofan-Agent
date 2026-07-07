// webFetch 工具：抓取网页正文文本。

import type { Tool } from "../types.js";
import { WEB_UA } from "../shared/constants.js";
import { htmlToText } from "../shared/html.js";
import { safeFetch } from "../../security/ssrf.js";

/** 抓取网页正文文本。 */
export const webFetchTool: Tool = {
  name: "webFetch",
  description: "抓取网页：给定 URL，返回其正文文本（自动去除 HTML 标签，过长会截断）。",
  parameters: {
    type: "OBJECT",
    properties: {
      url: { type: "STRING", description: "要抓取的网址（http/https）" },
    },
    required: ["url"],
  },
  async execute(args) {
    const url = typeof args.url === "string" ? args.url.trim() : "";
    if (url.length === 0) return { ok: false, output: "参数 url 必须为非空字符串" };
    try {
      const res = await safeFetch(url, { headers: { "User-Agent": WEB_UA } });
      if (!res.ok) return { ok: false, output: `抓取失败：HTTP ${res.status}` };
      const contentType = res.headers.get("content-type") ?? "";
      let text = await res.text();
      if (contentType.includes("html")) text = htmlToText(text);
      const MAX = 15_000;
      if (text.length > MAX) text = `${text.slice(0, MAX)}\n…（已截断，共 ${text.length} 字符）`;
      return { ok: true, output: text.trim() || "（页面无可提取文本）" };
    } catch (err) {
      return { ok: false, output: `抓取失败：${err instanceof Error ? err.message : String(err)}` };
    }
  },
};

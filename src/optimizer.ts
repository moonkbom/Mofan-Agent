// 提示词优化器：把小白的口语需求改写成清晰、结构化、便于编程 Agent 执行的提示词。
// 类似 Trae 的「优化提示词」——降低使用门槛，让模型更容易正确理解意图。

import type { LLM, LLMContent } from "./llm.js";

const OPTIMIZE_SYSTEM = [
  '你是"提示词优化器"。使用者是编程小白，会用很随意的口语描述需求。',
  "你的任务：把用户的口语需求改写成一段清晰、结构化、便于编程 Agent 执行的提示词。",
  "要求：",
  "1. 严格保持用户原意，不新增用户没提到的需求，也不替他做技术选型或方案决定。",
  "2. 用与用户相同的语言输出（一般是中文）。可包含：目标、涉及的文件/范围（仅在用户提到时）、具体要求、完成标准。",
  "3. 信息不足或有歧义处，用「（待确认：…）」标注，不要擅自假设。",
  "4. 只输出优化后的提示词本身，不要加解释、不要寒暄、不要用代码块包裹。",
].join("\n");

/**
 * 优化一段口语需求，返回结构化提示词。
 * 失败或返回空时退回原文，保证永远有可用结果、不打断主流程。
 */
export async function optimizePrompt(llm: LLM, rough: string): Promise<string> {
  const trimmed = rough.trim();
  if (trimmed.length === 0) return trimmed;

  const contents: LLMContent[] = [{ role: "user", parts: [{ text: trimmed }] }];
  try {
    const resp = await llm.generate(contents, [], OPTIMIZE_SYSTEM);
    const text =
      resp.candidates?.[0]?.content?.parts
        ?.map((p) => (typeof p.text === "string" ? p.text : ""))
        .join("") ?? "";
    return text.trim() || trimmed;
  } catch {
    return trimmed;
  }
}

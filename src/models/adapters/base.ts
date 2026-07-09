// 基础 OpenAI 兼容适配器：复用现有 llm.ts 逻辑，区别仅在于 URL、API Key、可选 custom headers。
// 通义千问/DeepSeek/智谱/Kimi/Ollama 均兼容 OpenAI 格式，所以共享此实现。

import type { LLMContent, LLMResponse, ToolDeclaration } from "../../llm.js";
import type { ModelConfig, ModelAdapter } from "../types.js";

import { toJsonSchema } from "../../llm.js";
import { stringifyToolResult } from "../../llm.js";
import { withRetry } from "../../llm.js";
import { STREAM_OVERALL_TIMEOUT_MS, STREAM_IDLE_TIMEOUT_MS } from "../../llm.js";
import { logger } from "../../logger.js";

/** 基础 OpenAI 兼容适配器，复用 llm.ts 中的核心逻辑。 */
export class BaseAdapter implements ModelAdapter {
  private readonly baseUrl: string;
  private readonly apiKey?: string;

  constructor(private readonly config: ModelConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
  }

  get model(): string {
    return this.config.name;
  }

  get provider(): ModelAdapter["provider"] {
    return this.config.provider;
  }

  /** 非流式生成，用于历史压缩等一次性场景。 */
  async generate(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction?: string,
    signal?: AbortSignal,
  ): Promise<LLMResponse> {
    const body = this.buildBody(contents, declarations, systemInstruction, false);
    logger.debug(`[${this.provider}] 调用模型 ${this.config.name}，contents=${contents.length}，工具=${declarations.length}`);
    const res = await withRetry(() => this.post(body, signal), "生成");
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const choice = json.choices?.[0];
    const text = typeof choice?.message?.content === "string" ? choice.message.content : "";
    const resp: LLMResponse = {
      candidates: [{ content: { parts: [{ text }] }, finishReason: choice?.finish_reason }],
    };
    // 之前 BaseAdapter 直接丢弃 json.usage，导致 RoutedLLM 多模型场景下
    // LLM.lastUsage_ 永远是 null，agent.contextTokens 恒为 0，token 级压缩失效。
    // 这里把 usage 透传到 LLMResponse，由 LLM 类消费回填 lastUsage_。
    if (json.usage && typeof json.usage.prompt_tokens === "number") {
      resp.usage = {
        promptTokens: json.usage.prompt_tokens,
        completionTokens: json.usage.completion_tokens ?? 0,
        totalTokens: json.usage.total_tokens ?? json.usage.prompt_tokens,
      };
    }
    return resp;
  }

  /** 流式生成，返回分块响应的异步迭代器。 */
  async generateStream(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction?: string,
    signal?: AbortSignal,
  ): Promise<AsyncGenerator<LLMResponse>> {
    const body = this.buildBody(contents, declarations, systemInstruction, true);
    logger.debug(`[${this.provider}] 流式请求 ${this.config.name}，contents=${contents.length}，工具=${declarations.length}`);
    return this.streamChat(body, signal);
  }

  /** 组装 chat/completions 请求体，和 llm.ts 逻辑一致。 */
  private buildBody(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction: string | undefined,
    stream: boolean,
  ): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: this.config.name,
      messages: this.buildMessages(contents, systemInstruction),
      stream,
    };
    if (declarations.length > 0) {
      body.tools = declarations.map((d) => ({
        type: "function",
        function: {
          name: d.name,
          description: d.description,
          parameters: d.parametersJsonSchema ?? toJsonSchema(d.parameters),
        },
      }));
      body.tool_choice = "auto";
    }
    return body;
  }

  /** 把中立的 Content[] 转成 OpenAI messages。 */
  private buildMessages(
    contents: LLMContent[],
    systemInstruction?: string,
  ): Record<string, unknown>[] {
    const messages: Record<string, unknown>[] = [];
    if (systemInstruction) messages.push({ role: "system", content: systemInstruction });

    for (const c of contents) {
      const parts = c.parts ?? [];
      if (c.role === "model") {
        const text = parts
          .filter((p) => typeof p.text === "string")
          .map((p) => p.text)
          .join("");
        const toolCalls = parts
          .filter((p) => p.functionCall)
          .map((p, i) => {
            const fc = p.functionCall!;
            return {
              id: fc.id ?? `call_${i}`,
              type: "function",
              function: { name: fc.name ?? "", arguments: JSON.stringify(fc.args ?? {}) },
            };
          });
        const msg: Record<string, unknown> = { role: "assistant", content: text };
        if (toolCalls.length > 0) msg.tool_calls = toolCalls;
        messages.push(msg);
      } else {
        // user 角色：可能是真实用户消息，或工具结果（functionResponse）。
        const responses = parts.filter((p) => p.functionResponse);
        for (const p of responses) {
          const fr = p.functionResponse!;
          messages.push({
            role: "tool",
            tool_call_id: fr.id ?? "",
            content: stringifyToolResult(fr.response),
          });
        }
        const text = parts
          .filter((p) => typeof p.text === "string")
          .map((p) => p.text)
          .join("");
        if (text.length > 0) messages.push({ role: "user", content: text });
      }
    }
    return messages;
  }

  /** 发起 POST 请求，和 llm.ts 逻辑一致。 */
  private async post(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    // 特殊处理：DashScope 需要带 Authorization: Bearer sk-xxx
    // 其他提供商格式也一样，所以共享同一份代码
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
    };

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      const err = new Error(`HTTP ${res.status} ${res.statusText}：${detail.slice(0, 300)}`) as Error & {
        status?: number;
      };
      err.status = res.status;
      throw err;
    }
    return res;
  }

  /** 流式 SSE 解析，和 llm.ts 逻辑一致。 */
  private async *streamChat(
    body: Record<string, unknown>,
    signal?: AbortSignal,
  ): AsyncGenerator<LLMResponse> {
    const controller = new AbortController();
    const cleanups: Array<() => void> = [];

    if (signal) {
      if (signal.aborted) controller.abort();
      else {
        const onAbort = () => controller.abort();
        signal.addEventListener("abort", onAbort, { once: true });
        cleanups.push(() => signal.removeEventListener("abort", onAbort));
      }
    }

    const overallTimer = setTimeout(() => controller.abort(), STREAM_OVERALL_TIMEOUT_MS);
    cleanups.push(() => clearTimeout(overallTimer));

    let res: Response;
    try {
      res = await withRetry(() => this.post(body, controller.signal), "流式生成");
    } catch (err) {
      cleanups.forEach((fn) => fn());
      throw err;
    }
    if (!res.body) {
      cleanups.forEach((fn) => fn());
      throw new Error("流式响应没有 body");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finishReason: string | undefined;
    let done = false;
    const toolAcc = new Map<number, { id?: string; name?: string; args: string }>();

    try {
      while (!done) {
        let idleTimer: NodeJS.Timeout | undefined;
        const idleTimeout = new Promise<never>((_, reject) => {
          idleTimer = setTimeout(
            () => reject(new Error(`流式空闲超时(${STREAM_IDLE_TIMEOUT_MS}ms 无数据)`)),
            STREAM_IDLE_TIMEOUT_MS,
          );
        });

        let readResult: { done: boolean; value?: Uint8Array };
        try {
          readResult = await Promise.race([reader.read(), idleTimeout]);
        } finally {
          if (idleTimer) clearTimeout(idleTimer);
        }

        const { done: streamDone, value } = readResult;
        if (streamDone) break;
        buffer += decoder.decode(value, { stream: true });

        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") {
            done = true;
            break;
          }
          let json: {
            choices?: Array<{
              delta?: {
                content?: string;
                tool_calls?: Array<{
                  index?: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
              finish_reason?: string;
            }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
          };
          try {
            json = JSON.parse(data);
          } catch {
            continue;
          }
          // usage 块通常在最后单独出现（choices 为空），必须先于 choice 判空捕获，
          // 否则下面 if (!choice) continue 会直接跳过 usage。
          // 之前这里丢弃 usage，导致流式 + RoutedLLM 场景 token 计数永久为 0。
          if (json.usage && typeof json.usage.prompt_tokens === "number") {
            yield {
              usage: {
                promptTokens: json.usage.prompt_tokens,
                completionTokens: json.usage.completion_tokens ?? 0,
                totalTokens: json.usage.total_tokens ?? json.usage.prompt_tokens,
              },
            };
          }
          const choice = json.choices?.[0];
          if (!choice) continue;
          const delta = choice.delta ?? {};

          if (typeof delta.content === "string" && delta.content.length > 0) {
            const part: { text: string } = { text: delta.content };
            yield { candidates: [{ content: { parts: [part] } }] };
          }
          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              const idx = typeof tc.index === "number" ? tc.index : 0;
              const acc = toolAcc.get(idx) ?? { args: "" };
              if (tc.id) acc.id = tc.id;
              if (tc.function?.name) acc.name = tc.function.name;
              if (typeof tc.function?.arguments === "string") acc.args += tc.function.arguments;
              toolAcc.set(idx, acc);
            }
          }
          if (choice.finish_reason) finishReason = choice.finish_reason;
        }
      }
    } finally {
      cleanups.forEach((fn) => fn());
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
    }

    const parts: Array<{ functionCall: { id?: string; name?: string; args: Record<string, unknown> } }> = [];
    for (const acc of toolAcc.values()) {
      let args: Record<string, unknown> = {};
      if (acc.args) {
        try {
          args = JSON.parse(acc.args) as Record<string, unknown>;
        } catch {
          args = {};
        }
      }
      parts.push({ functionCall: { id: acc.id, name: acc.name, args } });
    }
    yield { candidates: [{ content: { parts }, finishReason }] };
  }
}
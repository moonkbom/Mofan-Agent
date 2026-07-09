// LLM 服务封装：面向 OpenAI 兼容接口（/v1/chat/completions），基于原生 fetch，无第三方 SDK。
// 对上层暴露与提供商无关的中立消息/响应结构；内部负责与 OpenAI 格式互转，并做瞬时错误重试。
// 可对接任意 OpenAI 兼容服务：本地 MLX/Ollama/LM Studio、OpenAI、以及 Gemini 的 OpenAI 兼容端点等。
// Stage 2: 支持多模型路由（RoutedLLM），自动根据任务类型选择最优模型。

import type { Config } from "./config.js";
import type { ToolParameterSchema } from "./tools/types.js";
import type { ModelAdapter } from "./models/types.js";
import { logger } from "./logger.js";

/** 模型请求的一次函数调用。 */
export interface LLMFunctionCall {
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
}

/** 回传给模型的一次工具执行结果。 */
export interface LLMFunctionResponse {
  id?: string;
  name?: string;
  response?: Record<string, unknown>;
}

/** 消息片段：文本 / 函数调用 / 函数结果，三者取其一。 */
export interface LLMPart {
  text?: string;
  functionCall?: LLMFunctionCall;
  functionResponse?: LLMFunctionResponse;
  /** 图片附件（base64，不带 data: 前缀）：转成 OpenAI 兼容的 image_url 块，供多模态模型理解截图。 */
  inlineData?: { mimeType: string; data: string };
}

/** 一条对话消息（role 只有 user/model，工具结果作为 user 的 functionResponse）。 */
export interface LLMContent {
  role: "user" | "model";
  parts?: LLMPart[];
}

/** 工具声明（parameters 复用工具层的简化 schema）。 */
export interface ToolDeclaration {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
  /** 原始 JSON Schema，存在时直接使用（不再由 parameters 转换）。 */
  parametersJsonSchema?: Record<string, unknown>;
}

/** 生成响应/分块的中立结构，字段刻意贴合上层的读取方式。 */
export interface LLMResponse {
  candidates?: Array<{
    content?: { parts?: LLMPart[] };
    finishReason?: string;
  }>;
  /**
   * 本次调用的 token 用量（仅当外部 ModelAdapter 透传时存在）。
   * LLM 类在委托给 externalAdapter 后，会从此字段回填 lastUsage_，
   * 让多模型路由（RoutedLLM）场景下 contextTokens 也能正确反映实际用量。
   */
  usage?: LLMUsage;
}

/** 最多重试次数（含首次共 MAX_RETRIES 次尝试）。 */
export const MAX_RETRIES = 3;
/** 可重试的 HTTP 状态：限流与网关/服务端错误。 */
export const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
/** 流式生成空闲超时:两次 chunk 间隔超过此值则中断(防止服务端建立连接后挂死)。 */
export const STREAM_IDLE_TIMEOUT_MS = 120_000;
/** 流式生成整体超时:整个流式请求超过此值则中断。 */
export const STREAM_OVERALL_TIMEOUT_MS = 600_000;

/** 判断错误是否为可重试的瞬时错误（限流/网关/网络抖动/过载）。 */
export function isTransient(err: unknown): boolean {
  const e = err as { status?: number; code?: number | string } | undefined;
  const status =
    typeof e?.status === "number"
      ? e.status
      : typeof e?.code === "number"
        ? e.code
        : undefined;
  if (status !== undefined && RETRYABLE_STATUS.has(status)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  // DeepSeek 等的限流阀会以 401 "(governor)" / "rate" / "concurrency" 形式返回——这是瞬时限流不是密钥错误，应重试。
  // 但真正的密钥失效是 "api key ... is invalid"，不含 governor，不会被误重试。
  return /\b(429|500|502|503|504)\b|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|network|timeout|overloaded|unavailable|governor|too many request|rate.?limit|concurren/i.test(
    msg,
  );
}

/** 是否限流类错误（DeepSeek 等的限流阀/并发限制/429）——需要更多次、更长退避的重试。 */
export function isRateLimit(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /governor|\b429\b|too many request|rate.?limit|concurren/i.test(msg);
}

/** 指数退避重试（带抖动）；非瞬时错误或超次数直接抛出。限流类给更宽的重试预算（限流阀通常几秒后放行）。 */
export async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const rl = isRateLimit(err);
      const maxA = rl ? 5 : MAX_RETRIES; // 限流：最多 5 次；其它瞬时错误：3 次
      const base = rl ? 1200 : 400; // 限流退避从 1.2s 起，约 1.2/2.4/4.8/9.6s
      if (attempt >= maxA || !isTransient(err)) break;
      const delay = Math.round(base * 2 ** (attempt - 1) * (1 + Math.random() * 0.3));
      logger.debug(
        `${label} 第 ${attempt}/${maxA} 次失败（${err instanceof Error ? err.message : String(err)}）${rl ? "[限流]" : ""}，${delay}ms 后重试`,
      );
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

/** 把工具层的简化 schema（大写类型）转成标准 JSON Schema（小写类型）。 */
export function toJsonSchema(schema: ToolParameterSchema): Record<string, unknown> {
  const out: Record<string, unknown> = { type: schema.type.toLowerCase() };
  if (schema.description) out.description = schema.description;
  if (schema.enum) out.enum = schema.enum;
  if (schema.properties) {
    out.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([k, v]) => [k, toJsonSchema(v)]),
    );
  }
  if (schema.required) out.required = schema.required;
  if (schema.items) out.items = toJsonSchema(schema.items);
  return out;
}

/** 把 functionResponse 的结构化结果转成 OpenAI tool 消息需要的字符串。 */
export function stringifyToolResult(response: Record<string, unknown> | undefined): string {
  if (!response) return "";
  if (typeof response.output === "string") return response.output;
  if (response.output !== undefined) return JSON.stringify(response.output);
  if (typeof response.error === "string") return `错误：${response.error}`;
  if (response.error !== undefined) return `错误：${JSON.stringify(response.error)}`;
  return JSON.stringify(response);
}

/** OpenAI chat.completions 的消息体（宽松结构）。 */
type OpenAIMessage = Record<string, unknown>;

/**
 * LLM 调用层（OpenAI 兼容）。
 * 工具调用场景用流式 chat/completions 以获得打字机效果；历史压缩等一次性场景用非流式。
 * 两者都对建立连接做瞬时错误重试。
 * Stage 2: 支持注入外部 ModelAdapter（多模型路由），未注入时保持单模型行为。
 */
export interface LLMUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export class LLM {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly externalAdapter?: ModelAdapter;
  private lastUsage_: LLMUsage | null = null;
  private streamUsageOk = true; // 服务器若不认识 stream_options 则永久关闭，避免反复失败重试

  constructor(private readonly config: Config, adapter?: ModelAdapter) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.externalAdapter = adapter;
  }

  /** 最近一次调用的真实 token 用量（服务器不返回 usage 时为 null）。 */
  get lastUsage(): LLMUsage | null {
    return this.lastUsage_;
  }

  /** 本实例累计 token 用量（跨多次调用求和，供用量统计页展示）。 */
  private totalUsage_: LLMUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  get totalUsage(): LLMUsage {
    return this.totalUsage_;
  }
  private addUsage(u: LLMUsage): void {
    this.totalUsage_.promptTokens += u.promptTokens;
    this.totalUsage_.completionTokens += u.completionTokens;
    this.totalUsage_.totalTokens += u.totalTokens;
  }

  get model(): string {
    return this.externalAdapter?.model ?? this.config.model;
  }

  /** 非流式生成，用于历史压缩等一次性场景。 */
  async generate(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction?: string,
    signal?: AbortSignal,
  ): Promise<LLMResponse> {
    // 有外部适配器时委托给适配器
    if (this.externalAdapter) {
      const resp = await this.externalAdapter.generate(contents, declarations, systemInstruction, signal);
      // 之前直接 return resp，导致 RoutedLLM 多模型场景下 lastUsage_ 永不更新，
      // agent.contextTokens 恒为 0，token 级压缩彻底失效。这里从 resp.usage 回填。
      if (resp.usage) {
        this.lastUsage_ = resp.usage;
        this.addUsage(resp.usage);
      }
      return resp;
    }
    const body = this.buildBody(contents, declarations, systemInstruction, false);
    logger.debug(`请求模型 ${this.config.model}，contents=${contents.length} 段，工具=${declarations.length}`);
    const res = await withRetry(() => this.post(body, signal), "生成");
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    if (json.usage && typeof json.usage.prompt_tokens === "number") {
      this.lastUsage_ = {
        promptTokens: json.usage.prompt_tokens,
        completionTokens: json.usage.completion_tokens ?? 0,
        totalTokens: json.usage.total_tokens ?? json.usage.prompt_tokens,
      };
      this.addUsage(this.lastUsage_);
    }
    const choice = json.choices?.[0];
    const text = typeof choice?.message?.content === "string" ? choice.message.content : "";
    return {
      candidates: [{ content: { parts: [{ text }] }, finishReason: choice?.finish_reason }],
    };
  }

  /**
   * 流式生成（打字机效果）：返回分块响应的异步迭代器，上层边收边渲染。
   */
  async generateStream(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction?: string,
    signal?: AbortSignal,
  ): Promise<AsyncGenerator<LLMResponse>> {
    // 有外部适配器时委托给适配器
    if (this.externalAdapter) {
      // 之前直接 return adapter 的迭代器，导致流式场景下 lastUsage_ 永不更新。
      // 这里包裹一层：消费 adapter 的迭代器，遇到带 usage 的 chunk 时回填 lastUsage_，
      // 然后原样 yield 给上层（agent.ts）。
      const inner = await this.externalAdapter.generateStream(contents, declarations, systemInstruction, signal);
      const self = this;
      async function* wrap(): AsyncGenerator<LLMResponse> {
        for await (const chunk of inner) {
          if (chunk.usage) {
            self.lastUsage_ = chunk.usage;
            self.addUsage(chunk.usage);
          }
          yield chunk;
        }
      }
      return wrap();
    }
    const body = this.buildBody(contents, declarations, systemInstruction, true);
    logger.debug(
      `流式请求模型 ${this.config.model}，contents=${contents.length} 段，工具=${declarations.length}`,
    );
    return this.streamChat(body, signal);
  }

  /** 组装 chat/completions 请求体。 */
  private buildBody(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction: string | undefined,
    stream: boolean,
  ): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: this.config.model,
      messages: this.buildMessages(contents, systemInstruction),
      stream,
    };
    // 流式请求让服务器在最后一个块带回真实 token 用量（OpenAI 兼容协议）。
    if (stream && this.streamUsageOk) body.stream_options = { include_usage: true };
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

  /** 把中立的 Content[] 转成 OpenAI messages（含 assistant tool_calls 与 tool 结果）。 */
  private buildMessages(
    contents: LLMContent[],
    systemInstruction?: string,
  ): OpenAIMessage[] {
    const messages: OpenAIMessage[] = [];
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
        const msg: OpenAIMessage = { role: "assistant", content: text };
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
        // 带图片/视频的消息转成多模态 content 数组；纯文本保持字符串（兼容性最好）。
        // 图片走 image_url；视频走 video_url（OpenAI 兼容的原生视频格式，MiMo / Qwen-VL 等支持——模型直接读整段视频）。
        const media = parts.filter((p) => p.inlineData);
        if (media.length > 0) {
          const blocks: Array<Record<string, unknown>> = [];
          if (text.length > 0) blocks.push({ type: "text", text });
          for (const p of media) {
            const d = p.inlineData!;
            const url = `data:${d.mimeType};base64,${d.data}`;
            if (/^video\//.test(d.mimeType)) blocks.push({ type: "video_url", video_url: { url } });
            else blocks.push({ type: "image_url", image_url: { url } });
          }
          messages.push({ role: "user", content: blocks });
        } else if (text.length > 0) {
          messages.push({ role: "user", content: text });
        }
      }
    }
    return messages;
  }

  /** 发起一次 POST；非 2xx 抛带 status 的错误以便重试判断。 */
  private async post(body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
      },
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

  /**
   * 解析 SSE 流：文本增量即时产出，工具调用按 index 累积后在末尾产出。
   * 三类中断统一通过 controller.abort() 触发：外部 signal（用户中断）、整体超时、空闲超时。
   * 空闲超时用 Promise.race 让 reader.read() 与 timer 竞争，避免服务端挂死时永久阻塞。
   */
  private async *streamChat(
    body: Record<string, unknown>,
    signal?: AbortSignal,
  ): AsyncGenerator<LLMResponse> {
    // 统一控制器:外部中断 + 整体超时都通过它 abort fetch 与 reader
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

    // 整体超时:整个流式请求超过上限则中断
    const overallTimer = setTimeout(() => controller.abort(), STREAM_OVERALL_TIMEOUT_MS);
    cleanups.push(() => clearTimeout(overallTimer));

    let res: Response;
    try {
      res = await withRetry(() => this.post(body, controller.signal), "流式生成");
    } catch (err) {
      // 个别服务器不认识 stream_options：去掉重试一次，并记住以后不再带（token 用量退化为不可用）。
      const msg = String((err as Error)?.message ?? "");
      if (body.stream_options && /stream_options/i.test(msg)) {
        this.streamUsageOk = false;
        delete body.stream_options;
        try {
          res = await withRetry(() => this.post(body, controller.signal), "流式生成");
        } catch (err2) {
          cleanups.forEach((fn) => fn());
          throw err2;
        }
      } else {
        cleanups.forEach((fn) => fn());
        throw err;
      }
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
    // 按 tool_call 的 index 累积 id/name/arguments(本地服务器可能一次给全,也可能分片)。
    const toolAcc = new Map<number, { id?: string; name?: string; args: string }>();

    try {
      while (!done) {
        // 空闲超时:两次 chunk 间隔超过上限则中断(防止服务端建立连接后既不发包也不关闭)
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
            continue; // 忽略非 JSON(如心跳)
          }
          // usage 块通常在最后单独出现（choices 为空），必须在 choice 判空前捕获。
          if (json.usage && typeof json.usage.prompt_tokens === "number") {
            this.lastUsage_ = {
              promptTokens: json.usage.prompt_tokens,
              completionTokens: json.usage.completion_tokens ?? 0,
              totalTokens: json.usage.total_tokens ?? json.usage.prompt_tokens,
            };
            this.addUsage(this.lastUsage_);
          }
          const choice = json.choices?.[0];
          if (!choice) continue;
          const delta = choice.delta ?? {};

          if (typeof delta.content === "string" && delta.content.length > 0) {
            yield { candidates: [{ content: { parts: [{ text: delta.content }] } }] };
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
      // 任何出口(正常结束、空闲超时抛错、整体超时 abort、外部中断)都清理 reader 与定时器
      cleanups.forEach((fn) => fn());
      try {
        await reader.cancel();
      } catch {
        // reader 已关闭/已取消,忽略
      }
    }

    // 收尾:把累积的工具调用与结束原因一次性产出。
    const parts: LLMPart[] = [];
    for (const acc of toolAcc.values()) {
      let args: Record<string, unknown> = {};
      if (acc.args) {
        try {
          args = JSON.parse(acc.args) as Record<string, unknown>;
        } catch {
          args = {}; // 参数不完整/非法时兜底为空对象,交由工具层报参数错误
        }
      }
      parts.push({ functionCall: { id: acc.id, name: acc.name, args } });
    }
    yield { candidates: [{ content: { parts }, finishReason }] };
  }
}

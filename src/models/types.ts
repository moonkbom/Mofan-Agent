// 模型系统类型定义：多模型适配层与路由的核心接口。
// 面向国产大模型生态（通义千问/DeepSeek/智谱/Kimi/Ollama），统一为 OpenAI 兼容格式。

import type { LLMContent, LLMResponse, ToolDeclaration } from "../llm.js";

/** 模型提供商标识。 */
export type ModelProvider = "openai" | "dashscope" | "deepseek" | "zhipu" | "moonshot" | "ollama";

/** 任务类型，用于路由决策。 */
export type TaskType = "coding" | "reasoning" | "quick" | "unknown";

/** 单个模型配置。 */
export interface ModelConfig {
  /** 模型名称（传给 API 的 model 字段）。 */
  name: string;
  /** 提供商类型，决定适配器。 */
  provider: ModelProvider;
  /** API 基础地址（https://dashscope.aliyuncs.com/compatible-mode/v1 等）。 */
  baseUrl: string;
  /** API Key。 */
  apiKey?: string;
  /** 用途标签，供路由选择。 */
  roles: TaskType[];
  /** 优先级（越小越优先，同角色内按优先级排序）。 */
  priority: number;
  /** 是否启用。 */
  enabled: boolean;
  /** 模型描述（用于日志/调试）。 */
  description?: string;
}

/** 多模型配置集合。 */
export interface ModelsConfig {
  /** 默认模型（兜底）。 */
  default: string;
  /** 模型列表。 */
  models: ModelConfig[];
}

/** 模型适配器接口：每种提供商实现此接口，统一对外暴露 generate/generateStream。 */
export interface ModelAdapter {
  /** 模型名称。 */
  readonly model: string;
  /** 提供商类型。 */
  readonly provider: ModelProvider;

  /** 非流式生成。 */
  generate(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction?: string,
    signal?: AbortSignal,
  ): Promise<LLMResponse>;

  /** 流式生成。 */
  generateStream(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction?: string,
    signal?: AbortSignal,
  ): Promise<AsyncGenerator<LLMResponse>>;
}

/** 路由决策结果。 */
export interface RouteDecision {
  /** 选中的模型名称。 */
  model: string;
  /** 提供商类型。 */
  provider: ModelProvider;
  /** 适配器实例。 */
  adapter: ModelAdapter;
  /** 为什么选这个模型（调试用）。 */
  reason: string;
}

/** 任务分类结果。 */
export interface TaskClassification {
  type: TaskType;
  /** 置信度 0-1（基于关键词匹配的启发式估计）。 */
  confidence: number;
  /** 匹配到的关键词。 */
  keywords: string[];
}
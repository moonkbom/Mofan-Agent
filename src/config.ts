// 配置加载：从 .env 与 process.env 读取运行参数。
// 面向 OpenAI 兼容接口：默认对接本地服务，本地模型通常无需 API Key。
// dotenv 在模块导入时立即执行，确保后续代码能读到 .env 中的变量。
// 支持多模型配置（Stage 2 国产化适配）。

import dotenv from "dotenv";
import type { ModelsConfig } from "./models/types.js";
import { loadModelsConfig } from "./models/config.js";

// quiet: 关闭 dotenv 17+ 默认的启动日志，避免污染 CLI 输出。
dotenv.config({ quiet: true });

export interface Config {
  /** OpenAI 兼容接口地址，形如 http://127.0.0.1:8888/v1。 */
  baseUrl: string;
  /** 可选的 API Key；本地模型一般留空。 */
  apiKey?: string;
  /** 模型名称（单模型模式）。 */
  model: string;
  /** 可选的系统提示词，用于定制 Agent 的人设与行为。 */
  systemPrompt?: string;
  /** 多模型配置（Stage 2），存在时启用智能路由。 */
  modelsConfig?: ModelsConfig;
  /** 推理级别（OpenAI 兼容 reasoning_effort）："low" | "medium" | "high"；空/缺省 = 不指定，用模型默认。 */
  reasoningEffort?: string;
}

const DEFAULT_BASE_URL = "http://127.0.0.1:8888/v1";
const DEFAULT_MODEL = "Huihui-Qwen3-Coder-Next-abliterated-mlx-4bit";

/** 加载配置；均有合理默认值，缺失也能直接对接本地服务。 */
export function loadConfig(): Config {
  const baseUrl = (
    process.env.LLM_BASE_URL?.trim() ||
    process.env.OPENAI_BASE_URL?.trim() ||
    DEFAULT_BASE_URL
  ).replace(/\/+$/, "");

  const model =
    process.env.LLM_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || DEFAULT_MODEL;

  const apiKey =
    process.env.LLM_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim() || undefined;

  const systemPrompt = process.env.AGENT_SYSTEM_PROMPT?.trim() || undefined;

  // 多模型配置：只有配置了 LLM_API_KEY_<PROVIDER> 或 LLM_MODELS_<ALIAS>_NAME 时才启用
  const modelsConfig = hasModelsConfig() ? loadModelsConfig() : undefined;

  return { baseUrl, apiKey, model, systemPrompt, modelsConfig };
}

/** 检测是否配置了多模型环境变量。 */
function hasModelsConfig(): boolean {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("LLM_MODELS_") || key.startsWith("LLM_API_KEY_")) {
      return true;
    }
  }
  return false;
}

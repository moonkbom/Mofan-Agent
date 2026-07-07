// 多模型配置加载：从 .env 与内置默认值读取多个模型配置。
// 支持 5 类国产模型 + Ollama 本地模型 + 通用 OpenAI 兼容接口。
// 环境变量命名约定：LLM_MODELS_<NAME>_<KEY>（如 LLM_MODELS_QWEN_NAME=qwen-max）。

import type { ModelConfig, ModelsConfig, ModelProvider } from "./types.js";

/** 国产模型默认配置：无需用户额外配置即可使用（需填 API Key）。 */
const BUILTIN_MODELS: ModelConfig[] = [
  {
    name: "qwen-max",
    provider: "dashscope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    roles: ["coding", "reasoning"],
    priority: 1,
    enabled: false, // 默认禁用，需用户配置 API Key
    description: "通义千问 Max — 阿里云最强模型，适合复杂编码与推理",
  },
  {
    name: "qwen-plus",
    provider: "dashscope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    roles: ["coding", "reasoning"],
    priority: 2,
    enabled: false,
    description: "通义千问 Plus — 性能与成本平衡",
  },
  {
    name: "qwen-turbo",
    provider: "dashscope",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    roles: ["quick"],
    priority: 1,
    enabled: false,
    description: "通义千问 Turbo — 快速轻量任务",
  },
  {
    name: "deepseek-chat",
    provider: "deepseek",
    baseUrl: "https://api.deepseek.com/v1",
    roles: ["coding", "reasoning"],
    priority: 1,
    enabled: false,
    description: "DeepSeek V3 — 高性价比编程模型",
  },
  {
    name: "deepseek-reasoner",
    provider: "deepseek",
    baseUrl: "https://api.deepseek.com/v1",
    roles: ["reasoning"],
    priority: 0,
    enabled: false,
    description: "DeepSeek R1 — 深度推理模型",
  },
  {
    name: "glm-4-plus",
    provider: "zhipu",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    roles: ["coding", "reasoning"],
    priority: 2,
    enabled: false,
    description: "智谱 GLM-4 Plus — 综合能力均衡",
  },
  {
    name: "glm-4-flash",
    provider: "zhipu",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    roles: ["quick"],
    priority: 2,
    enabled: false,
    description: "智谱 GLM-4 Flash — 免费快速模型",
  },
  {
    name: "moonshot-v1-8k",
    provider: "moonshot",
    baseUrl: "https://api.moonshot.cn/v1",
    roles: ["coding"],
    priority: 3,
    enabled: false,
    description: "Kimi (月之暗面) — 擅长长文本处理",
  },
  {
    name: "qwen2.5-coder:7b",
    provider: "ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    roles: ["coding"],
    priority: 9,
    enabled: false,
    description: "Ollama 本地 Qwen2.5-Coder 7B — 离线可用",
  },
  {
    name: "qwen2.5:7b",
    provider: "ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    roles: ["quick"],
    priority: 9,
    enabled: false,
    description: "Ollama 本地 Qwen2.5 7B — 离线轻量",
  },
];

/**
 * 从环境变量加载多模型配置。
 * 格式：LLM_MODELS_<ALIAS>_NAME、LLM_MODELS_<ALIAS>_PROVIDER、LLM_MODELS_<ALIAS>_BASE_URL、
 *       LLM_MODELS_<ALIAS>_API_KEY、LLM_MODELS_<ALIAS>_ROLES、LLM_MODELS_<ALIAS>_PRIORITY
 * 例如：LLM_MODELS_QWEN_NAME=qwen-max, LLM_MODELS_QWEN_PROVIDER=dashscope,
 *       LLM_MODELS_QWEN_API_KEY=sk-xxx, LLM_MODELS_QWEN_ROLES=coding,reasoning
 *
 * 也可以直接设置 LLM_API_KEY_<PROVIDER> 来统一配置某提供商的 API Key：
 *   LLM_API_KEY_DASHSCOPE=sk-xxx  → 所有 dashscope 模型共享此 key
 *   LLM_API_KEY_DEEPSEEK=sk-xxx   → 所有 deepseek 模型共享此 key
 */
export function loadModelsConfig(): ModelsConfig {
  const providerKeys: Record<string, string | undefined> = {};
  for (const provider of ["DASHSCOPE", "DEEPSEEK", "ZHIPU", "MOONSHOT", "OLLAMA"]) {
    const key = process.env[`LLM_API_KEY_${provider}`]?.trim();
    if (key) providerKeys[provider] = key;
  }

  const models: ModelConfig[] = BUILTIN_MODELS.map((m) => {
    const model: ModelConfig = { ...m };
    // 每个提供商统一注入 API Key
    const providerKey = providerKeys[m.provider.toUpperCase()];
    if (providerKey) model.apiKey = providerKey;

    // 如果有环境变量覆盖（细粒度），用环境变量
    const envKey = `LLM_MODELS_${m.name.replace(/[.-]/g, "_").toUpperCase()}_API_KEY`;
    const envApiKey = process.env[envKey]?.trim();
    if (envApiKey) model.apiKey = envApiKey;

    // 如果模型有 API Key 则自动启用
    if (model.apiKey) model.enabled = true;
    return model;
  });

  // 处理用户自定义模型（通过 LLM_MODELS_<ALIAS>_* 环境变量）
  const customModels = parseCustomModels(providerKeys);
  models.push(...customModels);

  // 默认模型：优先使用环境变量 LLM_MODEL，其次第一个启用的模型，最后内置默认
  const defaultModel =
    process.env.LLM_MODEL?.trim() ||
    models.find((m) => m.enabled)?.name ||
    BUILTIN_MODELS[0]!.name;

  return { default: defaultModel, models };
}

/** 解析用户通过 LLM_MODELS_<ALIAS>_* 自定义的模型。 */
function parseCustomModels(providerKeys: Record<string, string | undefined>): ModelConfig[] {
  const models: ModelConfig[] = [];
  const aliases = new Set<string>();

  for (const key of Object.keys(process.env)) {
    const m = key.match(/^LLM_MODELS_(.+)_NAME$/i);
    if (m) aliases.add(m[1]!);
  }

  for (const alias of aliases) {
    const prefix = `LLM_MODELS_${alias}`;
    const name = process.env[`${prefix}_NAME`]?.trim();
    if (!name) continue;

    const provider = (process.env[`${prefix}_PROVIDER`]?.trim().toLowerCase() || "openai") as ModelProvider;
    const baseUrl = process.env[`${prefix}_BASE_URL`]?.trim() || "http://127.0.0.1:8888/v1";
    const apiKey = process.env[`${prefix}_API_KEY`]?.trim() || providerKeys[provider.toUpperCase()];
    const rolesStr = process.env[`${prefix}_ROLES`]?.trim() || "coding,reasoning";
    const roles = rolesStr.split(",").map((r) => r.trim()) as ("coding" | "reasoning" | "quick")[];
    const priority = parseInt(process.env[`${prefix}_PRIORITY`]?.trim() || "5", 10);

    models.push({
      name,
      provider,
      baseUrl,
      apiKey,
      roles: roles.length > 0 ? roles : ["coding"],
      priority,
      enabled: true,
      description: `用户自定义模型 (${alias})`,
    });
  }

  return models;
}

/** 获取所有已启用的模型。 */
export function getEnabledModels(config: ModelsConfig): ModelConfig[] {
  return config.models.filter((m) => m.enabled);
}

/** 按角色和优先级排序模型。 */
export function sortByRole(models: ModelConfig[], role: string): ModelConfig[] {
  return models
    .filter((m) => m.roles.includes(role as "coding" | "reasoning" | "quick"))
    .sort((a, b) => a.priority - b.priority);
}
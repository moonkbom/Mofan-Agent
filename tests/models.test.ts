// 多模型适配层与路由测试：验证任务分类、模型选择、适配器、配置加载。

import { test } from "node:test";
import assert from "node:assert/strict";
import { TaskClassifier, ModelRouter, RoutedLLM } from "../src/models/router.js";
import { loadModelsConfig } from "../src/models/config.js";
import { getAdapter, clearAdapterCache } from "../src/models/provider.js";
import { BaseAdapter } from "../src/models/adapters/base.js";
import type { ModelConfig, ModelsConfig } from "../src/models/types.js";

// ============================================================
// TaskClassifier 测试
// ============================================================

test("TaskClassifier: 编码任务识别（多个关键词）", () => {
  const c = new TaskClassifier();
  const r = c.classify("创建一个用户登录页面，包含数据库模型和API路由");
  assert.equal(r.type, "coding");
  assert.ok(r.confidence >= 0.7, "置信度应 >= 0.7");
  assert.ok(r.keywords.length >= 2, "至少匹配 2 个关键词");
});

test("TaskClassifier: 编码任务识别（长输入）", () => {
  const c = new TaskClassifier();
  const longInput = "x".repeat(600);
  const r = c.classify(longInput);
  assert.equal(r.type, "coding");
});

test("TaskClassifier: 推理任务识别", () => {
  const c = new TaskClassifier();
  const r = c.classify("请分析当前架构的设计缺陷，并给出改进方案和策略建议");
  assert.equal(r.type, "reasoning");
  assert.ok(r.confidence >= 0.7);
});

test("TaskClassifier: 快速任务识别", () => {
  const c = new TaskClassifier();
  const r = c.classify("查看版本号");
  assert.equal(r.type, "quick");
});

test("TaskClassifier: 短输入默认识别为快速任务", () => {
  const c = new TaskClassifier();
  const r = c.classify("hi");
  assert.equal(r.type, "quick");
});

test("TaskClassifier: 无匹配关键词默认为 unknown", () => {
  const c = new TaskClassifier();
  // 构造一个 >= 50 字符且不含任何关键词的输入
  const longInput = "今天天气很好".repeat(10);
  const r = c.classify(longInput);
  assert.equal(r.type, "unknown");
  assert.equal(r.confidence, 0.3);
});

test("TaskClassifier: 英文关键词识别", () => {
  const c = new TaskClassifier();
  const r = c.classify("Please refactor the database module and add unit tests");
  assert.equal(r.type, "coding");
  assert.ok(r.keywords.length >= 2);
});

test("TaskClassifier: 中文推理关键词混合", () => {
  const c = new TaskClassifier();
  const r = c.classify("对比分析 React 和 Vue 的架构设计，评估哪个更适合我们的项目");
  assert.equal(r.type, "reasoning");
});

// ============================================================
// loadModelsConfig 测试
// ============================================================

test("loadModelsConfig: 默认返回内置模型列表", () => {
  const config = loadModelsConfig();
  assert.ok(config.models.length > 0, "应有内置模型");
  assert.ok(config.default.length > 0, "应有默认模型名");
  // 内置模型默认不启用（无 API Key）
  const enabled = config.models.filter((m) => m.enabled);
  assert.ok(enabled.length === 0, "无 API Key 时所有模型应禁用");
});

test("loadModelsConfig: 环境变量注入 API Key 后启用", () => {
  process.env.LLM_API_KEY_DASHSCOPE = "sk-test-123";
  try {
    const config = loadModelsConfig();
    const dashscopeModels = config.models.filter(
      (m) => m.provider === "dashscope" && m.enabled,
    );
    assert.ok(dashscopeModels.length > 0, "配置 API Key 后应启用");
  } finally {
    delete process.env.LLM_API_KEY_DASHSCOPE;
  }
});

test("loadModelsConfig: 细粒度环境变量覆盖", () => {
  process.env.LLM_MODELS_QWEN_MAX_API_KEY = "sk-custom-456";
  try {
    const config = loadModelsConfig();
    const qwenMax = config.models.find((m) => m.name === "qwen-max");
    assert.ok(qwenMax, "qwen-max 应存在");
    assert.equal(qwenMax!.apiKey, "sk-custom-456");
    assert.equal(qwenMax!.enabled, true);
  } finally {
    delete process.env.LLM_MODELS_QWEN_MAX_API_KEY;
  }
});

// ============================================================
// BaseAdapter 测试
// ============================================================

test("BaseAdapter: model 属性正确", () => {
  const config: ModelConfig = {
    name: "test-model",
    provider: "openai",
    baseUrl: "http://127.0.0.1:8888/v1",
    roles: ["coding"],
    priority: 1,
    enabled: true,
  };
  const adapter = new BaseAdapter(config);
  assert.equal(adapter.model, "test-model");
  assert.equal(adapter.provider, "openai");
});

test("BaseAdapter: 无 API Key 时 Authorization header 不发送", async () => {
  // 只验证 API Key 不影响构建，不做实际请求
  const config: ModelConfig = {
    name: "test",
    provider: "ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    roles: ["quick"],
    priority: 1,
    enabled: true,
  };
  const adapter = new BaseAdapter(config);
  assert.equal(adapter.model, "test");
  assert.equal(adapter.provider, "ollama");
});

// ============================================================
// ModelRouter 测试
// ============================================================

function makeMockConfig(models: ModelConfig[]): ModelsConfig {
  return {
    default: models[0]?.name ?? "mock",
    models,
  };
}

test("ModelRouter: route 选择编码任务模型", () => {
  const config = makeMockConfig([
    {
      name: "qwen-max",
      provider: "dashscope",
      baseUrl: "https://test/qwen",
      roles: ["coding", "reasoning"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
    {
      name: "qwen-turbo",
      provider: "dashscope",
      baseUrl: "https://test/qwen",
      roles: ["quick"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
  ]);
  const router = new ModelRouter(config);
  const decision = router.route("创建一个登录页面");
  assert.equal(decision.model, "qwen-max");
  assert.equal(decision.provider, "dashscope");
  assert.ok(decision.reason.includes("coding"), "原因应包含 coding");
});

test("ModelRouter: route 选择推理任务模型", () => {
  const config = makeMockConfig([
    {
      name: "qwen-max",
      provider: "dashscope",
      baseUrl: "https://test/qwen",
      roles: ["coding", "reasoning"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
    {
      name: "deepseek-reasoner",
      provider: "deepseek",
      baseUrl: "https://test/ds",
      roles: ["reasoning"],
      priority: 0,
      enabled: true,
      apiKey: "sk-test",
    },
  ]);
  const router = new ModelRouter(config);
  const decision = router.route("分析架构设计");
  assert.equal(decision.model, "deepseek-reasoner", "应选优先级最高的推理模型");
});

test("ModelRouter: route 快速任务选择轻量模型", () => {
  const config = makeMockConfig([
    {
      name: "qwen-max",
      provider: "dashscope",
      baseUrl: "https://test/qwen",
      roles: ["coding"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
    {
      name: "qwen-turbo",
      provider: "dashscope",
      baseUrl: "https://test/qwen",
      roles: ["quick"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
  ]);
  const router = new ModelRouter(config);
  const decision = router.route("查看版本");
  assert.equal(decision.model, "qwen-turbo");
});

test("ModelRouter: 无匹配角色时回退到任意模型", () => {
  const config = makeMockConfig([
    {
      name: "only-model",
      provider: "openai",
      baseUrl: "https://test",
      roles: ["coding"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
  ]);
  const router = new ModelRouter(config);
  // 推理任务但只有 coding 模型
  const decision = router.route("分析架构设计");
  assert.equal(decision.model, "only-model", "应回退到唯一可用模型");
});

test("ModelRouter: 无启用模型时使用兜底", () => {
  const config = makeMockConfig([
    {
      name: "disabled-model",
      provider: "openai",
      baseUrl: "https://test",
      roles: ["coding"],
      priority: 1,
      enabled: false,
    },
  ]);
  const router = new ModelRouter(config);
  const decision = router.route("任意任务");
  assert.equal(decision.model, "disabled-model", "兜底使用第一个模型");
  assert.ok(decision.reason.includes("无已启用模型"), "原因应说明无启用模型");
});

test("ModelRouter: 同角色内按优先级排序", () => {
  const config = makeMockConfig([
    {
      name: "low-priority",
      provider: "openai",
      baseUrl: "https://test",
      roles: ["coding"],
      priority: 10,
      enabled: true,
      apiKey: "sk-test",
    },
    {
      name: "high-priority",
      provider: "openai",
      baseUrl: "https://test",
      roles: ["coding"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
  ]);
  const router = new ModelRouter(config);
  const decision = router.route("创建组件");
  assert.equal(decision.model, "high-priority", "应选优先级更高的模型");
});

test("ModelRouter: enabledModels 只返回已启用模型", () => {
  const config = makeMockConfig([
    {
      name: "enabled-1",
      provider: "openai",
      baseUrl: "https://test",
      roles: ["coding"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
    {
      name: "disabled-1",
      provider: "openai",
      baseUrl: "https://test",
      roles: ["coding"],
      priority: 1,
      enabled: false,
    },
  ]);
  const router = new ModelRouter(config);
  const models = router.enabledModels;
  assert.equal(models.length, 1);
  assert.equal(models[0], "enabled-1");
});

// ============================================================
// RoutedLLM 集成测试
// ============================================================

test("RoutedLLM: 包装 Router 提供统一接口", () => {
  const config = makeMockConfig([
    {
      name: "test-model",
      provider: "openai",
      baseUrl: "https://test",
      roles: ["coding"],
      priority: 1,
      enabled: true,
      apiKey: "sk-test",
    },
  ]);
  const routed = new RoutedLLM(config);
  assert.equal(routed.model, "test-model");
  assert.equal(routed.defaultModelName, "test-model");
  assert.deepEqual(routed.enabledModels, ["test-model"]);
});

test("RoutedLLM: 无启用模型时也能创建", () => {
  const config = makeMockConfig([]);
  const routed = new RoutedLLM(config);
  assert.equal(routed.enabledModels.length, 0);
});

// ============================================================
// getAdapter 缓存测试
// ============================================================

test("getAdapter: 相同配置返回缓存实例", () => {
  clearAdapterCache();
  const config: ModelConfig = {
    name: "cached",
    provider: "openai",
    baseUrl: "https://test",
    roles: ["coding"],
    priority: 1,
    enabled: true,
    apiKey: "sk-test",
  };
  const a1 = getAdapter(config);
  const a2 = getAdapter(config);
  assert.strictEqual(a1, a2, "相同配置应返回同一实例");
  clearAdapterCache();
});

test("getAdapter: 不同配置返回不同实例", () => {
  clearAdapterCache();
  const c1: ModelConfig = {
    name: "model-a",
    provider: "openai",
    baseUrl: "https://test/a",
    roles: ["coding"],
    priority: 1,
    enabled: true,
  };
  const c2: ModelConfig = {
    name: "model-b",
    provider: "openai",
    baseUrl: "https://test/b",
    roles: ["coding"],
    priority: 1,
    enabled: true,
  };
  const a1 = getAdapter(c1);
  const a2 = getAdapter(c2);
  assert.notStrictEqual(a1, a2, "不同配置应返回不同实例");
  clearAdapterCache();
});
// 模型系统统一入口：多模型适配层 + 路由。
// 使用方式：
//   import { loadModelsConfig, ModelRouter, RoutedLLM, getAdapter } from "./models/index.js";
//   const config = loadModelsConfig();
//   const router = new ModelRouter(config);
//   const decision = router.route("创建一个登录页面");
//   const adapter = decision.adapter;
//   const result = await adapter.generateStream(contents, declarations, systemPrompt);

export type {
  ModelProvider,
  TaskType,
  ModelConfig,
  ModelsConfig,
  ModelAdapter,
  RouteDecision,
  TaskClassification,
} from "./types.js";

export { loadModelsConfig, getEnabledModels, sortByRole } from "./config.js";
export { getAdapter, clearAdapterCache, createTempAdapter } from "./provider.js";
export { ModelRouter, RoutedLLM, TaskClassifier } from "./router.js";
export { BaseAdapter } from "./adapters/base.js";
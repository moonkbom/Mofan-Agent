// 模型适配器工厂：根据提供商类型创建对应的适配器实例。
// 目前国产大模型基本都支持 OpenAI 兼容格式，仅需配置 baseUrl + API Key。
// 未来若某提供商有不兼容格式，在此按需扩展。

import type { ModelAdapter, ModelConfig } from "./types.js";
import { BaseAdapter } from "./adapters/base.js";

/** 适配器工厂缓存，避免重复创建。 */
const adapterCache = new Map<string, ModelAdapter>();

/** 创建或获取缓存的适配器实例。 */
export function getAdapter(config: ModelConfig): ModelAdapter {
  const key = `${config.provider}:${config.name}:${config.baseUrl}`;
  const cached = adapterCache.get(key);
  if (cached) return cached;

  const adapter = createAdapter(config);
  adapterCache.set(key, adapter);
  return adapter;
}

/** 清除适配器缓存（测试用）。 */
export function clearAdapterCache(): void {
  adapterCache.clear();
}

/** 根据配置创建适配器。 */
function createAdapter(config: ModelConfig): ModelAdapter {
  // 目前所有提供商都走 OpenAI 兼容基础适配器，仅 auth header 略有差异
  return new BaseAdapter(config);
}

/** 快速创建临时适配器（用于 Router 的 fallback 场景，不缓存）。 */
export function createTempAdapter(config: ModelConfig): ModelAdapter {
  return new BaseAdapter(config);
}

/** 获取某提供商的适配器数量。 */
export { BaseAdapter };
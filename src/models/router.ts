// 多模型路由器：根据任务类型自动选择最优模型，支持 fallback 链。
// 任务分类基于关键词 + 启发式规则，无需额外 LLM 调用，响应 <1ms。

import type { LLMContent, LLMResponse, ToolDeclaration } from "../llm.js";
import type {
  ModelAdapter,
  ModelConfig,
  ModelsConfig,
  RouteDecision,
  TaskClassification,
  TaskType,
} from "./types.js";
import { getAdapter } from "./provider.js";
import { getEnabledModels, sortByRole } from "./config.js";
import { logger } from "../logger.js";

/** 编码任务关键词：代码生成/修改/调试/重构/测试。 */
const CODING_KEYWORDS = [
  "创建", "修改", "重构", "修复", "实现", "添加", "删除", "优化", "调整",
  "代码", "函数", "类", "组件", "模块", "接口", "路由", "中间件", "数据库",
  "前端", "后端", "页面", "UI", "API", "SQL", "查询", "验证", "测试",
  "create", "modify", "refactor", "fix", "implement", "add", "delete", "optimize",
  "code", "function", "class", "component", "module", "interface", "route",
  "middleware", "database", "frontend", "backend", "api", "sql", "query",
  "validate", "test", "build", "deploy", "config", "重构", "修复",
  "编写", "开发", "install", "npm", "import", "export", "type", "async",
  "循环", "并发", "异步", "死锁", "锁", "channel", "goroutine", "协程",
];

/** 推理任务关键词：分析/设计/架构/解释/为什么。 */
const REASONING_KEYWORDS = [
  "分析", "设计", "架构", "解释", "为什么", "原因", "方案", "策略",
  "对比", "评估", "建议", "规划", "原则", "权衡", "选择",
  "analyze", "design", "explain", "why", "reason", "strategy",
  "compare", "evaluate", "suggest", "plan", "principle", "tradeoff",
  "架构", "设计模式", "最佳实践", "审查", "review", "审计",
];

/** 快速任务关键词：简单查询/琐碎操作。 */
const QUICK_KEYWORDS = [
  "查一下", "快速", "简单", "列出", "显示", "查看", "help", "帮助",
  "时间", "日期", "当前", "版本", "状态", "统计", "数量",
  "quick", "fast", "simple", "list", "show", "display", "help",
  "time", "date", "version", "status", "count",
];

/** 任务分类器：基于关键词 + 启发式规则的轻量级分类。 */
export class TaskClassifier {
  /**
   * 分类用户输入的任务类型。
   * 返回分类类型 + 置信度 + 匹配到的关键词列表。
   */
  classify(input: string): TaskClassification {
    const lowerInput = input.toLowerCase();

    // 编码任务匹配
    const codingHits = CODING_KEYWORDS.filter((kw) => lowerInput.includes(kw.toLowerCase()));
    // 推理任务匹配
    const reasoningHits = REASONING_KEYWORDS.filter((kw) => lowerInput.includes(kw.toLowerCase()));
    // 快速任务匹配
    const quickHits = QUICK_KEYWORDS.filter((kw) => lowerInput.includes(kw.toLowerCase()));

    // 输入长度也作为辅助信号
    const isShortInput = input.length < 50;
    const isLongInput = input.length > 500;

    if (codingHits.length >= 2 || isLongInput) {
      return {
        type: "coding",
        confidence: Math.min(0.7 + codingHits.length * 0.1, 0.95),
        keywords: codingHits,
      };
    }

    if (reasoningHits.length >= 2) {
      return {
        type: "reasoning",
        confidence: Math.min(0.7 + reasoningHits.length * 0.1, 0.95),
        keywords: reasoningHits,
      };
    }

    if (quickHits.length >= 1 || isShortInput) {
      return {
        type: "quick",
        confidence: Math.min(0.7 + quickHits.length * 0.15, 0.95),
        keywords: quickHits,
      };
    }

    // 单一关键词匹配：按优先级
    if (codingHits.length === 1) {
      return { type: "coding", confidence: 0.5, keywords: codingHits };
    }
    if (reasoningHits.length === 1) {
      return { type: "reasoning", confidence: 0.5, keywords: reasoningHits };
    }

    // 默认：编码任务（最通用）
    return { type: "unknown", confidence: 0.3, keywords: [] };
  }
}

/** 模型路由器：根据任务类型 + 模型可用性做出路由决策。 */
export class ModelRouter {
  private readonly classifier: TaskClassifier;
  private readonly config: ModelsConfig;
  private readonly adapters = new Map<string, ModelAdapter>();

  constructor(config: ModelsConfig) {
    this.classifier = new TaskClassifier();
    this.config = config;
  }

  /** 获取默认模型名称。 */
  get defaultModel(): string {
    return this.config.default;
  }

  /** 获取所有已启用模型名称。 */
  get enabledModels(): string[] {
    return getEnabledModels(this.config).map((m) => m.name);
  }

  /**
   * 路由决策：根据用户输入选择最佳模型。
   * 返回路由决策：适配器实例 + 选择原因。
   */
  route(input: string): RouteDecision {
    const classification = this.classifier.classify(input);
    const enabledModels = getEnabledModels(this.config);

    logger.debug(
      `任务分类: ${classification.type} (置信度=${classification.confidence.toFixed(2)}, 关键词=[${classification.keywords.join(",")}])`,
    );

    // 没有启用任何模型：回退到兜底
    if (enabledModels.length === 0) {
      return this.fallbackDecision(classification.type, "无已启用模型，使用默认兜底");
    }

    // 按角色匹配
    let candidates = sortByRole(enabledModels, classification.type);

    // 如果该角色没有模型，回退到所有模型
    if (candidates.length === 0) {
      candidates = enabledModels.sort((a, b) => a.priority - b.priority);
    }

    const selected = candidates[0]!;
    const adapter = this.getOrCreateAdapter(selected);
    return {
      model: selected.name,
      provider: selected.provider,
      adapter,
      reason: `任务类型=${classification.type} (置信度=${classification.confidence.toFixed(2)}), 选择 ${selected.name} (${selected.provider})`,
    };
  }

  /**
   * 获取 fallback 链：当选中的模型失败时，依次尝试备用模型。
   * 返回一个异步迭代器，每次 yield 下一个备选模型。最后一个一定是兜底模型。
   */
  async *fallbackChain(
    _input: string,
    failedModel: string,
  ): AsyncGenerator<RouteDecision, void, unknown> {
    const enabledModels = getEnabledModels(this.config);

    // 排除已失败的模型
    const remaining = enabledModels
      .filter((m) => m.name !== failedModel)
      .sort((a, b) => a.priority - b.priority);

    for (const model of remaining) {
      const adapter = this.getOrCreateAdapter(model);
      yield {
        model: model.name,
        provider: model.provider,
        adapter,
        reason: `fallback: ${failedModel} 失败 → 尝试 ${model.name} (${model.provider})`,
      };
    }

    // 最终兜底：返回一个始终可用的 placeholder
    // 如果所有模型都失败，使用第一个（已缓存的）适配器
    if (remaining.length === 0) {
      const fallback = enabledModels[0];
      if (fallback) {
        const adapter = this.getOrCreateAdapter(fallback);
        yield {
          model: fallback.name,
          provider: fallback.provider,
          adapter,
          reason: `所有 fallback 已耗尽，回退到 ${fallback.name}`,
        };
      }
    }
  }

  /** 获取或创建适配器实例。 */
  private getOrCreateAdapter(config: ModelConfig): ModelAdapter {
    const key = `${config.provider}:${config.name}`;
    const cached = this.adapters.get(key);
    if (cached) return cached;
    const adapter = getAdapter(config);
    this.adapters.set(key, adapter);
    return adapter;
  }

  /** 兜底决策：没有启用模型时使用。 */
  private fallbackDecision(_taskType: TaskType, reason: string): RouteDecision {
    // 使用第一个模型配置（即使未启用）作为兜底
    const fallback = this.config.models[0]!;
    const adapter = this.getOrCreateAdapter(fallback);
    return {
      model: fallback.name,
      provider: fallback.provider,
      adapter,
      reason,
    };
  }

  /** 预热连接：并行 ping 所有已启用模型，减少首次调用延迟。 */
  async warmup(): Promise<void> {
    const enabled = getEnabledModels(this.config);
    await Promise.allSettled(
      enabled.map((model) => {
        const adapter = this.getOrCreateAdapter(model);
        // 发送一个最小的请求来预热连接
        return adapter
          .generate([{ role: "user", parts: [{ text: "ping" }] }], [], undefined)
          .catch(() => {
            // 预热失败不阻塞启动
          });
      }),
    );
    logger.debug(`已预热 ${enabled.length} 个模型连接`);
  }
}

/**
 * 智能路由 LLM 适配器：包装 Router，对外暴露统一的 generate/generateStream 接口，
 * 自动处理路由 + fallback。
 */
export class RoutedLLM implements ModelAdapter {
  private readonly router: ModelRouter;

  constructor(config: ModelsConfig) {
    this.router = new ModelRouter(config);
  }

  get model(): string {
    return this.router.defaultModel;
  }

  get provider(): "openai" {
    return "openai"; // 路由层统一标识
  }

  get defaultModelName(): string {
    return this.router.defaultModel;
  }

  get enabledModels(): string[] {
    return this.router.enabledModels;
  }

  /** 获取路由器实例（用于调试/预热）。 */
  getRouter(): ModelRouter {
    return this.router;
  }

  async generate(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction?: string,
    signal?: AbortSignal,
  ): Promise<LLMResponse> {
    // 反向往前找第一条含真实 text part 的 user 消息作为任务描述。
    // 工具结果按 OpenAI 兼容协议也以 role:"user" 包装（parts 只含 functionResponse，无 text），
    // 若取"最后一条 user" 会落到工具结果上 → input="" → isShortInput 命中 → 每轮都误路由到 quick。
    const input = extractTaskInput(contents);

    const decision = this.router.route(input);
    logger.debug(`路由: ${decision.reason}`);

    try {
      return await decision.adapter.generate(contents, declarations, systemInstruction, signal);
    } catch (err) {
      if (!isRetryable(err)) throw err;
      logger.warn(`模型 ${decision.model} 失败，尝试 fallback: ${err instanceof Error ? err.message : String(err)}`);

      // 尝试 fallback 链
      for await (const fallback of this.router.fallbackChain(input, decision.model)) {
        try {
          return await fallback.adapter.generate(contents, declarations, systemInstruction, signal);
        } catch (fallbackErr) {
          logger.warn(`fallback 模型 ${fallback.model} 也失败: ${fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr)}`);
        }
      }

      throw err; // 全部失败
    }
  }

  async generateStream(
    contents: LLMContent[],
    declarations: ToolDeclaration[],
    systemInstruction?: string,
    signal?: AbortSignal,
  ): Promise<AsyncGenerator<LLMResponse>> {
    // 同 generate：反向往前找真实 user 文本，避免被工具结果消息污染路由判断。
    const input = extractTaskInput(contents);

    const decision = this.router.route(input);
    logger.debug(`流式路由: ${decision.reason}`);

    try {
      return await decision.adapter.generateStream(contents, declarations, systemInstruction, signal);
    } catch (err) {
      if (!isRetryable(err)) throw err;
      logger.warn(`流式模型 ${decision.model} 失败，尝试 fallback: ${err instanceof Error ? err.message : String(err)}`);

      for await (const fallback of this.router.fallbackChain(input, decision.model)) {
        try {
          return await fallback.adapter.generateStream(contents, declarations, systemInstruction, signal);
        } catch (_fallbackErr) {
          logger.warn(`fallback 流式模型 ${fallback.model} 也失败`);
        }
      }

      throw err;
    }
  }
}

/**
 * 从 contents 反向提取任务描述：跳过工具结果消息（role:"user" + 只含 functionResponse part）。
 * 找到第一条含非空 text 的 user 消息即返回其 text；找不到返回空串。
 * 这样多轮工具调用场景下，每轮仍按用户最初的真实需求做路由，不会误判为 quick。
 *
 * 导出供测试直接验证提取行为：RoutedLLM.generate/generateStream 内部都用此函数。
 */
export function extractTaskInput(contents: LLMContent[]): string {
  for (let i = contents.length - 1; i >= 0; i--) {
    const c = contents[i]!;
    if (c.role !== "user") continue;
    const textPart = c.parts?.find((p) => typeof p.text === "string" && p.text.length > 0);
    if (textPart && typeof textPart.text === "string") return textPart.text;
  }
  return "";
}

/** 判断错误是否可重试（用于 fallback 决策）。 */
function isRetryable(err: unknown): boolean {
  const e = err as { status?: number } | undefined;
  if (e?.status && [429, 500, 502, 503, 504].includes(e.status)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /ECONNRESET|ETIMEDOUT|ENOTFOUND|fetch failed|network|timeout/i.test(msg);
}
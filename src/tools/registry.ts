// 工具注册表：统一注册、查找、执行工具，并把工具声明转换为 OpenAI tools 格式。
// execute 前用 JSON Schema 校验参数，拦截非法类型/缺失必填/枚举越界，统一错误格式。

import type { ToolDeclaration } from "../llm.js";
import type { Tool, ToolContext, ToolResult } from "./types.js";
import { builtinTools } from "./builtin.js";
import { validateArgs } from "./shared/validate.js";

export class ToolRegistry {
  private readonly tools = new Map<string, Tool>();
  private readonly ctx: ToolContext;
  // 延迟工具（工具搜索）：装了很多 MCP 工具时，不把它们的完整声明每轮都塞给模型（白吃上下文），
  // 只在系统提示里报名字，模型用 searchTools 按需启用。启用后恢复为正常声明。
  private readonly deferred = new Set<string>();

  constructor(ctx: ToolContext, tools: Tool[] = builtinTools) {
    this.ctx = ctx;
    for (const t of tools) {
      this.register(t);
    }
  }

  /** 把一批已注册工具标记为「延迟」（不进每轮声明，可被 searchTools 启用）。 */
  setDeferred(names: string[]): void {
    for (const n of names) if (this.tools.has(n)) this.deferred.add(n);
  }

  /** 启用一个延迟工具（此后进入正常声明）。返回是否原本处于延迟态。 */
  activate(name: string): boolean {
    return this.deferred.delete(name);
  }

  /** 延迟中的工具（名字+描述），供系统提示与 searchTools 使用。 */
  get deferredList(): Array<{ name: string; description: string }> {
    return [...this.deferred].map((n) => {
      const t = this.tools.get(n);
      return { name: n, description: (t && t.description) || "" };
    });
  }

  /** 注册一个工具，重名抛错以尽早暴露配置问题。 */
  register(tool: Tool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`工具已注册，名称冲突：${tool.name}`);
    }
    this.tools.set(tool.name, tool);
  }

  /** 是否已注册某工具名。 */
  has(name: string): boolean {
    return this.tools.has(name);
  }

  /** 注销一个工具（用于设置开关热插拔工具，不重建会话、不丢历史）。 */
  unregister(name: string): void {
    this.tools.delete(name);
  }

  /** 转换为中立的工具声明列表（不含延迟工具），供 LLM 层再转成具体提供商格式。 */
  get declarations(): ToolDeclaration[] {
    return Array.from(this.tools.values())
      .filter((t) => !this.deferred.has(t.name))
      .map((t) => ({
        name: t.name,
        description: t.description,
        parameters: t.parameters,
        ...(t.parametersJsonSchema ? { parametersJsonSchema: t.parametersJsonSchema } : {}),
      }));
  }

  /** 已注册工具名列表（不含延迟工具），用于系统提示词引导模型选用。 */
  get names(): string[] {
    return Array.from(this.tools.keys()).filter((n) => !this.deferred.has(n));
  }

  /** 按名执行工具；未知工具、参数校验失败、执行异常都转为失败的 ToolResult，不抛错打断循环。 */
  async execute(
    name: string,
    args: Record<string, unknown>,
  ): Promise<ToolResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      return { ok: false, output: `未知工具：${name}（可用：${this.names.join(", ")}）` };
    }
    this.deferred.delete(name); // 模型直接调了延迟工具 → 视为启用，照常执行（宽容处理）
    // 参数 JSON Schema 校验：拦截非法类型/缺失必填/枚举越界，错误含字段路径供模型纠错。
    const validation = validateArgs(tool.parameters, args);
    if (!validation.ok) {
      return {
        ok: false,
        output: `参数校验失败：\n${validation.errors.join("\n")}`,
      };
    }
    try {
      return await tool.execute(args, this.ctx);
    } catch (err) {
      return {
        ok: false,
        output: `工具执行异常：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}

/**
 * 「查找并启用扩展工具」元工具（对标 Codex 的 MCP tool search）。
 * 装了大量 MCP 工具时把它们设为延迟，模型需要某能力时先调它按关键词启用，避免每轮白吃上下文。
 */
export function makeToolSearchTool(registry: ToolRegistry): Tool {
  return {
    name: "searchTools",
    description:
      "按关键词查找并启用「未加载的扩展工具」（MCP 等）。当前工具列表里没有你需要的能力时，先用它搜（支持中英文关键词，如 pdf / 数据库 / slack），启用后即可直接调用。",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "关键词：工具名或用途的片段" },
      },
      required: ["query"],
    },
    async execute(args): Promise<ToolResult> {
      const q = String(args.query ?? "").toLowerCase().trim();
      if (!q) return { ok: false, output: "参数 query 必须为非空字符串" };
      const terms = q.split(/\s+/).filter(Boolean);
      const pool = registry.deferredList;
      if (pool.length === 0) return { ok: true, output: "没有待启用的扩展工具（全部已加载）。" };
      const hit = pool.filter(({ name, description }) => {
        const hay = (name + " " + description).toLowerCase();
        return terms.some((t) => hay.includes(t));
      }).slice(0, 8);
      if (hit.length === 0) {
        return {
          ok: true,
          output: `没匹配到「${q}」。待启用的扩展工具有：\n` + pool.map((p) => `- ${p.name}`).join("\n"),
        };
      }
      for (const h of hit) registry.activate(h.name);
      return {
        ok: true,
        output: "已启用以下工具（现在可以直接调用）：\n" + hit.map((h) => `- ${h.name}：${h.description.slice(0, 120)}`).join("\n"),
      };
    },
  };
}

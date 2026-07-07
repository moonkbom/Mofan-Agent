// 工具注册表：统一注册、查找、执行工具，并把工具声明转换为 OpenAI tools 格式。
// execute 前用 JSON Schema 校验参数，拦截非法类型/缺失必填/枚举越界，统一错误格式。

import type { ToolDeclaration } from "../llm.js";
import type { Tool, ToolContext, ToolResult } from "./types.js";
import { builtinTools } from "./builtin.js";
import { validateArgs } from "./shared/validate.js";

export class ToolRegistry {
  private readonly tools = new Map<string, Tool>();
  private readonly ctx: ToolContext;

  constructor(ctx: ToolContext, tools: Tool[] = builtinTools) {
    this.ctx = ctx;
    for (const t of tools) {
      this.register(t);
    }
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

  /** 转换为中立的工具声明列表，供 LLM 层再转成具体提供商格式。 */
  get declarations(): ToolDeclaration[] {
    return Array.from(this.tools.values()).map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.parameters,
      ...(t.parametersJsonSchema ? { parametersJsonSchema: t.parametersJsonSchema } : {}),
    }));
  }

  /** 已注册工具名列表，用于系统提示词引导模型选用。 */
  get names(): string[] {
    return Array.from(this.tools.keys());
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

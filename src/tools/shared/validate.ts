// 工具参数 JSON Schema 校验器：递归校验类型/必填/枚举/约束，返回含字段路径的错误列表。
// 零依赖实现，匹配 ToolParameterSchema（大写类型字面量）。
// 供 registry 在 execute 前统一校验，作为第一道防线；工具内部仍可保留业务级校验。
// 安全加固：
//   V1 additionalProperties:false：OBJECT 默认拒绝未知字段，防止参数注入。
//   V2 深度限制：递归深度上限 32，防止深度嵌套 JSON 栈溢出。
//   V3 约束校验：支持 minLength/maxLength/pattern/minimum/maximum。
//   V4 enum 错误消息不包含原始输入值（防 ANSI/控制字符注入）。

import type { ToolParameterSchema } from "../types.js";

/** 最大递归深度（防深度嵌套栈溢出，V2）。 */
const MAX_DEPTH = 32;

/** 校验结果：ok=true 通过；ok=false 时 errors 含字段路径与原因。 */
export type ValidationResult = { ok: true } | { ok: false; errors: string[] };

/** 校验 args 是否符合 schema。 */
export function validateArgs(
  schema: ToolParameterSchema,
  args: Record<string, unknown>,
): ValidationResult {
  const errors: string[] = [];
  validateNode(schema, args, "$", errors, 0);
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

/** 递归校验单个节点，错误追加到 errors。 */
function validateNode(
  schema: ToolParameterSchema,
  value: unknown,
  path: string,
  errors: string[],
  depth: number,
): void {
  // V2: 深度限制
  if (depth > MAX_DEPTH) {
    errors.push(`${path}: 嵌套深度超过上限 ${MAX_DEPTH}`);
    return;
  }

  if (schema.type === "OBJECT") {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      errors.push(`${path}: 期望 OBJECT，实际 ${typeName(value)}`);
      return;
    }
    const obj = value as Record<string, unknown>;
    // required 校验：缺失即报错
    if (schema.required) {
      for (const key of schema.required) {
        if (!(key in obj)) {
          errors.push(`${path}.${key}: 缺少必填字段`);
        }
      }
    }
    // V1: additionalProperties 显式为 false 时拒绝未知字段（防止参数注入）
    if (schema.properties) {
      if (schema.additionalProperties === false) {
        const known = new Set(Object.keys(schema.properties));
        for (const key of Object.keys(obj)) {
          if (!known.has(key)) {
            errors.push(`${path}.${key}: 未知字段（schema 未声明）`);
          }
        }
      }
      // 递归校验 properties：只校验存在的字段，缺失的可选字段不报错
      for (const [key, subSchema] of Object.entries(schema.properties)) {
        if (key in obj) {
          validateNode(subSchema, obj[key], `${path}.${key}`, errors, depth + 1);
        }
      }
    }
  } else if (schema.type === "ARRAY") {
    if (!Array.isArray(value)) {
      errors.push(`${path}: 期望 ARRAY，实际 ${typeName(value)}`);
      return;
    }
    if (schema.items) {
      for (let i = 0; i < value.length; i++) {
        validateNode(schema.items, value[i], `${path}[${i}]`, errors, depth + 1);
      }
    }
  } else if (schema.type === "STRING") {
    if (typeof value !== "string") {
      errors.push(`${path}: 期望 STRING，实际 ${typeName(value)}`);
      return;
    }
    // V3: 字符串约束
    if (typeof schema.minLength === "number" && value.length < schema.minLength) {
      errors.push(`${path}: 长度 ${value.length} 小于最小值 ${schema.minLength}`);
    }
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) {
      errors.push(`${path}: 长度 ${value.length} 大于最大值 ${schema.maxLength}`);
    }
    if (typeof schema.pattern === "string") {
      try {
        const re = new RegExp(schema.pattern);
        if (!re.test(value)) {
          errors.push(`${path}: 不匹配模式 ${schema.pattern}`);
        }
      } catch {
        // 无效 pattern 忽略（schema 配置错误，不阻塞校验）
      }
    }
    // V4: enum 错误不包含原始输入值（防注入）
    if (schema.enum && !schema.enum.includes(value)) {
      errors.push(`${path}: 值不在枚举范围 [${schema.enum.join(", ")}] 内`);
    }
  } else if (schema.type === "INTEGER") {
    if (typeof value !== "number" || !Number.isInteger(value)) {
      errors.push(`${path}: 期望 INTEGER，实际 ${typeName(value)}`);
      return;
    }
    // V3: 数值约束
    checkNumberBounds(schema, value, path, errors);
  } else if (schema.type === "NUMBER") {
    if (typeof value !== "number") {
      errors.push(`${path}: 期望 NUMBER，实际 ${typeName(value)}`);
      return;
    }
    checkNumberBounds(schema, value, path, errors);
  } else if (schema.type === "BOOLEAN") {
    if (typeof value !== "boolean") {
      errors.push(`${path}: 期望 BOOLEAN，实际 ${typeName(value)}`);
    }
  }
}

/** 检查数值的 minimum/maximum 约束（V3）。 */
function checkNumberBounds(
  schema: ToolParameterSchema,
  value: number,
  path: string,
  errors: string[],
): void {
  if (typeof schema.minimum === "number" && value < schema.minimum) {
    errors.push(`${path}: 值 ${value} 小于最小值 ${schema.minimum}`);
  }
  if (typeof schema.maximum === "number" && value > schema.maximum) {
    errors.push(`${path}: 值 ${value} 大于最大值 ${schema.maximum}`);
  }
}

/** 返回值的可读类型名，用于错误消息。 */
function typeName(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

// 工具参数 JSON Schema 校验器：递归校验类型/必填/枚举，返回含字段路径的错误列表。
// 零依赖实现，匹配 ToolParameterSchema（大写类型字面量）。
// 供 registry 在 execute 前统一校验，作为第一道防线；工具内部仍可保留业务级校验。

import type { ToolParameterSchema } from "../types.js";

/** 校验结果：ok=true 通过；ok=false 时 errors 含字段路径与原因。 */
export type ValidationResult = { ok: true } | { ok: false; errors: string[] };

/** 校验 args 是否符合 schema。 */
export function validateArgs(
  schema: ToolParameterSchema,
  args: Record<string, unknown>,
): ValidationResult {
  const errors: string[] = [];
  validateNode(schema, args, "$", errors);
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

/** 递归校验单个节点，错误追加到 errors。 */
function validateNode(
  schema: ToolParameterSchema,
  value: unknown,
  path: string,
  errors: string[],
): void {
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
    // 递归校验 properties：只校验存在的字段，缺失的可选字段不报错
    if (schema.properties) {
      for (const [key, subSchema] of Object.entries(schema.properties)) {
        if (key in obj) {
          validateNode(subSchema, obj[key], `${path}.${key}`, errors);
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
        validateNode(schema.items, value[i], `${path}[${i}]`, errors);
      }
    }
  } else if (schema.type === "STRING") {
    if (typeof value !== "string") {
      errors.push(`${path}: 期望 STRING，实际 ${typeName(value)}`);
      return;
    }
    if (schema.enum && !schema.enum.includes(value)) {
      errors.push(`${path}: 值「${value}」不在枚举范围 [${schema.enum.join(", ")}] 内`);
    }
  } else if (schema.type === "INTEGER") {
    if (typeof value !== "number" || !Number.isInteger(value)) {
      errors.push(`${path}: 期望 INTEGER，实际 ${typeName(value)}`);
    }
  } else if (schema.type === "NUMBER") {
    if (typeof value !== "number") {
      errors.push(`${path}: 期望 NUMBER，实际 ${typeName(value)}`);
    }
  } else if (schema.type === "BOOLEAN") {
    if (typeof value !== "boolean") {
      errors.push(`${path}: 期望 BOOLEAN，实际 ${typeName(value)}`);
    }
  }
}

/** 返回值的可读类型名，用于错误消息。 */
function typeName(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

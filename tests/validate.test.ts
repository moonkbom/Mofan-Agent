// validate.ts 单元测试：覆盖类型校验、必填校验、枚举校验、嵌套校验、错误路径。

import { test } from "node:test";
import assert from "node:assert/strict";
import { validateArgs } from "../src/tools/shared/validate.js";
import type { ToolParameterSchema } from "../src/tools/types.js";

// ============================================================
// 类型校验
// ============================================================

test("validateArgs: STRING 类型匹配通过", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { name: { type: "STRING" } },
    required: ["name"],
  };
  const r = validateArgs(schema, { name: "hello" });
  assert.equal(r.ok, true);
});

test("validateArgs: STRING 类型不匹配报错", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { name: { type: "STRING" } },
    required: ["name"],
  };
  const r = validateArgs(schema, { name: 123 });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /期望 STRING/);
});

test("validateArgs: INTEGER 类型匹配通过", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { count: { type: "INTEGER" } },
    required: ["count"],
  };
  assert.equal(validateArgs(schema, { count: 42 }).ok, true);
});

test("validateArgs: INTEGER 拒绝非整数", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { count: { type: "INTEGER" } },
    required: ["count"],
  };
  const r = validateArgs(schema, { count: 3.14 });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /期望 INTEGER/);
});

test("validateArgs: INTEGER 拒绝字符串", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { count: { type: "INTEGER" } },
    required: ["count"],
  };
  const r = validateArgs(schema, { count: "42" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /期望 INTEGER/);
});

test("validateArgs: NUMBER 类型匹配（含整数与小数）", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { pi: { type: "NUMBER" } },
    required: ["pi"],
  };
  assert.equal(validateArgs(schema, { pi: 3.14 }).ok, true);
  assert.equal(validateArgs(schema, { pi: 3 }).ok, true);
});

test("validateArgs: NUMBER 拒绝字符串", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { pi: { type: "NUMBER" } },
    required: ["pi"],
  };
  const r = validateArgs(schema, { pi: "3.14" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /期望 NUMBER/);
});

test("validateArgs: BOOLEAN 类型匹配通过", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { flag: { type: "BOOLEAN" } },
    required: ["flag"],
  };
  assert.equal(validateArgs(schema, { flag: true }).ok, true);
  assert.equal(validateArgs(schema, { flag: false }).ok, true);
});

test("validateArgs: BOOLEAN 拒绝非布尔值", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { flag: { type: "BOOLEAN" } },
    required: ["flag"],
  };
  const r = validateArgs(schema, { flag: "true" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /期望 BOOLEAN/);
});

// ============================================================
// 必填校验
// ============================================================

test("validateArgs: 缺少必填字段报错", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: { name: { type: "STRING" } },
    required: ["name"],
  };
  const r = validateArgs(schema, {});
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /缺少必填字段/);
});

test("validateArgs: 可选字段缺失不报错", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      name: { type: "STRING" },
      age: { type: "INTEGER" },
    },
    required: ["name"],
  };
  assert.equal(validateArgs(schema, { name: "Alice" }).ok, true);
});

test("validateArgs: 多个必填字段都缺失", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      a: { type: "STRING" },
      b: { type: "STRING" },
    },
    required: ["a", "b"],
  };
  const r = validateArgs(schema, {});
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.errors.length, 2);
});

// ============================================================
// 枚举校验
// ============================================================

test("validateArgs: 枚举值合法通过", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      color: { type: "STRING", enum: ["red", "green", "blue"] },
    },
    required: ["color"],
  };
  assert.equal(validateArgs(schema, { color: "red" }).ok, true);
});

test("validateArgs: 枚举值非法报错", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      color: { type: "STRING", enum: ["red", "green", "blue"] },
    },
    required: ["color"],
  };
  const r = validateArgs(schema, { color: "yellow" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /不在枚举范围/);
});

// ============================================================
// 嵌套校验
// ============================================================

test("validateArgs: 嵌套 OBJECT 校验通过", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      user: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          age: { type: "INTEGER" },
        },
        required: ["name"],
      },
    },
    required: ["user"],
  };
  assert.equal(validateArgs(schema, { user: { name: "Alice", age: 30 } }).ok, true);
});

test("validateArgs: 嵌套 OBJECT 类型错误报错（含路径）", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      user: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
        },
        required: ["name"],
      },
    },
    required: ["user"],
  };
  const r = validateArgs(schema, { user: "not an object" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /\$\.user: 期望 OBJECT/);
});

test("validateArgs: 嵌套字段类型错误含完整路径", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      user: {
        type: "OBJECT",
        properties: {
          age: { type: "INTEGER" },
        },
        required: ["age"],
      },
    },
    required: ["user"],
  };
  const r = validateArgs(schema, { user: { age: "thirty" } });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /\$\.user\.age: 期望 INTEGER/);
});

test("validateArgs: ARRAY 嵌套校验通过", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      items: {
        type: "ARRAY",
        items: { type: "STRING" },
      },
    },
    required: ["items"],
  };
  assert.equal(validateArgs(schema, { items: ["a", "b", "c"] }).ok, true);
});

test("validateArgs: ARRAY 元素类型错误含索引路径", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      items: {
        type: "ARRAY",
        items: { type: "STRING" },
      },
    },
    required: ["items"],
  };
  const r = validateArgs(schema, { items: ["a", 123, "c"] });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /\$\.items\[1\]: 期望 STRING/);
});

test("validateArgs: ARRAY 非数组报错", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      items: {
        type: "ARRAY",
        items: { type: "STRING" },
      },
    },
    required: ["items"],
  };
  const r = validateArgs(schema, { items: "not array" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /期望 ARRAY/);
});

// ============================================================
// 顶层类型校验
// ============================================================

test("validateArgs: 顶层非 OBJECT 报错", () => {
  const schema: ToolParameterSchema = { type: "OBJECT" };
  const r = validateArgs(schema, "not object" as unknown as Record<string, unknown>);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /\$: 期望 OBJECT/);
});

test("validateArgs: null 顶层报错", () => {
  const schema: ToolParameterSchema = { type: "OBJECT" };
  const r = validateArgs(schema, null as unknown as Record<string, unknown>);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /null/);
});

test("validateArgs: 数组顶层报错（OBJECT 期望）", () => {
  const schema: ToolParameterSchema = { type: "OBJECT" };
  const r = validateArgs(schema, [1, 2] as unknown as Record<string, unknown>);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /array/);
});

// ============================================================
// 综合场景
// ============================================================

test("validateArgs: 空对象无 required 通过", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {},
    required: [],
  };
  assert.equal(validateArgs(schema, {}).ok, true);
});

test("validateArgs: 多错误聚合返回", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      name: { type: "STRING" },
      age: { type: "INTEGER" },
    },
    required: ["name", "age"],
  };
  const r = validateArgs(schema, { name: 123, age: "old" });
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.errors.length, 2);
});

test("validateArgs: 实际工具 schema（readFile）通过", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      path: { type: "STRING", description: "文件路径" },
      offset: { type: "INTEGER", description: "起始行号" },
      limit: { type: "INTEGER", description: "最多行数" },
    },
    required: ["path"],
  };
  assert.equal(validateArgs(schema, { path: "/tmp/test.txt" }).ok, true);
  assert.equal(validateArgs(schema, { path: "/tmp/test.txt", offset: 10, limit: 50 }).ok, true);
});

test("validateArgs: 实际工具 schema（readFile）缺少 path 报错", () => {
  const schema: ToolParameterSchema = {
    type: "OBJECT",
    properties: {
      path: { type: "STRING", description: "文件路径" },
    },
    required: ["path"],
  };
  const r = validateArgs(schema, {});
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.errors[0]!, /\$\.path: 缺少必填字段/);
});

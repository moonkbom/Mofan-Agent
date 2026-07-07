import { test } from "node:test";
import assert from "node:assert/strict";
import { makePlanner, PLAN_INSTRUCTION } from "../src/runtime.js";
import type { LLM } from "../src/llm.js";

test("planner exposes only read-only tools", () => {
  const planner = makePlanner({} as unknown as LLM, process.cwd());
  const names = planner.toolNames;
  // 有只读工具
  for (const t of ["readFile", "grep", "glob", "listFiles", "gitInfo", "webSearch"]) {
    assert.ok(names.includes(t), `应包含只读工具 ${t}`);
  }
  // 没有任何改动/执行类工具
  for (const t of ["writeFile", "editFile", "multiEdit", "applyPatch", "executeCommand", "bgStart", "gitCommit", "delegate"]) {
    assert.ok(!names.includes(t), `不应包含 ${t}`);
  }
});

test("PLAN_INSTRUCTION tells the model to only plan", () => {
  assert.ok(PLAN_INSTRUCTION.includes("计划模式"));
  assert.ok(PLAN_INSTRUCTION.includes("不"));
});

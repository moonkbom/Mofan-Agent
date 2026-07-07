// 审计日志测试：验证 AuditLogger 落盘、Agent 集成记录工具调用。

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { AuditLogger, truncateForAudit } from "../src/audit.js";
import { Agent } from "../src/agent.js";
import { ToolRegistry } from "../src/tools/registry.js";
import type { LLM } from "../src/llm.js";

type Chunk = { candidates?: Array<{ content?: { parts?: unknown[] }; finishReason?: string }> };

function callChunk(name: string, args: Record<string, unknown>): Chunk {
  const parts = [{ functionCall: { name, args } }];
  return { candidates: [{ content: { parts }, finishReason: "STOP" }] };
}

function textChunk(t: string): Chunk {
  return { candidates: [{ content: { parts: [{ text: t }] }, finishReason: "STOP" }] };
}

function mockLLM(script: Chunk[][]) {
  let i = 0;
  const llm = {
    model: "mock",
    async generateStream() {
      const step = script[Math.min(i++, script.length - 1)]!;
      return (async function* () {
        for (const c of step) yield c;
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "" }] } }] };
    },
  } as unknown as LLM;
  return { llm };
}

/** 读取 JSON Lines 文件并解析为数组。 */
async function readAuditLog(filePath: string): Promise<Record<string, unknown>[]> {
  const content = await fs.readFile(filePath, "utf-8");
  return content
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

// ============================================================
// AuditLogger 单元测试
// ============================================================

test("AuditLogger: 落盘到指定文件并追加写入", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "audit-"));
  try {
    const logFile = path.join(dir, "audit.log");
    const logger = new AuditLogger({ cwd: dir, filePath: logFile });
    logger.log({
      timestamp: "2026-07-02T00:00:00.000Z",
      tool: "readFile",
      args: { path: "test.txt" },
      outcome: "success",
      outputLength: 10,
    });
    logger.log({
      timestamp: "2026-07-02T00:00:01.000Z",
      tool: "writeFile",
      args: { path: "out.txt", content: "hello" },
      outcome: "success",
      outputLength: 5,
    });
    await logger.flush();
    const entries = await readAuditLog(logFile);
    assert.equal(entries.length, 2, "应有两条记录");
    assert.equal(entries[0]!.tool, "readFile");
    assert.equal(entries[1]!.tool, "writeFile");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("AuditLogger: 自动创建父目录", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "audit-"));
  try {
    const logFile = path.join(dir, "sub", "deep", "audit.log");
    const logger = new AuditLogger({ cwd: dir, filePath: logFile });
    logger.log({
      timestamp: "2026-07-02T00:00:00.000Z",
      tool: "test",
      args: {},
      outcome: "success",
    });
    await logger.flush();
    const stat = await fs.stat(logFile);
    assert.ok(stat.isFile(), "文件应存在");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("AuditLogger: enabled=false 时不写入", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "audit-"));
  try {
    const logFile = path.join(dir, "audit.log");
    const logger = new AuditLogger({ cwd: dir, filePath: logFile, enabled: false });
    logger.log({
      timestamp: "2026-07-02T00:00:00.000Z",
      tool: "test",
      args: {},
      outcome: "success",
    });
    await logger.flush();
    await assert.rejects(fs.stat(logFile), /ENOENT/, "文件不应存在");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("AuditLogger: 默认路径为 .agent/audit.log", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "audit-"));
  try {
    const logger = new AuditLogger({ cwd: dir });
    logger.log({
      timestamp: "2026-07-02T00:00:00.000Z",
      tool: "test",
      args: {},
      outcome: "success",
    });
    await logger.flush();
    const expectedPath = path.join(dir, ".agent", "audit.log");
    const stat = await fs.stat(expectedPath);
    assert.ok(stat.isFile(), "应写到 .agent/audit.log");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ============================================================
// truncateForAudit 单元测试
// ============================================================

test("truncateForAudit: 短内容不截断", () => {
  assert.equal(truncateForAudit("hello", 2000), "hello");
});

test("truncateForAudit: 超长内容截断并追加标记", () => {
  const long = "x".repeat(3000);
  const truncated = truncateForAudit(long, 2000);
  assert.ok(truncated.length < long.length, "应被截断");
  assert.ok(truncated.includes("已截断"), "应含截断标记");
  assert.ok(truncated.includes("3000"), "应含原始长度");
});

// ============================================================
// Agent 集成测试：验证工具调用被审计记录
// ============================================================

test("S1-9: Agent 工具调用成功时记录 success", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-audit-"));
  try {
    const logFile = path.join(dir, "audit.log");
    const auditLogger = new AuditLogger({ cwd: dir, filePath: logFile });
    const { llm } = mockLLM([
      [callChunk("listFiles", { dir: "." })],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      auditLogger,
    });
    for await (const _ of agent.run("列文件")) {
      /* drain */
    }
    await auditLogger.flush();

    const entries = await readAuditLog(logFile);
    assert.equal(entries.length, 1, "应记录一次工具调用");
    assert.equal(entries[0]!.tool, "listFiles");
    assert.equal(entries[0]!.outcome, "success");
    assert.ok(entries[0]!.timestamp, "应有时间戳");
    assert.ok(typeof entries[0]!.durationMs === "number", "应有耗时");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("S1-9: Agent 工具调用被拒绝时记录 rejected", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-audit-"));
  try {
    const logFile = path.join(dir, "audit.log");
    const auditLogger = new AuditLogger({ cwd: dir, filePath: logFile });
    const { llm } = mockLLM([
      [callChunk("writeFile", { path: "t.txt", content: "x" })],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      auditLogger,
      checkPermission: () => "deny",
    });
    for await (const _ of agent.run("写文件")) {
      /* drain */
    }
    await auditLogger.flush();

    const entries = await readAuditLog(logFile);
    assert.equal(entries.length, 1, "应记录一次拒绝");
    assert.equal(entries[0]!.tool, "writeFile");
    assert.equal(entries[0]!.outcome, "rejected");
    assert.ok(entries[0]!.rejectReason, "应有拒绝原因");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("S1-9: Agent 工具调用失败时记录 error", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-audit-"));
  try {
    const logFile = path.join(dir, "audit.log");
    const auditLogger = new AuditLogger({ cwd: dir, filePath: logFile });
    // 调用一个不存在的文件路径，readFile 会失败
    const { llm } = mockLLM([
      [callChunk("readFile", { path: "nonexistent.txt" })],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      auditLogger,
    });
    for await (const _ of agent.run("读不存在的文件")) {
      /* drain */
    }
    await auditLogger.flush();

    const entries = await readAuditLog(logFile);
    assert.equal(entries.length, 1);
    assert.equal(entries[0]!.tool, "readFile");
    assert.equal(entries[0]!.outcome, "error");
    assert.ok(entries[0]!.outputLength! > 0, "应有错误输出");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("S1-9: 并行工具调用全部被审计记录", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-audit-"));
  try {
    const logFile = path.join(dir, "audit.log");
    const auditLogger = new AuditLogger({ cwd: dir, filePath: logFile });
    // 三个并行调用
    const { llm } = mockLLM([
      [
        callChunk("listFiles", { dir: "." }),
        callChunk("listFiles", { dir: "." }),
        callChunk("listFiles", { dir: "." }),
      ],
      [textChunk("done")],
    ]);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      auditLogger,
    });
    for await (const _ of agent.run("并行列文件")) {
      /* drain */
    }
    await auditLogger.flush();

    const entries = await readAuditLog(logFile);
    assert.equal(entries.length, 3, "应记录三次工具调用");
    for (const e of entries) {
      assert.equal(e.tool, "listFiles");
      assert.equal(e.outcome, "success");
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

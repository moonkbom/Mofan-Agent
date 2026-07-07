import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import {
  saveSession,
  loadSession,
  listSessions,
  latestSession,
  searchSessions,
  deleteSession,
} from "../src/session.js";
import type { LLMContent } from "../src/llm.js";

test("multi-session save / load / list / search / isolation", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-sess-"));
  process.env.AGENT_SESSION_DIR = dir;
  try {
    const cwd = "/proj/x";
    assert.equal(await latestSession(cwd), null);
    assert.deepEqual(await listSessions(cwd), []);

    const h1: LLMContent[] = [
      { role: "user", parts: [{ text: "关于登录功能" }] },
      { role: "model", parts: [{ text: "好的" }] },
    ];
    const h2: LLMContent[] = [
      { role: "user", parts: [{ text: "关于支付功能" }] },
      { role: "model", parts: [{ text: "收到" }] },
    ];
    await saveSession(cwd, "s1", h1); // 自动推导标题
    await saveSession(cwd, "s2", h2, "支付会话"); // 显式标题

    const metas = await listSessions(cwd);
    assert.equal(metas.length, 2);
    assert.equal(metas.find((m) => m.id === "s2")?.title, "支付会话");
    assert.ok(metas.find((m) => m.id === "s1")?.title.includes("登录"));

    const loaded = await loadSession(cwd, "s1");
    assert.ok(loaded);
    assert.equal(loaded!.history.length, 2);

    const hits = await searchSessions(cwd, "支付");
    assert.equal(hits.length, 1);
    assert.equal(hits[0]!.id, "s2");

    // 不同 cwd 隔离
    assert.equal(await loadSession("/other/cwd", "s1"), null);
  } finally {
    delete process.env.AGENT_SESSION_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("搜索索引：文件更新后能搜到新内容，删除后出索引", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-searchidx-"));
  process.env.AGENT_SESSION_DIR = dir;
  try {
    const cwd = "/idx/cwd";
    await saveSession(cwd, "x1", [
      { role: "user", parts: [{ text: "第一版内容 alpha" }] },
      { role: "model", parts: [{ text: "好的" }] },
    ], "对话一");
    assert.equal((await searchSessions(cwd, "alpha")).length, 1);
    assert.equal((await searchSessions(cwd, "beta")).length, 0);
    // 更新同一会话 → mtime 变化 → 索引应刷新
    await new Promise((r) => setTimeout(r, 20));
    await saveSession(cwd, "x1", [
      { role: "user", parts: [{ text: "第二版内容 beta" }] },
      { role: "model", parts: [{ text: "好的" }] },
    ], "对话一");
    assert.equal((await searchSessions(cwd, "beta")).length, 1, "更新后应搜到新内容");
    // 摘要应是纯文本，不带 JSON 结构噪音
    const hit = (await searchSessions(cwd, "beta"))[0]!;
    assert.ok(!hit.snippet.includes('"parts"'), "摘要不应包含 JSON 键");
    // 删除会话 → 出索引
    await deleteSession(cwd, "x1");
    assert.equal((await searchSessions(cwd, "beta")).length, 0, "删除后不应再命中");
  } finally {
    delete process.env.AGENT_SESSION_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

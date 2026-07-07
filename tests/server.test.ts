import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { startServer } from "../src/server.js";
import type { Agent } from "../src/agent.js";

function fakeAgent(): Agent {
  return {
    async *run(prompt: string) {
      yield { type: "tool_call", name: "readFile", args: {} };
      yield { type: "tool_result", name: "readFile", ok: true, output: "x", truncated: false };
      yield { type: "text", text: `echo:${prompt}` };
      yield { type: "finish", reason: "final", loops: 1 };
    },
  } as unknown as Agent;
}

test("serve exposes /health and /run with token auth", async () => {
  const server = startServer({ host: "127.0.0.1", port: 0, token: "secret", makeAgent: fakeAgent });
  await new Promise<void>((r) =>
    server.listening ? r() : server.once("listening", () => r()),
  );
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  const auth = { Authorization: "Bearer secret" };
  try {
    const health = await fetch(`${base}/health`, { headers: auth });
    assert.equal(health.status, 200);

    const noauth = await fetch(`${base}/run`, {
      method: "POST",
      body: JSON.stringify({ prompt: "hi" }),
    });
    assert.equal(noauth.status, 401);

    const run = await fetch(`${base}/run`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "你好" }),
    });
    assert.equal(run.status, 200);
    const data = (await run.json()) as { ok: boolean; text: string; steps: unknown[] };
    assert.equal(data.ok, true);
    assert.ok(data.text.includes("echo:你好"));
    assert.equal(data.steps.length, 2);
  } finally {
    server.close();
  }
});

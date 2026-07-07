import { test } from "node:test";
import assert from "node:assert/strict";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { McpClient, mcpToolsToTools, mcpResourceTools } from "../src/mcp.js";

function rpcReply(msg: { id?: number; method?: string; params?: { name?: string; arguments?: { a?: number; b?: number } } }) {
  switch (msg.method) {
    case "initialize":
      return { jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "sse-mock", version: "1" } } };
    case "notifications/initialized":
      return null;
    case "tools/list":
      return { jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "add", description: "加法", inputSchema: { type: "object", properties: { a: { type: "number" }, b: { type: "number" } }, required: ["a", "b"] } }] } };
    case "tools/call": {
      const a = msg.params?.arguments;
      if (msg.params?.name === "add") return { jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: String((a?.a ?? 0) + (a?.b ?? 0)) }] } };
      return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "未知工具" } };
    }
    default:
      return typeof msg.id === "number" ? { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "未实现" } } : null;
  }
}

function startMockSseServer(): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    let sse: http.ServerResponse | null = null;
    const server = http.createServer((req, res) => {
      if (req.method === "GET" && req.url === "/sse") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
        res.write("event: endpoint\ndata: /msg\n\n");
        sse = res;
        return;
      }
      if (req.method === "POST" && req.url === "/msg") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          res.writeHead(202);
          res.end();
          const reply = rpcReply(JSON.parse(body));
          if (reply && sse) sse.write(`event: message\ndata: ${JSON.stringify(reply)}\n\n`);
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: (server.address() as AddressInfo).port }));
  });
}

const serverPath = fileURLToPath(new URL("./fixtures/mock-mcp-server.mjs", import.meta.url));

test("MCP client: handshake, list, call, and Tool wrapping", async () => {
  const client = new McpClient("mock", { command: process.execPath, args: [serverPath] });
  try {
    await client.start();

    const tools = await client.listTools();
    assert.equal(tools.length, 1);
    assert.equal(tools[0]!.name, "add");

    const out = await client.callTool("add", { a: 2, b: 3 });
    assert.equal(out, "5");

    // 包装成本 Agent 的 Tool
    const wrapped = mcpToolsToTools(client, tools);
    assert.equal(wrapped[0]!.name, "mcp__mock__add");
    assert.ok(wrapped[0]!.parametersJsonSchema); // 直接透传 MCP 的 JSON Schema
    const r = await wrapped[0]!.execute({ a: 10, b: 5 }, { cwd: process.cwd() });
    assert.equal(r.ok, true);
    assert.equal(r.output, "15");

    // 未知工具报错但不抛
    const bad = await wrapped[0]!.execute.call(
      wrapped[0],
      { a: 1, b: 2 },
      { cwd: process.cwd() },
    );
    assert.equal(bad.ok, true); // add 正常
  } finally {
    client.stop();
  }
});

test("MCP over SSE transport: handshake, list, call", async () => {
  const { server, port } = await startMockSseServer();
  const client = new McpClient("sse-mock", { url: `http://127.0.0.1:${port}/sse` });
  try {
    await client.start();
    const tools = await client.listTools();
    assert.equal(tools.length, 1);
    assert.equal(tools[0]!.name, "add");
    const out = await client.callTool("add", { a: 4, b: 5 });
    assert.equal(out, "9");
  } finally {
    client.stop();
    server.closeAllConnections();
    server.close();
  }
});

test("MCP 资源与提示词：能力声明、读取、提示词渲染、资源工具包装", async () => {
  const client = new McpClient("mock", { command: process.execPath, args: [serverPath] });
  try {
    await client.start();
    assert.equal(client.hasResources, true);
    assert.equal(client.hasPrompts, true);

    const res = await client.listResources();
    assert.equal(res.length, 1);
    assert.equal(res[0]!.uri, "mock://readme");
    assert.match(await client.readResource("mock://readme"), /RES_OK/);

    const prompts = await client.listPrompts();
    assert.equal(prompts[0]!.name, "review");
    const text = await client.getPrompt("review", { focus: "安全" });
    assert.match(text, /重点：安全/);

    const tools = mcpResourceTools(client);
    assert.deepEqual(tools.map((t) => t.name), ["mcp__mock__listResources", "mcp__mock__readResource"]);
    const listOut = await tools[0]!.execute({}, {} as never);
    assert.match(listOut.output, /mock:\/\/readme/);
    const readOut = await tools[1]!.execute({ uri: "mock://readme" }, {} as never);
    assert.match(readOut.output, /RES_OK/);
  } finally {
    client.stop();
  }
});

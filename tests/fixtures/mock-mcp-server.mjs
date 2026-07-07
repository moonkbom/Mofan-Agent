// 极简 MCP stdio 服务器（仅供测试）：实现 initialize / tools/list / tools/call。
// 提供一个 add 工具：两数相加。

let buf = "";
process.stdin.setEncoding("utf-8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (line) handle(JSON.parse(line));
  }
});

function send(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function handle(msg) {
  switch (msg.method) {
    case "initialize":
      send({
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {}, resources: {}, prompts: {} },
          serverInfo: { name: "mock", version: "1.0" },
        },
      });
      break;
    case "notifications/initialized":
      break; // 通知无需响应
    case "tools/list":
      send({
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          tools: [
            {
              name: "add",
              description: "两数相加",
              inputSchema: {
                type: "object",
                properties: { a: { type: "number" }, b: { type: "number" } },
                required: ["a", "b"],
              },
            },
          ],
        },
      });
      break;
    case "tools/call": {
      const { name, arguments: args } = msg.params ?? {};
      if (name === "add") {
        const sum = (args?.a ?? 0) + (args?.b ?? 0);
        send({ jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: String(sum) }] } });
      } else {
        send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "未知工具" } });
      }
      break;
    }
    case "resources/list":
      send({ jsonrpc: "2.0", id: msg.id, result: { resources: [
        { uri: "mock://readme", name: "说明", description: "测试资源", mimeType: "text/plain" },
      ] } });
      break;
    case "resources/read": {
      const uri = msg.params?.uri;
      if (uri === "mock://readme") {
        send({ jsonrpc: "2.0", id: msg.id, result: { contents: [{ uri, mimeType: "text/plain", text: "资源内容RES_OK" }] } });
      } else {
        send({ jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: "未知资源" } });
      }
      break;
    }
    case "prompts/list":
      send({ jsonrpc: "2.0", id: msg.id, result: { prompts: [
        { name: "review", description: "代码审查模板", arguments: [{ name: "focus", required: false }] },
      ] } });
      break;
    case "prompts/get": {
      const { name, arguments: pargs } = msg.params ?? {};
      if (name === "review") {
        send({ jsonrpc: "2.0", id: msg.id, result: { messages: [
          { role: "user", content: { type: "text", text: `请审查代码，重点：${pargs?.focus || "全部"}` } },
        ] } });
      } else {
        send({ jsonrpc: "2.0", id: msg.id, error: { code: -32602, message: "未知提示词" } });
      }
      break;
    }
    default:
      if (typeof msg.id === "number") {
        send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "未实现" } });
      }
  }
}

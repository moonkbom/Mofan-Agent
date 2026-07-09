// MCP（Model Context Protocol）客户端：以 JSON-RPC 2.0 连接外部 MCP 服务器，
// 支持 stdio（本地子进程）与 SSE（远程 HTTP）两种传输。发现其工具并包装成本 Agent 的 Tool。
// 配置：项目 .agent/mcp.json 或 ~/.agent/mcp.json，
//   { "mcpServers": { "名字": { "command": "...", "args": [...] } 或 { "url": "http://host/sse" } } }。

import { spawn, type ChildProcess } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { Tool, ToolResult } from "./tools/types.js";
import type { ToolRegistry } from "./tools/registry.js";
import { logger } from "./logger.js";

const REQUEST_TIMEOUT_MS = 30_000;

export interface McpServerConfig {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface JsonRpcMessage {
  id?: number;
  result?: unknown;
  error?: { message?: string };
}

interface Transport {
  start(onMessage: (msg: JsonRpcMessage) => void): Promise<void>;
  send(obj: unknown): void;
  stop(): void;
}

/** stdio 传输：本地子进程，换行分隔的 JSON-RPC。 */
class StdioTransport implements Transport {
  private proc?: ChildProcess;
  private buffer = "";
  private onMessage?: (msg: JsonRpcMessage) => void;

  constructor(
    private readonly command: string,
    private readonly args: string[] | undefined,
    private readonly env: Record<string, string> | undefined,
  ) {}

  async start(onMessage: (msg: JsonRpcMessage) => void): Promise<void> {
    this.onMessage = onMessage;
    const proc = spawn(this.command, this.args ?? [], {
      env: { ...process.env, ...(this.env ?? {}) },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc = proc;
    proc.stdout?.setEncoding("utf-8");
    proc.stdout?.on("data", (chunk: string) => this.feed(chunk));
  }

  private feed(chunk: string): void {
    this.buffer += chunk;
    let nl: number;
    while ((nl = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (line.length === 0) continue;
      try {
        this.onMessage?.(JSON.parse(line));
      } catch {
        /* 忽略非 JSON 行 */
      }
    }
  }

  send(obj: unknown): void {
    this.proc?.stdin?.write(`${JSON.stringify(obj)}\n`);
  }

  stop(): void {
    this.proc?.kill();
  }
}

/** SSE 传输：GET 建立事件流，先收到 endpoint（POST 地址），请求走 POST、响应走 SSE。 */
class SseTransport implements Transport {
  private postUrl?: string;
  private readonly controller = new AbortController();
  private onMessage?: (msg: JsonRpcMessage) => void;

  constructor(private readonly url: string) {}

  async start(onMessage: (msg: JsonRpcMessage) => void): Promise<void> {
    this.onMessage = onMessage;
    const res = await fetch(this.url, {
      headers: { Accept: "text/event-stream" },
      signal: this.controller.signal,
    });
    if (!res.ok || !res.body) throw new Error(`SSE 连接失败：HTTP ${res.status}`);
    void this.readLoop(res.body.getReader());

    const deadline = Date.now() + 5000;
    while (!this.postUrl && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 30));
    }
    if (!this.postUrl) throw new Error("未在预期内收到 MCP endpoint 事件");
  }

  private async readLoop(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, "\n");
        let sep: number;
        while ((sep = buffer.indexOf("\n\n")) >= 0) {
          this.dispatchEvent(buffer.slice(0, sep));
          buffer = buffer.slice(sep + 2);
        }
      }
    } catch {
      /* 连接结束/中断 */
    }
  }

  private dispatchEvent(rawEvent: string): void {
    let eventType = "message";
    const dataLines: string[] = [];
    for (const line of rawEvent.split("\n")) {
      if (line.startsWith("event:")) eventType = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).replace(/^ /, ""));
    }
    const data = dataLines.join("\n");
    if (data.length === 0) return;
    if (eventType === "endpoint") {
      this.postUrl = new URL(data, this.url).toString();
      return;
    }
    try {
      this.onMessage?.(JSON.parse(data));
    } catch {
      /* 忽略 */
    }
  }

  send(obj: unknown): void {
    if (!this.postUrl) return;
    void fetch(this.postUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(obj),
    }).catch(() => {});
  }

  stop(): void {
    this.controller.abort();
  }
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

/** 一个 MCP 服务器连接（stdio 或 SSE）。 */
export class McpClient {
  private readonly transport: Transport;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();

  constructor(
    readonly serverName: string,
    config: McpServerConfig,
  ) {
    this.transport = config.url
      ? new SseTransport(config.url)
      : new StdioTransport(config.command ?? "", config.args, config.env);
  }

  private caps: Record<string, unknown> = {};

  async start(): Promise<void> {
    await this.transport.start((msg) => this.onMessage(msg));
    const init = (await this.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "agent", version: "0.1.0" },
    })) as { capabilities?: Record<string, unknown> } | undefined;
    this.caps = init?.capabilities ?? {};
    this.notify("notifications/initialized", {});
  }

  /** 服务器是否声明了资源 / 提示词能力。 */
  get hasResources(): boolean {
    return this.caps.resources != null;
  }
  get hasPrompts(): boolean {
    return this.caps.prompts != null;
  }

  async listResources(): Promise<McpResource[]> {
    const res = (await this.request("resources/list", {})) as { resources?: McpResource[] } | undefined;
    return Array.isArray(res?.resources) ? res.resources : [];
  }

  /** 读取资源内容：文本直接拼接，二进制只标注类型不注入。 */
  async readResource(uri: string): Promise<string> {
    const res = (await this.request("resources/read", { uri })) as
      | { contents?: Array<{ uri?: string; mimeType?: string; text?: string; blob?: string }> }
      | undefined;
    const contents = Array.isArray(res?.contents) ? res.contents : [];
    const parts = contents.map((c) => {
      if (typeof c.text === "string") return c.text;
      if (typeof c.blob === "string") return `[二进制内容 ${c.mimeType ?? ""} ${c.uri ?? ""}，${c.blob.length} 字节 base64，未注入]`;
      return "";
    });
    return parts.join("\n").trim() || "(资源为空)";
  }

  async listPrompts(): Promise<McpPrompt[]> {
    const res = (await this.request("prompts/list", {})) as { prompts?: McpPrompt[] } | undefined;
    return Array.isArray(res?.prompts) ? res.prompts : [];
  }

  /** 取提示词模板并渲染为纯文本（多消息按角色拼接）。 */
  async getPrompt(name: string, args: Record<string, string> = {}): Promise<string> {
    const res = (await this.request("prompts/get", { name, arguments: args })) as
      | { messages?: Array<{ role?: string; content?: { type?: string; text?: string } | Array<{ type?: string; text?: string }> }> }
      | undefined;
    const msgs = Array.isArray(res?.messages) ? res.messages : [];
    const parts: string[] = [];
    for (const m of msgs) {
      const content = Array.isArray(m.content) ? m.content : [m.content];
      const text = content.map((c) => (c && typeof c.text === "string" ? c.text : "")).join("\n").trim();
      if (text) parts.push(msgs.length > 1 && m.role ? `【${m.role}】\n${text}` : text);
    }
    return parts.join("\n\n").trim();
  }

  async listTools(): Promise<McpTool[]> {
    const res = (await this.request("tools/list", {})) as { tools?: McpTool[] } | undefined;
    return Array.isArray(res?.tools) ? res.tools : [];
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    const res = (await this.request("tools/call", { name, arguments: args })) as
      | { content?: Array<{ type?: string; text?: string }>; isError?: boolean }
      | undefined;
    const content = Array.isArray(res?.content) ? res.content : [];
    const text = content
      .map((c) => (typeof c.text === "string" ? c.text : c.type ? `[${c.type}]` : ""))
      .join("\n")
      .trim();
    if (res?.isError) return `工具返回错误：${text || "(无详情)"}`;
    return text || "(无输出)";
  }

  stop(): void {
    this.transport.stop();
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error("MCP 连接已关闭"));
    }
    this.pending.clear();
  }

  private onMessage(msg: JsonRpcMessage): void {
    if (typeof msg.id === "number" && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message ?? "MCP 错误"));
      else p.resolve(msg.result);
    }
  }

  private notify(method: string, params: unknown): void {
    this.transport.send({ jsonrpc: "2.0", method, params });
  }

  private request(method: string, params: unknown): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`MCP 请求超时：${method}`));
        }
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.transport.send({ jsonrpc: "2.0", id, method, params });
    });
  }
}

export interface McpResource {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
}

export interface McpPrompt {
  name: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}

/** 把 MCP 工具包装成本 Agent 的 Tool（名字加 mcp__<服务器>__ 前缀避免冲突）。 */
export function mcpToolsToTools(client: McpClient, mcpTools: McpTool[]): Tool[] {
  return mcpTools.map((mt) => ({
    name: `mcp__${client.serverName}__${mt.name}`,
    description: mt.description ?? `MCP 工具 ${mt.name}（来自 ${client.serverName}）`,
    parameters: { type: "OBJECT" as const },
    parametersJsonSchema: mt.inputSchema ?? { type: "object", properties: {} },
    async execute(args: Record<string, unknown>): Promise<ToolResult> {
      try {
        return { ok: true, output: await client.callTool(mt.name, args) };
      } catch (err) {
        return { ok: false, output: `MCP 调用失败：${err instanceof Error ? err.message : String(err)}` };
      }
    },
  }));
}

/** 把 MCP 资源能力包装成两个工具：列出资源、按 uri 读取（服务器声明 resources 能力时才注册）。 */
export function mcpResourceTools(client: McpClient): Tool[] {
  const srv = client.serverName;
  return [
    {
      name: `mcp__${srv}__listResources`,
      description: `列出 MCP 服务器「${srv}」提供的资源（数据/文档等），返回 uri 与说明；用 mcp__${srv}__readResource 读取内容。`,
      parameters: { type: "OBJECT" as const },
      parametersJsonSchema: { type: "object", properties: {} },
      async execute(): Promise<ToolResult> {
        try {
          const list = await client.listResources();
          if (list.length === 0) return { ok: true, output: "（该服务器当前没有资源）" };
          const lines = list.map((r) => `- ${r.uri}${r.name ? `（${r.name}）` : ""}${r.description ? `：${r.description}` : ""}`);
          return { ok: true, output: lines.join("\n") };
        } catch (err) {
          return { ok: false, output: `列出资源失败：${err instanceof Error ? err.message : String(err)}` };
        }
      },
    },
    {
      name: `mcp__${srv}__readResource`,
      description: `读取 MCP 服务器「${srv}」的一个资源内容（先用 listResources 拿 uri）。`,
      parameters: { type: "OBJECT" as const },
      parametersJsonSchema: {
        type: "object",
        properties: { uri: { type: "string", description: "资源 uri" } },
        required: ["uri"],
      },
      async execute(args: Record<string, unknown>): Promise<ToolResult> {
        const uri = typeof args.uri === "string" ? args.uri : "";
        if (!uri) return { ok: false, output: "参数 uri 必须为非空字符串" };
        try {
          return { ok: true, output: await client.readResource(uri) };
        } catch (err) {
          return { ok: false, output: `读取资源失败：${err instanceof Error ? err.message : String(err)}` };
        }
      },
    },
  ];
}

/**
 * 把 MCP 提示词能力包装成两个工具：列出可用模板、按名字+参数渲染（服务器声明 prompts 能力时才注册）。
 * 模型可据此发现并使用 MCP 服务器提供的提示词模板（如代码审查模板、提交信息模板等）。
 */
export function mcpPromptTools(client: McpClient): Tool[] {
  const srv = client.serverName;
  return [
    {
      name: `mcp__${srv}__listPrompts`,
      description: `列出 MCP 服务器「${srv}」提供的提示词模板（如审查/生成/分析模板），返回名字与所需参数；用 mcp__${srv}__getPrompt 渲染具体内容。`,
      parameters: { type: "OBJECT" as const },
      parametersJsonSchema: { type: "object", properties: {} },
      async execute(): Promise<ToolResult> {
        try {
          const list = await client.listPrompts();
          if (list.length === 0) return { ok: true, output: "（该服务器当前没有提示词模板）" };
          const lines = list.map((p) => {
            const args = p.arguments && p.arguments.length > 0
              ? `（参数：${p.arguments.map((a) => a.required ? `${a.name}!` : a.name).join(", ")}）`
              : "";
            return `- ${p.name}${args}${p.description ? `：${p.description}` : ""}`;
          });
          return { ok: true, output: lines.join("\n") };
        } catch (err) {
          return { ok: false, output: `列出提示词失败：${err instanceof Error ? err.message : String(err)}` };
        }
      },
    },
    {
      name: `mcp__${srv}__getPrompt`,
      description: `渲染 MCP 服务器「${srv}」的一个提示词模板为纯文本（先用 listPrompts 拿名字与所需参数）。`,
      parameters: { type: "OBJECT" as const },
      parametersJsonSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "提示词模板名字（来自 listPrompts）" },
          args: {
            type: "object",
            description: "模板所需参数的键值对（见 listPrompts 返回的参数列表）",
            additionalProperties: true,
          },
        },
        required: ["name"],
      },
      async execute(args: Record<string, unknown>): Promise<ToolResult> {
        const name = typeof args.name === "string" ? args.name.trim() : "";
        if (!name) return { ok: false, output: "参数 name 必须为非空字符串" };
        const templateArgs: Record<string, string> = {};
        if (args.args && typeof args.args === "object") {
          for (const [k, v] of Object.entries(args.args as Record<string, unknown>)) {
            templateArgs[k] = typeof v === "string" ? v : String(v);
          }
        }
        try {
          const text = await client.getPrompt(name, templateArgs);
          return { ok: true, output: text || "（模板渲染结果为空）" };
        } catch (err) {
          return { ok: false, output: `渲染提示词失败：${err instanceof Error ? err.message : String(err)}` };
        }
      },
    },
  ];
}

/** 读取 MCP 配置（全局 + 项目，项目覆盖全局）。 */
export async function loadMcpConfig(cwd: string): Promise<Record<string, McpServerConfig>> {
  const files = [
    path.join(os.homedir(), ".agent", "mcp.json"),
    path.join(cwd, ".agent", "mcp.json"),
  ];
  const merged: Record<string, McpServerConfig> = {};
  for (const file of files) {
    try {
      const cfg = JSON.parse(await fs.readFile(file, "utf-8")) as {
        mcpServers?: Record<string, McpServerConfig>;
      };
      if (cfg.mcpServers) Object.assign(merged, cfg.mcpServers);
    } catch {
      /* 无配置或解析失败则跳过 */
    }
  }
  return merged;
}

/** 按配置连接所有 MCP 服务器，把它们的工具注册进 registry，返回连接以便退出时关闭。 */
export async function connectMcp(cwd: string, registry: ToolRegistry): Promise<McpClient[]> {
  const servers = await loadMcpConfig(cwd);
  const clients: McpClient[] = [];
  for (const [name, sc] of Object.entries(servers)) {
    const client = new McpClient(name, sc);
    try {
      await client.start();
      const tools = await client.listTools();
      for (const t of mcpToolsToTools(client, tools)) {
        try {
          registry.register(t);
        } catch {
          /* 名称冲突则跳过该工具 */
        }
      }
      // 资源能力：服务器声明 resources 时注册 listResources/readResource 工具，让模型能发现并读取资源。
      // 之前 mcpResourceTools 定义了却从未调用，导致 MCP 资源能力对模型完全不可见（死代码）。
      const resourceTools = client.hasResources ? mcpResourceTools(client) : [];
      for (const t of resourceTools) {
        try {
          registry.register(t);
        } catch {
          /* 名称冲突则跳过 */
        }
      }
      // 提示词能力：服务器声明 prompts 时注册 listPrompts/getPrompt 工具，让模型能发现并渲染提示词模板。
      // 之前 hasPrompts/listPrompts/getPrompt 定义了却从未调用，MCP 提示词能力对模型完全不可见。
      const promptTools = client.hasPrompts ? mcpPromptTools(client) : [];
      for (const t of promptTools) {
        try {
          registry.register(t);
        } catch {
          /* 名称冲突则跳过 */
        }
      }
      clients.push(client);
      const caps: string[] = [`${tools.length} 工具`];
      if (resourceTools.length > 0) caps.push(`${resourceTools.length} 资源工具`);
      if (promptTools.length > 0) caps.push(`${promptTools.length} 提示词工具`);
      logger.info(`已接入 MCP「${name}」：${caps.join(" · ")}`);
    } catch (err) {
      logger.warn(`接入 MCP「${name}」失败：${err instanceof Error ? err.message : String(err)}`);
      client.stop();
    }
  }
  return clients;
}

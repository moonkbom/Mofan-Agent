// HTTP 服务模式：把 Agent 暴露为一个本地 HTTP 服务，供远程/程序化调用。
// 安全提示：Agent 能执行命令、改文件——默认只监听回环地址；对外暴露务必配 --token。

import * as http from "node:http";
import type { Agent } from "./agent.js";
import { color, logger } from "./logger.js";

export interface ServeOptions {
  host: string;
  port: number;
  token?: string;
  /** 每次请求新建一个（无历史的）Agent。 */
  makeAgent: () => Agent;
}

const MAX_BODY = 1_000_000;

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > MAX_BODY) {
        reject(new Error("请求体过大"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function send(res: http.ServerResponse, status: number, obj: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

/** 启动服务并返回 http.Server（便于测试关闭）。 */
export function startServer(opts: ServeOptions): http.Server {
  const { host, port, token, makeAgent } = opts;

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    // 鉴权：设置了 token 则所有请求都需带 Bearer。
    if (token && req.headers["authorization"] !== `Bearer ${token}`) {
      send(res, 401, { ok: false, error: "未授权" });
      return;
    }

    const path = (req.url ?? "/").split("?")[0];

    if (req.method === "GET" && path === "/health") {
      send(res, 200, { ok: true });
      return;
    }

    if (req.method === "POST" && path === "/run") {
      let prompt = "";
      try {
        prompt = String((JSON.parse(await readBody(req)) as { prompt?: unknown }).prompt ?? "").trim();
      } catch {
        send(res, 400, { ok: false, error: "请求体需为 JSON 且含 prompt 字段" });
        return;
      }
      if (prompt.length === 0) {
        send(res, 400, { ok: false, error: "prompt 不能为空" });
        return;
      }

      const agent = makeAgent();
      const steps: Array<Record<string, unknown>> = [];
      let text = "";
      let failed = false;
      for await (const ev of agent.run(prompt)) {
        if (ev.type === "tool_call") steps.push({ type: "tool_call", name: ev.name });
        else if (ev.type === "tool_result") steps.push({ type: "tool_result", name: ev.name, ok: ev.ok });
        else if (ev.type === "text") text = ev.text;
        else if (ev.type === "notice" && text.length === 0) text = ev.text;
        else if (ev.type === "finish" && ev.reason === "error") {
          failed = true;
          text = ev.error ?? "运行出错";
        }
      }
      send(res, failed ? 500 : 200, { ok: !failed, text, steps });
      return;
    }

    send(res, 404, { ok: false, error: "未找到该路由（可用：GET /health、POST /run）" });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      send(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    });
  });

  server.listen(port, host, () => {
    logger.info(
      `Agent 服务已启动：${color.cyan(`http://${host}:${port}`)} · POST /run  body: {"prompt":"..."}`,
    );
    if (token) {
      logger.info("已启用访问令牌鉴权（请在请求头带 Authorization: Bearer <token>）。");
    } else {
      logger.warn(
        "未设置 --token：任何能访问该端口的人都能让 Agent 执行命令、改文件。请仅本地使用，切勿暴露到公网。",
      );
    }
  });

  return server;
}

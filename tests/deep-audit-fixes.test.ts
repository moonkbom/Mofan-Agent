// 深度审查发现的三个「假强项」修复的针对性测试：
// 1. MCP 资源/提示词工具不再死代码（connectMcp 按 hasResources/hasPrompts 注册）
// 2. 压缩在 run() 循环内也触发（不仅 run() 起点）
// 3. delegate 传递父 Agent 的 goal + 最近对话摘要
import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { mcpPromptTools, mcpResourceTools, type McpClient } from "../src/mcp.js";
import { ToolRegistry } from "../src/tools/registry.js";
import { Agent } from "../src/agent.js";
import { makeDelegate } from "../src/runtime.js";
import type { LLM, LLMContent } from "../src/llm.js";

// ============ 修复 1：MCP 资源/提示词工具包装 ============

/** 构造一个最小 mock McpClient，只实现 mcpPromptTools/mcpResourceTools 用到的方法。 */
function mockMcpClient(serverName: string, overrides: Partial<McpClient> = {}): McpClient {
  return {
    serverName,
    async listPrompts() {
      return [
        { name: "code-review", description: "代码审查模板", arguments: [{ name: "lang", required: true }] },
        { name: "commit-msg", description: "提交信息模板" },
      ];
    },
    async getPrompt(name: string) {
      return name === "code-review" ? "请审查以下代码..." : "提交信息模板内容";
    },
    async listResources() {
      return [{ uri: "file:///demo.txt", name: "demo", description: "示例资源" }];
    },
    async readResource() {
      return "资源内容";
    },
  } as unknown as McpClient;
}

test("修复1: mcpPromptTools 包装出 listPrompts 与 getPrompt 两个工具", () => {
  const client = mockMcpClient("demo");
  const tools = mcpPromptTools(client);
  assert.equal(tools.length, 2, "应返回 2 个工具");
  assert.equal(tools[0]!.name, "mcp__demo__listPrompts");
  assert.equal(tools[1]!.name, "mcp__demo__getPrompt");
  assert.match(tools[0]!.description, /列出.*提示词模板/);
  assert.match(tools[1]!.description, /渲染.*提示词模板/);
});

test("修复1: mcpPromptTools 的 listPrompts 能执行并返回模板列表", async () => {
  const client = mockMcpClient("demo");
  const tools = mcpPromptTools(client);
  const result = await tools[0]!.execute({}, {} as never);
  assert.equal(result.ok, true);
  assert.match(result.output, /code-review/);
  assert.match(result.output, /commit-msg/);
  assert.match(result.output, /lang!/); // 必填参数标注
});

test("修复1: mcpPromptTools 的 getPrompt 能渲染指定模板", async () => {
  const client = mockMcpClient("demo");
  const tools = mcpPromptTools(client);
  const result = await tools[1]!.execute({ name: "code-review", args: { lang: "ts" } }, {} as never);
  assert.equal(result.ok, true);
  assert.match(result.output, /请审查以下代码/);
});

test("修复1: mcpPromptTools 的 getPrompt 参数校验——name 必填", async () => {
  const client = mockMcpClient("demo");
  const tools = mcpPromptTools(client);
  const result = await tools[1]!.execute({ name: "" }, {} as never);
  assert.equal(result.ok, false);
  assert.match(result.output, /name 必须为非空字符串/);
});

test("修复1: mcpResourceTools 仍正常工作（回归）", () => {
  const client = mockMcpClient("demo");
  const tools = mcpResourceTools(client);
  assert.equal(tools.length, 2);
  assert.equal(tools[0]!.name, "mcp__demo__listResources");
  assert.equal(tools[1]!.name, "mcp__demo__readResource");
});

// ============ 修复 2：run() 循环内压缩 ============

/**
 * 构造一个 mock LLM：前 N 轮返回工具调用（调用 echo 工具返回大文本撑爆 contents），
 * 第 N+1 轮返回最终文本。每轮传不同参数避免卡死探测误判。
 */
function toolLoopLLM(toolCallRounds: number): LLM {
  let round = 0;
  return {
    model: "mock",
    get lastUsage() {
      return null; // 不报 token，走字符预算路径
    },
    async generateStream() {
      round++;
      return (async function* () {
        if (round <= toolCallRounds) {
          // 每轮不同参数（round 编号），避免卡死探测判定为重复签名
          yield {
            candidates: [{
              content: {
                parts: [{
                  functionCall: {
                    name: "echo",
                    args: { text: `第${round}轮：` + "x".repeat(2000) }, // 每轮灌 2000 字符，几轮就超预算
                  },
                }],
              },
              finishReason: "STOP",
            }],
          };
        } else {
          // 返回最终文本结束循环
          yield {
            candidates: [{
              content: { parts: [{ text: "完成。" }] },
              finishReason: "STOP",
            }],
          };
        }
      })();
    },
    async generate() {
      return { candidates: [{ content: { parts: [{ text: "【摘要】压缩后的上下文。" }] } }] };
    },
  } as unknown as LLM;
}

/** echo 工具：原样返回输入文本，用于快速撑大 contents。 */
const echoTool = {
  name: "echo",
  description: "回显输入文本",
  parameters: {
    type: "OBJECT" as const,
    properties: { text: { type: "STRING" as const } },
    required: ["text"],
  },
  async execute(args: Record<string, unknown>) {
    return { ok: true, output: String(args.text ?? "") };
  },
};

test("修复2: 单次 run() 内多轮工具调用后触发循环内压缩", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-loopcompact-"));
  try {
    const llm = toolLoopLLM(20); // 20 轮工具调用，每轮 2000 字符 = 40000 字符，远超 5000 预算
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }, [echoTool]), {
      cwd: dir,
      autoApprove: true,
      contextBudget: 5000, // 极小预算，几轮就触发
      maxLoops: 30,
      loopGuard: false, // 禁用卡死探测，确保测的是循环内压缩而非卡死提前结束
    });
    const events: string[] = [];
    for await (const ev of agent.run("开始测试循环内压缩")) {
      events.push(ev.type);
    }
    const compactedCount = events.filter((t) => t === "compacted").length;
    assert.ok(compactedCount >= 1, `循环内应至少触发 1 次压缩，实际 ${compactedCount} 次，事件：${events.join(",")}`);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("修复2: 循环内压缩后 contents 不再无限增长（最终历史字符数受控）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-loopcap2-"));
  try {
    const llm = toolLoopLLM(15);
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }, [echoTool]), {
      cwd: dir,
      autoApprove: true,
      contextBudget: 5000,
      maxLoops: 25,
      loopGuard: false,
      keepRecent: 4, // 压缩只保留最近 4 条原文，其余摘要化，确保历史受控
    });
    for await (const ev of agent.run("测试")) {
      // 消费完所有事件
    }
    // 压缩后历史应受控（摘要 + 最近 4 条），不是 15*2000=30000 字符
    const hist = agent.exportHistory();
    const totalChars = JSON.stringify(hist).length;
    assert.ok(totalChars < 20000, `压缩后历史应受控，实际 ${totalChars} 字符`);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

// ============ 修复 3：delegate 传递父上下文 ============

test("修复3: getDelegateContext 返回当前 goal", () => {
  const dir = os.tmpdir();
  const agent = new Agent({} as unknown as LLM, new ToolRegistry({ cwd: dir }), {
    cwd: dir,
    goal: "完成用户登录功能",
  });
  const ctx = agent.getDelegateContext();
  assert.equal(ctx.goal, "完成用户登录功能");
});

test("修复3: getDelegateContext 在有历史时返回最近对话摘要", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-delegatectx-"));
  try {
    const llm = {
      model: "mock",
      get lastUsage() {
        return null;
      },
      async generateStream() {
        return (async function* () {
          yield { candidates: [{ content: { parts: [{ text: "好的。" }] }, finishReason: "STOP" }] };
        })();
      },
      async generate() {
        return { candidates: [{ content: { parts: [{ text: "摘要" }] } }] };
      },
    } as unknown as LLM;
    const agent = new Agent(llm, new ToolRegistry({ cwd: dir }), {
      cwd: dir,
      autoApprove: true,
      goal: "修复登录bug",
    });
    // 跑一轮产生历史
    for await (const _ev of agent.run("用户说登录页报错")) {
      // 消费事件
    }
    const ctx = agent.getDelegateContext();
    assert.equal(ctx.goal, "修复登录bug");
    assert.ok(ctx.recentSummary.length > 0, "应有最近对话摘要");
    assert.match(ctx.recentSummary, /用户.*登录/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("修复3: makeDelegate 注入父上下文到子 Agent 任务前", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-delegateinj-"));
  try {
    // 子 Agent 收到的 task（含父上下文前缀）
    let receivedTask = "";
    const llm = {
      model: "mock",
      get lastUsage() {
        return null;
      },
      async generateStream() {
        return (async function* () {
          yield { candidates: [{ content: { parts: [{ text: "子 Agent 结论。" }] }, finishReason: "STOP" }] };
        })();
      },
      async generate(_c: unknown, _d: unknown, _sys?: string) {
        return { candidates: [{ content: { parts: [{ text: "摘要" }] } }] };
      },
    } as unknown as LLM;

    // 捕获子 Agent 实际收到的 task：通过 generateStream 的第一个参数
    const captureLlm = {
      model: "mock",
      get lastUsage() {
        return null;
      },
      async generateStream(contents: LLMContent[]) {
        receivedTask = JSON.stringify(contents);
        return (async function* () {
          yield { candidates: [{ content: { parts: [{ text: "子 Agent 结论。" }] }, finishReason: "STOP" }] };
        })();
      },
      async generate() {
        return { candidates: [{ content: { parts: [{ text: "摘要" }] } }] };
      },
    } as unknown as LLM;

    const delegate = makeDelegate(
      captureLlm,
      dir,
      [], // 无子 Agent 定义，用默认只读子 Agent
      "项目配置内容",
      "用户记忆：偏好中文",
      undefined,
      {
        getParentContext: () => ({
          goal: "完成多模型路由修复",
          recentSummary: "[用户] 请修复 delegate 上下文传递\n[AI] 好的，我来处理",
        }),
      },
    );

    await delegate("请调研当前 delegate 实现");

    assert.match(receivedTask, /父任务最近上下文/, "子 Agent 任务应包含父任务上下文前缀");
    assert.match(receivedTask, /完成多模型路由修复/, "子 Agent 任务应包含父 goal");
    assert.match(receivedTask, /请修复 delegate 上下文传递/, "子 Agent 任务应包含父最近对话");
    assert.match(receivedTask, /请调研当前 delegate 实现/, "子 Agent 任务应包含原子任务");
    void llm;
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("修复3: makeDelegate 无 getParentContext 时不拼前缀（向后兼容）", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-delegateno-"));
  try {
    let receivedTask = "";
    const llm = {
      model: "mock",
      get lastUsage() {
        return null;
      },
      async generateStream(contents: LLMContent[]) {
        receivedTask = JSON.stringify(contents);
        return (async function* () {
          yield { candidates: [{ content: { parts: [{ text: "结论。" }] }, finishReason: "STOP" }] };
        })();
      },
      async generate() {
        return { candidates: [{ content: { parts: [{ text: "摘要" }] } }] };
      },
    } as unknown as LLM;

    const delegate = makeDelegate(llm, dir, [], undefined, undefined, undefined);
    await delegate("简单任务");

    assert.doesNotMatch(receivedTask, /父任务最近上下文/, "无 getParentContext 时不应拼前缀");
    assert.match(receivedTask, /简单任务/, "应只包含原始任务");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

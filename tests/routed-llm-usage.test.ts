// 验证修复：RoutedLLM 多模型场景下 token 计数失效。
// 之前 LLM.generate/generateStream 在 externalAdapter 模式下直接 return，
// 不更新 lastUsage_，导致 agent.contextTokens 恒为 0，token 级压缩永不触发。
// 此测试用 MockAdapter 验证 usage 透传链路：BaseAdapter → LLMResponse.usage → LLM.lastUsage_。
import { test } from "node:test";
import assert from "node:assert/strict";
import { LLM } from "../src/llm.js";
import type { ModelAdapter } from "../src/models/types.js";
import type { LLMContent, LLMResponse, ToolDeclaration } from "../src/llm.js";

// MockAdapter：模拟 BaseAdapter 的行为，返回固定带 usage 的 LLMResponse。
// 不发真实 HTTP，专注验证 usage 透传链路。
function makeMockAdapter(usage: { promptTokens: number; completionTokens: number; totalTokens: number }): ModelAdapter {
  return {
    model: "mock-model",
    provider: "openai" as never,
    async generate(
      _contents: LLMContent[],
      _declarations: ToolDeclaration[],
      _systemInstruction?: string,
      _signal?: AbortSignal,
    ): Promise<LLMResponse> {
      return {
        candidates: [
          {
            content: { parts: [{ text: "模拟回复" }] },
            finishReason: "STOP",
          },
        ],
        usage,
      };
    },
    async generateStream(
      _contents: LLMContent[],
      _declarations: ToolDeclaration[],
      _systemInstruction?: string,
      _signal?: AbortSignal,
    ): Promise<AsyncGenerator<LLMResponse>> {
      const u = usage;
      return (async function* () {
        // 模拟流式：先吐文本 chunk，最后吐带 usage 的 chunk
        yield {
          candidates: [{ content: { parts: [{ text: "模拟" }] }, finishReason: undefined as unknown as string }],
        };
        yield {
          candidates: [{ content: { parts: [{ text: "流式" }] }, finishReason: undefined as unknown as string }],
        };
        // usage 块通常在最后单独出现（choices 为空）
        yield { usage: u };
      })();
    },
  };
}

test("LLM.generate 在 externalAdapter 模式下从 resp.usage 回填 lastUsage_", async () => {
  const llm = new LLM(
    { baseUrl: "http://mock/v1", model: "mock" },
    makeMockAdapter({ promptTokens: 100, completionTokens: 50, totalTokens: 150 }),
  );
  // 修复前：lastUsage 恒为 null
  assert.equal(llm.lastUsage, null, "初始 lastUsage 应为 null");
  const resp = await llm.generate([], [], undefined, undefined);
  assert.ok(resp.candidates?.[0]?.content?.parts?.[0]?.text === "模拟回复", "generate 返回值正确");
  // 修复后：lastUsage 不为 null 且数值正确
  assert.ok(llm.lastUsage, "lastUsage 不应为 null");
  assert.equal(llm.lastUsage!.promptTokens, 100, "promptTokens 回填正确");
  assert.equal(llm.lastUsage!.completionTokens, 50, "completionTokens 回填正确");
  assert.equal(llm.lastUsage!.totalTokens, 150, "totalTokens 回填正确");
});

test("LLM.generate 累加 totalUsage（多次调用）", async () => {
  // 每次返回 promptTokens=100, totalTokens=150
  const llm = new LLM(
    { baseUrl: "http://mock/v1", model: "mock" },
    makeMockAdapter({ promptTokens: 100, completionTokens: 50, totalTokens: 150 }),
  );
  await llm.generate([], [], undefined, undefined);
  await llm.generate([], [], undefined, undefined);
  await llm.generate([], [], undefined, undefined);
  // totalUsage 应累加 3 次
  assert.equal(llm.totalUsage.promptTokens, 300, "三次调用后 totalUsage.promptTokens=300");
  assert.equal(llm.totalUsage.totalTokens, 450, "三次调用后 totalUsage.totalTokens=450");
});

test("LLM.generateStream 在 externalAdapter 模式下从 chunk.usage 回填 lastUsage_", async () => {
  const llm = new LLM(
    { baseUrl: "http://mock/v1", model: "mock" },
    makeMockAdapter({ promptTokens: 200, completionTokens: 80, totalTokens: 280 }),
  );
  const stream = await llm.generateStream([], [], undefined, undefined);
  let chunkCount = 0;
  for await (const chunk of stream) {
    chunkCount++;
    // 流式 chunk 不应有 finishReason 提前终止（最后一个 usage chunk 除外）
    void chunk;
  }
  assert.equal(chunkCount, 3, "应消费 3 个 chunk（2 个文本 + 1 个 usage）");
  // 修复后：lastUsage 应被最后一个 usage chunk 回填
  assert.ok(llm.lastUsage, "流式调用后 lastUsage 不应为 null");
  assert.equal(llm.lastUsage!.promptTokens, 200, "流式 promptTokens 回填正确");
  assert.equal(llm.lastUsage!.completionTokens, 80, "流式 completionTokens 回填正确");
  assert.equal(llm.lastUsage!.totalTokens, 280, "流式 totalTokens 回填正确");
  // totalUsage 也应累加
  assert.equal(llm.totalUsage.totalTokens, 280, "流式 totalUsage 累加正确");
});

test("LLM.generateStream 多次调用累加 totalUsage", async () => {
  const llm = new LLM(
    { baseUrl: "http://mock/v1", model: "mock" },
    makeMockAdapter({ promptTokens: 50, completionTokens: 20, totalTokens: 70 }),
  );
  for (let i = 0; i < 4; i++) {
    const stream = await llm.generateStream([], [], undefined, undefined);
    for await (const _chunk of stream) {
      // 消费完所有 chunk
    }
  }
  assert.equal(llm.totalUsage.totalTokens, 280, "4 次流式调用后 totalUsage.totalTokens=280");
});

test("单模型模式下 lastUsage 仍为 null（无 externalAdapter 时）", async () => {
  // 不传 adapter，但 generate 不会真发 HTTP（这里只验证 lastUsage 初始为 null）
  const llm = new LLM({ baseUrl: "http://mock/v1", model: "mock" });
  assert.equal(llm.lastUsage, null, "未调用前 lastUsage 为 null");
  assert.equal(llm.totalUsage.totalTokens, 0, "未调用前 totalUsage.totalTokens=0");
});

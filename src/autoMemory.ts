// 自动记忆：任务结束后自动从对话历史中提取关键上下文并持久化。
// 对标 Claude Code 的自动记忆能力：偏好、约定、决策、经验等自动记录。
//
// 容错策略：
//   1. LLM 调用 → 指数退避重试 3 次（1s / 2s / 4s）
//   2. 全部重试失败 → 本地规则降级提取（关键词匹配）
//   3. 提取全部失败 → 静默放弃，不阻塞主流程
//
// 日志节点（方便排查问题）：
//   [autoMemory] 开始提取 | 已有记忆条数 | 对话长度 | 格式化耗时
//   [autoMemory] LLM调用 | 尝试次数 | 耗时 | 成功/失败原因
//   [autoMemory] 解析结果 | 原始行数 | 有效条数 | 过滤原因
//   [autoMemory] 去重结果 | 去重前 | 去重后 | 命中已有记忆
//   [autoMemory] 持久化 | 文件路径 | 每条内容
//   [autoMemory] 降级 | 降级原因 | 降级方式 | 提取结果

import { type LLMContent, type LLM } from "./llm.js";
import { loadMemory, appendMemory, memoryPath, writeMemory } from "./memory.js";
import { logger } from "./logger.js";

/** 触发自动记忆的最小对话轮数。 */
const MIN_ROUNDS = 2;
/** LLM 最大重试次数。 */
const MAX_RETRIES = 3;
/** 重试基数（指数退避：1s / 2s / 4s）。 */
const RETRY_BASE_MS = 1000;
/** 记忆超过这么多条就触发一次 LLM 归并整理（去重 + 删噪音）。 */
const CONSOLIDATE_THRESHOLD = 25;

/** 归并整理的提示词：合并近义、删一次性噪音、只留长期有用的。 */
const MEMORY_CONSOLIDATE_PROMPT = `你是记忆整理助手。下面是一个项目积累的记忆，里面有大量重复、近义（换个说法的同一件事），还混进了一次性的调试细节。请整理成一份干净、去重的清单：

- 把含义相同或相近的多条，合并成一条（保留信息最全、最准确的表述）；
- 删除一次性/临时性内容：某次报错、某个文件某行的改动、具体版本号、具体命令路径、以及任何「下次未必还用得上」的实现细节；
- 只保留长期有用的：用户偏好、稳定的技术选型、项目约定、可复用的经验；
- 每条一行，以 "- " 开头，用中文，不带日期；按重要性排序；
- 最多保留 20 条。宁缺毋滥。

现有记忆：
{memories}

请输出整理后的干净清单（只输出记忆行，每行以 "- " 开头）：`;

/** 自动记忆提取的系统提示词。 */
const MEMORY_EXTRACT_PROMPT = `你是一个记忆提取助手。分析以下对话，只提取「长期有用」的关键信息。

只提取这些（要跨会话都还有用的稳定事实）：
1. **用户偏好**：明确表达的技术偏好、工作习惯、沟通风格
2. **项目约定**：项目稳定的技术选型、架构决策、命名规范
3. **重要决策**：用户做出的关键决策及其原因

绝对不要记录这些（一次性/临时/噪音，记了只会污染记忆）：
- 某次报错、某个具体文件某一行的改动、某次构建失败的原因
- 某个依赖的具体版本号、某条命令的具体路径等实现细节
- 已经能从代码/文档里直接看到的事实
- 任何你判断「下次未必还用得上」的内容

每条记忆用一句话概括，用中文。格式要求：
- 每条一行，以 "- " 开头，不带日期
- 只提取「已有记忆里没有、且换个说法也不算重复」的新信息
- 拿不准要不要记，就不记。宁缺毋滥。
- 没有值得记录的，输出空字符串

已有记忆（不要重复、也不要换个说法再记一遍）：
{existingMemories}

对话内容：
{conversation}

请提取新的记忆（每条一行，以 "- " 开头；若无则留空）：`;

/**
 * 自动记忆管理器：任务结束后分析对话，提取关键信息。
 * 具备重试+降级双重容错，确保在主流程异常时不影响用户。
 */
export class AutoMemory {
  private readonly llm: LLM;
  private readonly enabled: boolean;
  // 目标记忆文件解析器：开了「项目独立记忆」时返回项目文件，否则返回 undefined（写全局）。
  // 用函数而非固定路径，保证设置中途切换也能写到当前正确的文件。
  private readonly getFile?: () => string | undefined;

  // 归并整理专用的「强模型」取用器：整理是判断活，本地弱模型会把记忆毁掉（写成元描述），必须用强模型。
  // 返回 null（没配强模型）就不整理——只靠收紧的提取 + 规则去重防增量，绝不让弱模型乱动记忆。
  private readonly getStrongLLM?: () => Promise<LLM | null>;

  constructor(llm: LLM, enabled = true, getFile?: () => string | undefined, getStrongLLM?: () => Promise<LLM | null>) {
    this.llm = llm;
    this.enabled = enabled;
    this.getFile = getFile;
    this.getStrongLLM = getStrongLLM;
  }

  /**
   * 从对话历史中提取新记忆并持久化。
   * 异步执行，不阻塞主流程；失败时静默降级。
   */
  async extractAndSave(history: LLMContent[], rounds: number): Promise<void> {
    if (!this.enabled) {
      logger.debug("[autoMemory] 功能已禁用，跳过");
      return;
    }
    if (rounds < MIN_ROUNDS) {
      logger.debug(`[autoMemory] 跳过：对话轮数 ${rounds} < ${MIN_ROUNDS}`);
      return;
    }

    const startTime = Date.now();
    logger.debug(`[autoMemory] 开始提取 | 对话轮数=${rounds} | 历史条数=${history.length}`);

    try {
      // 1. 读取已有记忆
      const loadStart = Date.now();
      const file = this.getFile?.();
      const existing = await loadMemory(file);
      const existingCount = existing ? existing.split("\n").filter(Boolean).length : 0;
      logger.debug(`[autoMemory] 读取已有记忆 | 耗时=${Date.now() - loadStart}ms | 已有 ${existingCount} 条`);

      // 2. 格式化对话历史
      const formatStart = Date.now();
      const conversation = this.formatHistory(history);
      const prompt = MEMORY_EXTRACT_PROMPT
        .replace("{existingMemories}", existing || "（暂无已有记忆）")
        .replace("{conversation}", conversation);
      logger.debug(`[autoMemory] 格式化对话 | 耗时=${Date.now() - formatStart}ms | 对话长度=${conversation.length}字符 | prompt总长度=${prompt.length}字符`);

      // 3. 调用 LLM 提取新记忆（带重试）
      let rawText: string;
      let llmSuccess = false;
      try {
        rawText = await this.llmGenerateWithRetry(prompt);
        llmSuccess = true;
      } catch (llmErr) {
        // 4. 降级：LLM 全部失败时用本地规则提取
        logger.warn(`[autoMemory] LLM 调用全部失败，启动本地降级提取 | 原因=${llmErr instanceof Error ? llmErr.message : String(llmErr)}`);
        rawText = this.fallbackExtract(history);
        if (rawText) {
          logger.info(`[autoMemory] 降级提取成功 | 提取方式=本地规则 | 原始字符=${rawText.length}`);
        } else {
          logger.debug("[autoMemory] 降级提取也为空，放弃本次记忆提取");
          return;
        }
      }

      // 5. 解析 LLM 返回的文本
      const parseStart = Date.now();
      const rawLines = rawText.split("\n").filter(Boolean);
      const newMemories = this.parseMemories(rawText);
      logger.debug(`[autoMemory] 解析结果 | 耗时=${Date.now() - parseStart}ms | 原始行数=${rawLines.length} | 有效条数=${newMemories.length} | LLM方式=${llmSuccess ? "LLM" : "降级"}`);

      if (newMemories.length === 0) {
        if (llmSuccess) {
          logger.debug("[autoMemory] LLM 返回无新信息可提取，跳过");
        }
        return;
      }
      for (const m of newMemories) {
        logger.debug(`[autoMemory] 候选记忆: ${m}`);
      }

      // 6. 去重
      const dedupStart = Date.now();
      const deduplicated = this.deduplicate(newMemories, existing);
      const dupCount = newMemories.length - deduplicated.length;
      logger.debug(`[autoMemory] 去重 | 耗时=${Date.now() - dedupStart}ms | 去重前=${newMemories.length} | 去重后=${deduplicated.length} | 命中已有=${dupCount}`);

      if (deduplicated.length === 0) {
        logger.debug("[autoMemory] 所有内容已存在，跳过持久化");
        return;
      }

      // 7. 持久化
      const saveStart = Date.now();
      for (const memory of deduplicated) {
        await appendMemory(memory, file);
        logger.debug(`[autoMemory] 已保存: ${memory}`);
      }

      logger.info(`[autoMemory] 持久化完成 | 耗时=${Date.now() - saveStart}ms | 保存 ${deduplicated.length} 条新记忆 | 总耗时=${Date.now() - startTime}ms | 文件=${memoryPath(file)}`);

      // 8. 归并整理：记忆攒多了（含历史重复）→ 跑一次 LLM 整理，合并近义、删一次性噪音。规则去重抓不住的语义重复靠这一步兜底。
      await this.consolidateIfNeeded(file);
    } catch (err) {
      // 最外层兜底：任何未预期的错误都不影响主流程
      logger.warn(`[autoMemory] 提取流程异常（不影响主任务）| 错误=${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * 记忆超过阈值就用 LLM 归并整理一次：合并近义重复、删一次性噪音、只留长期有用的，整体回写。
   * 有安全兜底：整理结果异常（空/过短/明显丢失）就不回写，避免误删记忆。失败静默，不影响主流程。
   */
  private async consolidateIfNeeded(file?: string): Promise<void> {
    try {
      const existing = await loadMemory(file);
      const lines = existing.split("\n").map((l) => l.trim()).filter((l) => /^[-*]\s+/.test(l));
      if (lines.length < CONSOLIDATE_THRESHOLD) return;

      // 整理必须用强模型；没配（getStrongLLM 缺失或返回 null）就不动记忆，避免弱模型把它毁掉。
      const strong = this.getStrongLLM ? await this.getStrongLLM() : null;
      if (!strong) { logger.debug("[autoMemory] 记忆超阈值但没有可用的强模型，跳过归并（不让弱模型乱动记忆）"); return; }

      logger.info(`[autoMemory] 触发归并整理（强模型）| 当前 ${lines.length} 条 ≥ 阈值 ${CONSOLIDATE_THRESHOLD}`);
      const prompt = MEMORY_CONSOLIDATE_PROMPT.replace("{memories}", existing);
      let out = "";
      try {
        const resp = await strong.generate([{ role: "user", parts: [{ text: prompt }] }], []);
        out = resp.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      } catch (e) { logger.warn(`[autoMemory] 归并 LLM 调用失败，保持原样 | ${e instanceof Error ? e.message : String(e)}`); return; }

      // 解析整理结果为干净的记忆行
      const cleaned = out.split("\n").map((l) => l.trim()).filter((l) => /^[-*]\s+/.test(l))
        .map((l) => l.replace(/^[-*]\s+/, "").replace(/^\(\d{4}-\d{2}-\d{2}\)\s*/, "").trim())
        .filter((l) => l.length > 5 && !l.includes("暂无") && !l.includes("没有值得"));

      // 安全兜底 1：结果为空、或比原来少太多（<30% 且少于 8 条）→ 疑似失手，不回写。
      if (cleaned.length === 0 || cleaned.length < Math.min(8, Math.floor(lines.length * 0.3))) {
        logger.warn(`[autoMemory] 归并结果异常（${cleaned.length} 条，原 ${lines.length} 条），放弃回写以防误删`);
        return;
      }
      // 安全兜底 2：出现「元描述」特征（把记忆描述成"XX 出现多次""具体版本号"等，而非真正的记忆）→ 模型跑偏，不回写。
      const metaBad = cleaned.filter((l) => /出现多次|多次出现|具体(版本|路径|文件|命令|字段|组件|名)/.test(l)).length;
      if (metaBad >= Math.max(2, Math.ceil(cleaned.length * 0.25))) {
        logger.warn(`[autoMemory] 归并结果疑似「元描述」跑偏（${metaBad}/${cleaned.length} 条），放弃回写`);
        return;
      }
      const date = new Date().toISOString().slice(0, 10);
      const content = cleaned.map((l) => `- (${date}) ${l}`).join("\n");
      await writeMemory(content, file);
      logger.info(`[autoMemory] 归并整理完成 | ${lines.length} 条 → ${cleaned.length} 条 | 文件=${memoryPath(file)}`);
    } catch (e) {
      logger.warn(`[autoMemory] 归并整理异常（不影响主流程）| ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** 带指数退避重试的 LLM 调用。 */
  private async llmGenerateWithRetry(prompt: string): Promise<string> {
    let lastErr: unknown;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      const callStart = Date.now();
      try {
        logger.debug(`[autoMemory] LLM调用 | 尝试=${attempt}/${MAX_RETRIES} | 模型=${this.llm.model}`);
        const response = await this.llm.generate(
          [{ role: "user", parts: [{ text: prompt }] }],
          [],
        );
        const text = response.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        logger.debug(`[autoMemory] LLM调用成功 | 尝试=${attempt} | 耗时=${Date.now() - callStart}ms | 返回长度=${text.length}字符`);
        return text;
      } catch (err) {
        lastErr = err;
        const delay = RETRY_BASE_MS * Math.pow(2, attempt - 1);
        const errMsg = err instanceof Error ? err.message : String(err);
        logger.warn(`[autoMemory] LLM调用失败 | 尝试=${attempt}/${MAX_RETRIES} | 错误=${errMsg} | 下次重试=${delay}ms后`);

        if (attempt < MAX_RETRIES) {
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    throw lastErr;
  }

  /**
   * 本地降级提取：当 LLM 不可用时，用关键词 + 规则提取关键信息。
   * 仅提取高置信度内容（用户明确说"记住"、"偏好"等）。
   */
  private fallbackExtract(history: LLMContent[]): string {
    const lines: string[] = [];
    const triggers = [
      { pattern: /记住[：:]\s*(.+)/, prefix: "用户要求记住" },
      { pattern: /偏好[是为]?\s*(.+)/, prefix: "用户偏好" },
      { pattern: /习惯[是为]?\s*(.+)/, prefix: "用户习惯" },
      { pattern: /约定[：:]\s*(.+)/, prefix: "项目约定" },
      { pattern: /决定[：:]\s*(.+)/, prefix: "用户决定" },
      { pattern: /偏好使用\s*(.+)/, prefix: "用户偏好使用" },
      { pattern: /prefer\s+(.+)/i, prefix: "用户偏好" },
      { pattern: /remember[：:]\s*(.+)/i, prefix: "用户要求记住" },
    ];

    for (const c of history) {
      if (c.role !== "user") continue;
      for (const p of c.parts ?? []) {
        if (!p.text) continue;
        for (const { pattern, prefix } of triggers) {
          const match = p.text.match(pattern);
          if (match?.[1]) {
            const content = match[1].trim().replace(/[。，]$/, "");
            if (content.length > 3) {
              lines.push(`${prefix}：${content}`);
            }
          }
        }
      }
    }

    // 去重（简单去重，保留第一次出现）
    const seen = new Set<string>();
    const unique = lines.filter((l) => {
      const key = l.toLowerCase().replace(/[，。、；：！？\s]/g, "");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return unique.map((l) => `- ${l}`).join("\n");
  }

  /** 格式化对话历史，提取关键信息供 LLM 分析。 */
  private formatHistory(history: LLMContent[]): string {
    const lines: string[] = [];
    for (const c of history) {
      const role = c.role === "user" ? "用户" : "AI";
      const parts = c.parts ?? [];
      for (const p of parts) {
        if (p.text) {
          const text = p.text.length > 2000
            ? p.text.slice(0, 2000) + `…（已截断，共 ${p.text.length} 字符）`
            : p.text;
          lines.push(`[${role}] ${text}`);
        } else if (p.functionCall) {
          const fc = p.functionCall;
          lines.push(`[${role} 调用工具] ${fc.name}(${JSON.stringify(fc.args).slice(0, 200)})`);
        } else if (p.functionResponse) {
          const fr = p.functionResponse;
          const output = typeof fr.response?.output === "string"
            ? fr.response.output.slice(0, 200)
            : typeof fr.response?.error === "string"
              ? `错误: ${fr.response.error.slice(0, 200)}`
              : "";
          lines.push(`[工具结果] ${fr.name}: ${output}`);
        }
      }
    }
    return lines.join("\n");
  }

  /** 解析 LLM 返回的记忆文本，提取有效条目。 */
  private parseMemories(text: string): string[] {
    const memories: string[] = [];
    const lines = text.split("\n");
    let skippedTooShort = 0;
    let skippedInvalid = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      const match = trimmed.match(/^[-*]\s+(.+)/) || trimmed.match(/^\d+\.\s+(.+)/);
      if (!match) continue;

      const content = match[1]!.trim();
      if (content.length <= 5) {
        skippedTooShort++;
        logger.debug(`[autoMemory] 解析跳过(过短<=5): "${content}"`);
        continue;
      }
      if (content.includes("暂无") || content.includes("没有值得记录")) {
        skippedInvalid++;
        logger.debug(`[autoMemory] 解析跳过(无效内容): "${content}"`);
        continue;
      }
      memories.push(content);
    }

    if (skippedTooShort > 0) logger.debug(`[autoMemory] 解析过滤 | 过短=${skippedTooShort} | 无效=${skippedInvalid}`);
    return memories;
  }

  /**
   * 去重：综合策略检查新记忆是否与已有记忆重复。
   * 1. 完全匹配：normalized 后完全相同 → 跳过
   * 2. 包含匹配：新记忆的 normalized 文本被已有记忆包含 → 跳过
   * 3. 关键词交集：提取 3+ 字的关键词，交集 > 50% → 跳过
   */
  private deduplicate(newMemories: string[], existing: string): string[] {
    if (!existing) return newMemories;

    const existingLower = existing.toLowerCase();
    const existingNormalized = existingLower.replace(/[，。、；：！？?、\s\-()[\]（）【】《》""'']/g, "");

    return newMemories.filter((memory) => {
      const lower = memory.toLowerCase();
      const normalized = lower.replace(/[，。、；：！？?、\s\-()[\]（）【】《》""'']/g, "");

      // 1. 完全匹配
      if (existingNormalized.includes(normalized)) {
        logger.debug(`[autoMemory] 去重命中(完全匹配): "${memory}"`);
        return false;
      }

      // 2. 关键词交集检测
      const keywords = this.extractKeywords(memory);
      if (keywords.length >= 2) {
        const matchCount = keywords.filter((kw) => existingLower.includes(kw.toLowerCase())).length;
        if (matchCount >= keywords.length * 0.6) {
          logger.debug(`[autoMemory] 去重命中(关键词交集 ${matchCount}/${keywords.length}): "${memory}" | 关键词=[${keywords.join(",")}]`);
          return false;
        }
      }

      return true;
    });
  }

  /** 提取 3+ 字的中文关键词。 */
  private extractKeywords(text: string): string[] {
    const words: string[] = [];
    // 提取 3-6 字的关键词片段
    for (let len = 6; len >= 3; len--) {
      for (let i = 0; i <= text.length - len; i++) {
        const segment = text.slice(i, i + len);
        // 只保留纯中文/英文关键词，过滤标点
        if (/^[\u4e00-\u9fff\w]{3,}$/.test(segment)) {
          words.push(segment);
        }
      }
    }
    return [...new Set(words)];
  }
}

/**
 * 创建自动记忆管理器实例。
 * @param llm LLM 实例（用于提取记忆）
 * @param enabled 是否启用自动记忆，默认 true
 */
export function createAutoMemory(llm: LLM, enabled = true, getFile?: () => string | undefined, getStrongLLM?: () => Promise<LLM | null>): AutoMemory {
  return new AutoMemory(llm, enabled, getFile, getStrongLLM);
}
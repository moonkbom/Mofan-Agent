"use strict";
// 蓝图意图分类与决策工具（纯函数，零依赖全局状态）。
// 用于 main.js 的「自动模式」中判断是否需要为项目生成/注入/刷新蓝图。

/**
 * 意图分类：判断用户消息是否需要项目蓝图指引。
 * 返回 "dev"（开发任务，需要蓝图）| "qa"（问答/咨询，不需要）| "chat"（闲聊，不需要）| "unknown"
 * 设计原则：宁可误判为 dev（多注入一段蓝图），也别漏判（开发任务失去蓝图指引）。
 */
function classifyIntent(prompt) {
  const p = String(prompt || "").trim();
  if (!p) return "chat";

  // ── 明确闲聊（跳过蓝图）──
  if (/^(你好|hi|hello|hey|嗨|早|晚上好|下午好|晚安|再见|bye|拜拜)[\s!！。.~～]*$/i.test(p)) return "chat";
  if (/^(好的|ok|okay|明白了|知道了|懂了|收到|嗯|对|是的|没错|可以|行|没问题|thanks?|谢谢|thank you|got it)[\s!！。.~～]*$/i.test(p)) return "chat";
  if (/^(你是谁|你叫什么|你能做什么|你有什么功能|介绍一下你自己|what are you|who are you)/i.test(p)) return "chat";

  // ── 明确开发任务（需要蓝图）──
  const devRe = [
    /(写|创建|新建|搭建|开发|实现|做|弄|生成|给我写|帮我写|写一个|写个)/,
    /(改|修|优化|重构|调整|更新|升级|迁移|改造|重写)/,
    /(添加|增加|删除|移除|去掉|加上|补充|扩展|集成|对接)/,
    /(设计|架构|规划|拆分|组织|部署|发布|上线)/,
    /(build|create|make|develop|implement|generate|write|code|scaffold)/i,
    /(fix|refactor|optimize|update|upgrade|migrate|add|remove|delete|deploy|publish)/i,
    /(帮我.*(?:一个|个).*(?:网站|页面|应用|app|功能|系统|工具|组件|模块|项目|服务|接口|API|后台|前端|后端))/,
    /(安装|配置|集成|setup|install|configure|integrate)/i,
  ];
  for (let i = 0; i < devRe.length; i++) {
    if (devRe[i].test(p)) return "dev";
  }

  // ── 明确问答/咨询（跳过蓝图，蓝图是开发规范不是知识库）──
  const qaRe = [
    /^(什么是|什么叫|怎么|如何|为什么|解释|说明|介绍一下|帮我看看|分析一下|检查|review|这个.*是什么意思)/,
    /^(what|how|why|explain|describe|tell me about|check|review|what does|how does)/i,
    /^(查找|搜索|找一下|有没有|在哪里|列出|显示|查看|看看|find|search|look|show|list|display|check|see|view)/i,
    /(这段代码|这个函数|这个文件|这个类|这个方法|这个bug|这个错误|这个报错|这个异常)/,
    /(是什么意思|怎么用|怎么工作|怎么运行|原理|逻辑|区别|对比)/,
  ];
  for (let i = 0; i < qaRe.length; i++) {
    if (qaRe[i].test(p)) return "qa";
  }

  return "unknown";
}

/**
 * 判断项目是否有实质内容（不只是空目录或单一 README）。
 * 优先用 git ls-files，回退到目录列表。
 */
function hasProjectContent(cwd) {
  try {
    const { execFileSync } = require("child_process");
    const files = execFileSync("git", ["-C", cwd, "ls-files"], { encoding: "utf8", timeout: 3000 })
      .split("\n").filter(Boolean);
    if (files.length > 0) return true;
  } catch (e) { /* 非 git 项目，回退 */ }
  try {
    const { readdirSync } = require("fs");
    const entries = readdirSync(cwd).filter(function (n) { return !n.startsWith(".") && n !== "node_modules"; });
    return entries.length >= 2;
  } catch (e) { return false; }
}

/**
 * 统计项目文件数（用于增量刷新判断）。
 * 优先用 git ls-files，回退到目录遍历。
 */
function countProjectFiles(cwd) {
  try {
    const { execFileSync } = require("child_process");
    return execFileSync("git", ["-C", cwd, "ls-files"], { encoding: "utf8", timeout: 3000 })
      .split("\n").filter(Boolean).length;
  } catch (e) { return 0; }
}

/**
 * 检查蓝图是否需要刷新。
 * 条件：蓝图超过 24 小时 + 项目文件数增长超过 50% 或增加超过 20 个文件。
 * 刷新痕迹嵌入在蓝图文件末尾的元数据中：<!-- mofan-blueprint-meta: N -->
 */
function shouldRefreshBlueprint(cwd, blueprintPathFn) {
  try {
    const bpPath = blueprintPathFn(cwd);
    const fs = require("fs");
    const stat = fs.statSync(bpPath);
    if ((Date.now() - stat.mtimeMs) / 3600000 < 24) return false; // 不到 24 小时不刷新

    const curFiles = countProjectFiles(cwd);
    if (curFiles === 0) return false;

    const bp = fs.readFileSync(bpPath, "utf8");
    const m = bp.match(/<!-- mofan-blueprint-meta:\s*(\d+)\s*-->/);
    const oldFiles = m ? parseInt(m[1], 10) : 0;

    return curFiles > oldFiles * 1.5 || curFiles - oldFiles > 20;
  } catch (e) { return false; }
}

/**
 * 蓝图决策：决定本轮是否需要生成蓝图、是否注入蓝图、是否刷新过期蓝图。
 * 返回 { generate, inject, refresh }
 * - generate: 需要调用 API 生成新蓝图
 * - inject:   需要把蓝图拼到用户输入前面
 * - refresh:  蓝图存在但过期，需要调用 API 刷新（generate 优先于 refresh）
 */
function blueprintDecision(prompt, runCwd, blueprintPathFn) {
  const intent = classifyIntent(prompt);
  const fs = require("fs");
  const bpPath = blueprintPathFn(runCwd);
  let existing = "";
  try { existing = fs.readFileSync(bpPath, "utf8"); } catch (e) { /* 没有蓝图 */ }
  const hasContent = hasProjectContent(runCwd);

  // 闲聊 → 完全不碰蓝图
  if (intent === "chat") return { generate: false, inject: false, refresh: false };

  // 问答 → 不注入蓝图（蓝图是开发规范，不是知识库）
  if (intent === "qa") return { generate: false, inject: false, refresh: false };

  // 开发意图 → 需要蓝图
  if (intent === "dev") {
    if (existing) {
      return { generate: false, inject: true, refresh: shouldRefreshBlueprint(runCwd, blueprintPathFn) };
    }
    return { generate: true, inject: false, refresh: false };
  }

  // 未知意图 → 看项目状态
  if (!hasContent && prompt.length < 30) {
    // 空项目 + 短消息 → 试探性输入，不要蓝图
    return { generate: false, inject: false, refresh: false };
  }
  // 有内容的项目 → 默认是开发任务，需要蓝图
  if (existing) {
    return { generate: false, inject: true, refresh: shouldRefreshBlueprint(runCwd, blueprintPathFn) };
  }
  return { generate: true, inject: false, refresh: false };
}

module.exports = { classifyIntent, hasProjectContent, countProjectFiles, shouldRefreshBlueprint, blueprintDecision };
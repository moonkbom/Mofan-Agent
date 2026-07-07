"use strict";
// 全自动开发（autodev）：项目类型模板 + 需求访谈出题提示词。
// 流水线本体在渲染进程（app.js）驱动：需求书 → 骨架 → 计划 → 逐项实现 → 验收。
// 每种类型给出「技术倾向 + 验证方式」提示，注入骨架阶段的提示词；模型可按需求书实情调整。

const TEMPLATES = [
  { id: "auto", label: "让 Agent 自己判断", hint: "" },
  { id: "web", label: "Web 网站 / Web 应用", hint: "技术倾向：Vite + React；内容展示为主的简单站可用纯 HTML/CSS/JS。验证：npm run build 通过，本地启动后确认页面可用。" },
  { id: "api", label: "API 后端服务", hint: "技术倾向：Node.js Express 或 Python FastAPI，数据库优先 SQLite（零配置）。验证：启动服务后用 curl 逐个实测接口。" },
  { id: "admin", label: "管理后台 / Dashboard", hint: "技术倾向：Vite + React + Ant Design（或同类组件库），数据先用 SQLite 或内置模拟接口。验证：构建通过 + 列表增删改查实测。" },
  { id: "saas", label: "SaaS 系统（多用户/登录）", hint: "技术倾向：Next.js 全栈 + SQLite（Prisma），内置注册登录。验证：构建通过 + 注册→登录→核心功能全流程实测。" },
  { id: "aichat", label: "AI Chat / RAG 知识库", hint: "技术倾向：Python FastAPI 后端 + 简洁网页聊天前端；模型接口做成 OpenAI 兼容可配置（默认 http://127.0.0.1:8888/v1）；RAG 检索可用 SQLite + 向量或关键词方案起步。验证：启动后实测一轮问答链路。" },
  { id: "script", label: "自动化脚本 / 爬虫", hint: "技术倾向：Python（requests / playwright），务必带限速、重试与结果落盘。验证：真跑一次拿到样例数据存成文件。" },
  { id: "desktopapp", label: "桌面软件", hint: "技术倾向：Electron。验证：npm start 能打开窗口且核心功能可操作。" },
  { id: "mobile", label: "移动 APP", hint: "技术倾向：React Native + Expo（无需 Xcode 即可开发）。验证：expo 启动无报错、关键页面能渲染；给出手机上预览的步骤。" },
  { id: "extension", label: "浏览器插件", hint: "技术倾向：Chrome Manifest V3（配 Vite 构建）。验证：构建产物结构正确（manifest/背景/内容脚本齐全），README 写清加载到浏览器的步骤。" },
  { id: "devops", label: "DevOps / 部署系统", hint: "技术倾向：Docker Compose + Shell/Python 脚本。验证：docker compose config 校验通过，脚本支持 dry-run 并实测。" },
  { id: "platform", label: "大型平台（ERP/CRM/财务/算力管理等）", hint: "技术倾向：Next.js 全栈 + SQLite 起步，按模块分期：先把最核心的 1-2 个模块做到真正能用，其余全部列入里程碑逐个交付。验证：每个模块完成即启动实测。" },
];

const INTERVIEW_SYSTEM = [
  "你是资深产品经理兼架构师。一位不懂编程的用户想让 AI 全自动开发一个项目，你负责需求访谈的出题。",
  "要求：",
  "- 出 5~8 个最关键的澄清问题，每个都必须影响开发决策，不问废话。",
  "- 用小白能听懂的话问，不用术语；每题配一个示例式提示（hint）帮助他理解怎么答。",
  "- 优先覆盖：给谁用/解决什么问题、核心功能有哪些、数据存哪里/要不要账号登录、界面偏好、做完要不要发布上线。",
  '- 只输出 JSON 数组，格式：[{"q":"问题","hint":"示例提示"}]。不要输出任何其他文字。',
].join("\n");

// 出题失败时的兜底通用问题（保证流水线永远能走下去）。
const FALLBACK_QUESTIONS = [
  { q: "这个项目是给谁用的？解决他们的什么问题？", hint: "例如：给我自己用，记录每天的开销" },
  { q: "列一下最核心的功能（3~6 条，按重要程度排）", hint: "例如：1.记一笔账 2.看本月汇总 3.分类统计图" },
  { q: "数据存在哪里？需要账号登录吗？", hint: "例如：就存我电脑上，不需要登录" },
  { q: "界面有什么偏好？（风格/颜色/参考的产品）", hint: "例如：简洁一点，像苹果风格" },
  { q: "做完需要发布到网上给别人用吗？", hint: "例如：不用，本机能跑就行" },
];

module.exports = { TEMPLATES, INTERVIEW_SYSTEM, FALLBACK_QUESTIONS };

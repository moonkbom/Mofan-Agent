# Agent 项目指南

## 项目简介

一个类似 Claude Code 的微型命令行 AI Agent，基于 OpenAI 兼容接口实现工具调用与 ReAct 思考-执行循环。可对接本地模型（MLX / Ollama / LM Studio 等）或任意 OpenAI 兼容云服务，默认对接本地 `http://127.0.0.1:8888/v1`。

### 核心特性

- **ReAct 循环**：单次任务内多轮「模型思考 → 工具调用 → 结果回传」
- **内置工具**：`readFile`、`writeFile`、`editFile`、`listFiles`、`grep`、`glob`、`executeCommand`、`webSearch`、`webFetch`、`remember`、`updatePlan`
- **流式输出**：模型思考与回复逐字实时显示
- **执行前确认**：写/改文件、执行命令前展示改动（含彩色 diff）并征求同意，`--auto` 可跳过
- **任务计划**：多步骤任务时用 `updatePlan` 列出待办清单并边做边更新
- **撤销改动**：写/改文件前自动记录旧状态，REPL 用 `/undo` 回滚
- **长期记忆**：跨会话记住用户偏好（存于 `~/.agent/memory.md`）
- **提示词优化**：把口语需求改写成清晰结构化提示词
- **技能系统**：可复用的命名工作流（内置 `code-review` / `explain` / `add-tests` / `commit`）
- **联网搜索**：基于 DuckDuckGo，无需 API Key
- **跨轮记忆与压缩**：保留完整工具调用上下文，历史过长时自动摘要压缩

---

## 技术栈

- **语言**：TypeScript（ES2022，NodeNext 模块）
- **CLI 框架**：Commander
- **环境管理**：dotenv（`.env`）
- **运行时**：Node.js ≥20.0.0
- **构建工具**：TypeScript 编译器（`tsc`）
- **开发运行**：tsx（热重载）

---

## 安装 / 构建 / 运行 / 测试

```bash
# 安装依赖
npm install

# 复制环境变量模板（按需修改接口地址/模型）
cp .env.example .env

# 构建
npm run build

# 类型检查（无构建）
npm run typecheck

# 开发模式（热重载）
npm run dev

# 清理构建产物
npm run clean

# 运行（构建后）
npm start
```

### 单次问答模式

```bash
# 基本用法
node dist/index.js "读取 README.md 并总结这个项目"

# 自动放行工具调用，不逐一确认
node dist/index.js "把 foo.ts 里的 bar 重命名为 baz" --auto

# 先优化提示词再执行
node dist/index.js "那个readme太啰嗦帮我弄简洁点" --optimize

# 使用技能
node dist/index.js --skill explain "src/agent.ts" --auto
```

### 交互式 REPL

```bash
node dist/index.js
# 输入 /help 查看全部命令，/plan 查看当前进度
```

---

## 配置（`.env`）

- `LLM_BASE_URL` — OpenAI 兼容接口地址，默认 `http://127.0.0.1:8888/v1`
- `LLM_MODEL` — 模型名称，默认 `Huihui-Qwen3-Coder-Next-abliterated-mlx-4bit`
- `LLM_API_KEY` — API Key（本地模型通常留空，云端服务才需要）
- `AGENT_SYSTEM_PROMPT` — 追加的系统提示词
- `AGENT_SKILLS_DIR` — 自定义技能目录（可覆盖/扩展内置 skills）

> **注意**：本 Agent 全靠函数调用驱动，依赖服务端支持 OpenAI 的工具调用（`tools` / `tool_calls`）；不支持工具调用的服务无法正常工作。

---

## 代码约定与注意事项

### 目录结构

- `src/index.ts` — CLI 入口，使用 Commander 解析参数，分发到单次问答或 REPL
- `src/agent.ts` — Agent 核心 ReAct 循环、执行前审批与历史压缩
- `src/llm.ts` — OpenAI 兼容接口封装（fetch 流式 + 格式互转 + 瞬时错误重试）
- `src/tools/` — 工具类型、注册表与内置工具实现
  - `builtin.ts` — 内置工具（readFile/writeFile/editFile/grep/glob/executeCommand 等）
  - `registry.ts` — 工具注册与调用包装
  - `types.ts` — 工具接口类型定义
- `src/approval.ts` / `src/render.ts` — 执行前确认交互与事件渲染
- `src/optimizer.ts` / `src/skills.ts` — 提示词优化与技能系统
- `src/memory.ts` / `src/changes.ts` / `src/plan.ts` — 长期记忆、改动撤销与任务计划
- `skills/` — 内置技能（Markdown 文件，可自由增删）

### 桌面版模块结构

- `desktop/main.js` — 主进程入口，IPC 路由注册，全局状态管理
- `desktop/app.js` — 渲染进程，UI 渲染与事件处理
- `desktop/blueprint-utils.js` — 蓝图意图分类与决策（纯函数，零依赖全局状态）
- `desktop/connections.js` — 连接档案管理、密钥加解密、API 连接测试
- `desktop/tools.js` — 浏览器/电脑操控工具定义
- `desktop/scheduler.js` — 定时任务调度器（computeNextRun 纯函数）
- `desktop/autodev.js` — 全自动开发模板与访谈问题
- `desktop/preload.js` — Electron preload 脚本
- `desktop/vendor.js` — 第三方依赖打包

### 工具调用约定

- **readFile**：输出带行号，支持 `offset` / `limit` 分段读取大文件；行号仅作显示，调用 `editFile` 时 `oldString` 不要包含行号前缀
- **writeFile**：整体覆盖/新建文件，自动创建父目录；用于新建或整体重写
- **editFile**：精确文本替换（外科手术式），默认要求唯一匹配；`replaceAll=true` 可替换全部匹配
- **executeCommand**：带危险命令黑名单（如 `rm -rf /`、`sudo`、`dd`、fork 炸弹等）与超时（30s），避免被模型诱导执行破坏性操作
- **grep**：优先 ripgrep，缺失时回退纯 Node 遍历；支持 `glob` 过滤文件名
- **glob**：优先 ripgrep `--files`，回退纯 Node 递归；支持 `**/*/?`
- **remember**：记住用户长期偏好，跨会话生效
- **updatePlan**：维护任务待办清单（`pending` / `in_progress` / `completed`）

### 代码风格

- **严格模式**：启用 `strict`、`noImplicitAny`、`strictNullChecks` 等
- **无副作用**：工具函数通过 `ToolContext` 注入依赖，避免直接读 `process.env`
- **错误处理**：工具执行统一包装错误，`ok=false` 时 `output` 描述失败原因供模型纠错
- **文件大小限制**：单次读取上限 1MB，grep 搜索最多 200 条匹配
- **目录跳过**：默认忽略 `.git`、`node_modules`、`dist`、`build`、`.next` 等目录

### 命令行参数

- `[prompt]` — 可选提示词：提供则单次问答，省略则进入交互式 REPL
- `-m, --model <model>` — 覆盖 `.env` 中的 `LLM_MODEL`
- `--max-loops <n>` — 单次任务最大思考循环数
- `--auto` — 跳过所有执行前确认，自动放行工具调用
- `--optimize` — 先把口语需求优化成清晰提示词再执行
- `--skill <name>` — 使用指定技能（见 `skills/` 目录）

### REPL 命令

- `/help` — 查看全部命令
- `/plan` — 查看当前任务进度
- `/undo` — 逐步回滚最近的改动（新建文件会被删除）
- `/skills` — 查看可用技能
- `/skill <name> [补充]` — 调用指定技能
- `/opt <需求>` — 优化提示词
- `/memory` — 查看长期记忆
- `/remember <内容>` — 添加一条长期记忆

---

## 快速检查清单

- [ ] Node ≥20.0.0
- [ ] `.env` 中 `LLM_BASE_URL` 正确（默认本地 8888 端口）
- [ ] LLM 支持 OpenAI 工具调用（`tools` / `tool_calls`）
- [ ] ripgrep 可选（用于更快的 grep/glob），缺失时自动回退纯 Node
- [ ] 首次运行建议 `--auto` 跳过确认，熟悉后再启用交互式审批

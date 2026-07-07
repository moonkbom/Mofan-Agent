# agent

一个类似 Claude Code 的微型命令行 AI Agent，基于 **OpenAI 兼容接口**实现工具调用与 ReAct 思考-执行循环。可对接本地模型（MLX / Ollama / LM Studio 等）或任意 OpenAI 兼容云服务，默认对接本地 `http://127.0.0.1:8888/v1`。

## 特性

- **ReAct 循环**：单次任务内多轮「模型思考 → 工具调用 → 结果回传」，直到给出最终答复。
- **内置工具**：
  - 读取/搜索：`readFile`（带行号、可分段）、`grep`、`glob`、`listFiles`
  - 改动：`editFile`（单处精确替换）、`multiEdit`（单文件多处，原子）、`applyPatch`（跨多文件新增/改/删，原子）、`editNotebook`（Jupyter .ipynb 单元格）、`writeFile`（整体写入）
  - 执行：`executeCommand`（持久化终端，cd/env 跨命令保留；带危险命令黑名单与超时）
  - 后台进程：`bgStart` / `bgOutput` / `bgStop` / `bgList`（起 dev server 等长驻进程，边跑边读）
  - git：`gitInfo`（只读查看状态/改动/历史）、`gitCommit`（本地提交，不推送）
  - 联网：`webSearch`（联网搜索）、`webFetch`（抓取网页正文）
  - 记忆：`remember`（记住用户长期偏好）
  - 计划：`updatePlan`（维护任务待办清单）
  - 子任务：`delegate`（把子任务交给子 Agent）、`delegateMany`（多个子任务并行）
- **持久化终端**：命令在同一个 shell 会话里顺序执行，`cd`、`export` 等状态跨命令保留。
- **后台进程**：用 `bgStart` 启动长驻进程（如 `npm run dev`），`bgOutput` 增量读输出、`bgStop` 停止。
- **流式输出**：模型思考与回复逐字实时显示，接近打字机效果；等待期间有"思考中"转圈动画（仅终端）。`/history` 可查看上下文用量。
- **执行前确认**：写文件 / 改文件 / 执行命令前先展示改动（含彩色 diff）并征求同意，`--auto` 可跳过。
- **细粒度权限 + 档位**：allow/deny 规则决定某操作「直接放行 / 直接拒绝 / 照常询问」；`deny` 是硬拦截（连 `--auto` 也拦）。档位：`--auto`（全自动）、`--accept-edits`（自动放行改文件、命令仍确认）、默认（都确认）。见下「权限规则」。
- **沙箱隔离**（仅 macOS）：`--sandbox` 让命令在 `sandbox-exec` 笼子里运行，文件写入（含 `writeFile`/`editFile`）限制在项目目录与临时目录，从源头挡住对系统其它位置的改动（读取/联网不受限）。
- **工作树隔离**：`--worktree` 让 Agent 在独立的 git 工作树（新分支）里改代码，完全不碰你当前分支/工作区，改完你再决定合并或丢弃。放手让它干也不怕弄乱。
- **钩子（Hooks）**：在工具调用前后自动跑脚本（如改完文件自动格式化、执行命令前记日志）；`preToolUse` 钩子非零退出可拦截操作。见下「钩子」。
- **任务计划**：多步骤任务时模型用 `updatePlan` 列出待办清单并边做边更新状态；REPL 用 `/plan` 查看当前进度。
- **计划模式**：`--plan`（单次，只出方案不执行）或 `/plan-mode <任务>`（交互，出方案→批准→执行）。计划阶段只用只读工具，绝不动手，防止跑偏乱改（类似 Claude Code 的 Plan Mode）。
- **子 Agent（可配置）**：用 `delegate` 把相对独立的子任务交给子 Agent 独立完成，只把结论带回主对话（隔离上下文、不递归）。默认是只读调研子 Agent；也可在 `agents/` 目录定义**自定义子 Agent 类型**（各有提示词与可用工具），`delegate` 按名字调用。内置 `reviewer`（只读审查）/ `implementer`（可读写实现）。见下「自定义子 Agent」。
- **MCP 扩展**：通过标准 MCP 协议接入任意外部工具服务器（支持 stdio 本地进程与 SSE 远程 HTTP 两种传输），即插即用地扩展能力（文件系统、数据库、浏览器、各种 API…），类似 Claude Code 的 MCP。见下「接入外部工具」。
- **批量编辑**：`multiEdit`（一个文件里一次改多处）、`applyPatch`（跨多个文件一次新增/改/删），均原子生效——任一处失败则整体不改。
- **撤销改动**：写/改文件前自动记录旧状态，REPL 用 `/undo` 逐步回滚（新建的文件会被删除）。
- **长期记忆**：记住你的偏好/习惯并跨会话生效（存于 `~/.agent/memory.md`）。REPL 用 `/remember <内容>` 添加、`/memory` 查看，模型也能用 `remember` 工具主动记下。
- **提示词优化**：把口语需求改写成清晰、结构化的提示词（面向小白，类似 Trae 的"优化提示词"）。REPL 用 `/opt <需求>`，单次命令加 `--optimize`。
- **技能系统**：可复用的命名工作流（类似 Claude Code 的 skills / superpowers）。内置 `code-review` / `explain` / `add-tests` / `commit`；REPL 用 `/skills` 查看、`/skill <名> [补充]` 调用，单次命令用 `--skill <名>`。技能就是 `skills/` 目录下的 Markdown 文件，可自由增删。
- **项目配置**：读取项目根的 `AGENTS.md`（项目简介、构建方式、代码约定等，支持用 `@相对路径` 引用其它文件）自动注入系统提示词，让它更懂你的项目（类似 Claude Code 的 CLAUDE.md）。REPL 用 `/init` 让它自动分析项目并生成。
- **会话保存/恢复**：对话历史按项目自动保存（存于 `~/.agent/sessions/`），支持多条命名会话：`/sessions` 列出、`/resume [id]` 恢复、`/fork` 从当前对话分叉出新线、`/save [标题]` 命名保存、`/search <词>` 在历史里搜索。
- **@提到文件**：消息里用 `@路径`（如 `@src/agent.ts`）直接把文件内容带进对话，省去手动让它读取；支持多个、自动跳过不存在的。
- **联网搜索**：基于 DuckDuckGo，无需 API Key，让模型能获取最新/外部信息。
- **git 集成**：`gitInfo` 查看状态/改动/历史（只读，无需确认），`gitCommit` 本地提交（走执行前确认，不推送）；均用 execFile 传参，避免命令注入。
- **跨轮记忆与压缩**：保留完整工具调用上下文，历史过长时自动摘要压缩（也可 `/compact` 手动压缩）；瞬时网络/限流错误自动重试。
- **JSON 输出**：单次命令加 `--json`，以结构化 JSON（`ok`/`text`/`steps`）输出结果，便于脚本 / CI / 程序对接（headless，自动放行工具；日志走 stderr，结果走 stdout）。
- **可中断**：交互模式下任务跑偏时按 `Ctrl+C` 中断本次任务（不退出程序），空闲时 `Ctrl+C` 才退出。
- **两种模式**：带参数为单次问答，无参数进入交互式 REPL。

## 快速开始

```bash
npm install
cp .env.example .env      # 按需修改接口地址/模型（本地模型无需 API Key）
npm run build

# 单次问答（改动前会征求确认）
node dist/index.js "读取 README.md 并总结这个项目"

# 自动放行工具调用，不逐一确认
node dist/index.js "把 foo.ts 里的 bar 重命名为 baz" --auto

# 先把大白话优化成清晰提示词再执行
node dist/index.js "那个readme太啰嗦帮我弄简洁点" --optimize

# 用「解释代码」技能，让它把某个文件讲清楚
node dist/index.js --skill explain "src/agent.ts" --auto

# 结构化 JSON 输出（接脚本/CI）：结果在 stdout，日志在 stderr
node dist/index.js "读取 README.md 并总结" --json 2>/dev/null | jq .text

# 交互式会话（/opt 优化、/skills 看技能、/help 看全部命令）
node dist/index.js
```

## 桌面版（Electron，AI 科技风界面）

`desktop/` 是一个复用 Agent 核心的桌面应用：聊天窗口、流式显示、工具调用可视化、改动前弹窗确认、可选项目文件夹、可中断。

```bash
cd desktop
npm install     # 首次：安装 electron
npm start        # 启动桌面窗口（需先在项目根 npm run build 构建好 dist/）
```

启动前确保本地模型服务在运行。窗口右上角可切换项目文件夹与查看当前模型。

## 全局安装

装成全局命令后，可在任意项目目录里直接敲 `agent`：

```bash
npm link          # 本地开发用；发布后可 npm install -g agent

# 若提示 “command not found: agent”，说明 npm 全局 bin 目录不在 PATH，
# 把下面这行加进 ~/.zshrc（或 ~/.bashrc）后重开终端：
export PATH="$(npm config get prefix)/bin:$PATH"

# 之后在任意项目里：
cd ~/你的项目 && agent
```

## 权限规则

用 allow/deny 规则决定某操作是「直接放行 / 直接拒绝 / 照常询问」。`deny` 是硬拦截（连 `--auto` 也会拦）。在 `.agent/permissions.json`（项目）或 `~/.agent/permissions.json`（全局）配置：

```json
{
  "allow": ["executeCommand:npm test", "executeCommand:npm run *", "gitInfo"],
  "deny": ["executeCommand:rm *", "executeCommand:sudo *"]
}
```

规则形如 `工具名`（匹配该工具任意调用）或 `工具名:通配模式`（`*` `?` 匹配命令或路径）。交互模式里也可用 `/allow <规则>`、`/deny <规则>`、`/permissions`。

## 自定义子 Agent

在 `agents/` 目录（内置 + 项目级）放 Markdown 定义子 Agent 类型，`delegate` 用 `agent` 参数按名字调用：

```markdown
---
name: reviewer
description: 只读代码审查子 Agent
tools: read      # read（只读，默认）| all（全部，含写/执行）| 逗号分隔工具名
---
你是一个严谨的代码审查子 Agent……（这里写它的提示词/工作方式）
```

主 Agent 的系统提示里会自动列出可用子 Agent 类型。可写子 Agent（`tools: all`）仍受 `deny` 权限规则约束。

## 钩子（Hooks）

在工具调用前后自动运行脚本。配置 `.agent/hooks.json`（或全局 `~/.agent/hooks.json`）：

```json
{
  "postToolUse": [
    { "matcher": "editFile|writeFile|multiEdit|applyPatch", "command": "prettier --write ." }
  ],
  "preToolUse": [
    { "matcher": "executeCommand", "command": "echo \"$AGENT_TOOL_ARGS\" >> ~/agent-cmd.log" }
  ]
}
```

`matcher` 是工具名正则；`command` 在项目目录运行，可用环境变量 `AGENT_TOOL_NAME` / `AGENT_TOOL_ARGS` / `AGENT_CWD`。`preToolUse` 钩子非零退出会**拦截**该次工具调用（可做自定义策略），`postToolUse` 在工具成功后运行。

## 接入外部工具（MCP）

通过标准 MCP 协议接入外部工具服务器，即插即用。在项目根 `.agent/mcp.json`（或全局 `~/.agent/mcp.json`）中配置：

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/你的/目录"]
    },
    "remote": {
      "url": "http://127.0.0.1:9000/sse"
    }
  }
}
```

支持两种传输：`command`（本地子进程，stdio）与 `url`（远程 HTTP，SSE）。启动时自动连接、发现工具，并以 `mcp__<服务器名>__<工具名>` 注册进来供模型调用。无该配置时零开销。

## 远程 / 服务化部署

把 Agent 跑成一个 HTTP 服务，供远程或程序化调用：

```bash
# 启动服务（默认仅监听本地 127.0.0.1:8787）
agent serve --port 8787 --token 你的密钥

# 调用（另一个终端或远程机器）
curl -X POST http://127.0.0.1:8787/run \
  -H "Authorization: Bearer 你的密钥" \
  -H "Content-Type: application/json" \
  -d '{"prompt":"读取 README.md 并总结"}'
# → {"ok":true,"text":"...","steps":[...]}

# 健康检查
curl -H "Authorization: Bearer 你的密钥" http://127.0.0.1:8787/health
```

> ⚠️ 服务模式会**自动放行**工具（无法交互确认），Agent 能执行命令、改文件。**务必**：只监听本地或内网、**配 `--token`**（或环境变量 `AGENT_SERVE_TOKEN`）、切勿裸奔暴露到公网。危险命令黑名单仍然生效。

## 配置

在 `.env` 中设置（参考 `.env.example`）：

- `LLM_BASE_URL`（可选）— OpenAI 兼容接口地址，默认 `http://127.0.0.1:8888/v1`。
- `LLM_MODEL`（可选）— 模型名称，默认 `Huihui-Qwen3-Coder-Next-abliterated-mlx-4bit`。
- `LLM_API_KEY`（可选）— 本地模型通常留空；云端服务才需要填。
- `AGENT_SYSTEM_PROMPT`（可选）— 追加的系统提示词。
- `AGENT_SKILLS_DIR`（可选）— 自定义技能目录。
- `AGENT_MEMORY_FILE` / `AGENT_SESSION_DIR`（可选）— 覆盖记忆文件与会话目录（默认在 `~/.agent/`）。

> 依赖服务端支持 OpenAI 的工具调用（`tools` / `tool_calls`）；本 Agent 全靠函数调用驱动，不支持工具调用的服务无法正常工作。

## 测试

```bash
npm test          # 运行自动化测试（Node 自带 node:test + tsx，无额外依赖）
npm run typecheck # 类型检查
npm run build     # 编译到 dist/
```

## 目录结构

- `src/agent.ts` — Agent 核心 ReAct 循环、执行前审批与历史压缩。
- `src/llm.ts` — OpenAI 兼容接口封装（fetch 流式 + 格式互转 + 瞬时错误重试）。
- `src/tools/` — 工具类型、注册表与内置工具实现。
- `src/approval.ts` / `src/render.ts` — 执行前确认交互与事件渲染。
- `src/optimizer.ts` / `src/skills.ts` — 提示词优化与技能系统。
- `src/memory.ts` / `src/changes.ts` / `src/plan.ts` — 长期记忆、改动撤销与任务计划。
- `src/project-config.ts` — 项目配置（AGENTS.md）加载与 /init 生成。
- `src/session.ts` — 会话历史的保存与恢复。
- `src/mentions.ts` — @提到文件的展开。
- `src/agents.ts` — 子 Agent 类型定义的加载与工具解析。
- `skills/` / `agents/` — 内置技能与子 Agent 定义（Markdown，可自行增删）。
- `src/server.ts` / `src/runtime.ts` — HTTP 服务模式与运行时装配。
- `src/shell.ts` / `src/background.ts` — 持久化终端会话与后台进程管理。
- `src/permissions.ts` — 细粒度权限规则（allow/deny）。
- `src/sandbox.ts` — macOS 沙箱（workspace-write）profile 与包装。
- `src/hooks.ts` — 工具前后钩子（preToolUse/postToolUse）。
- `src/worktree.ts` — git worktree 隔离。
- `src/mcp.ts` — MCP 客户端（接入外部工具服务器）。
- `src/repl.ts` / `src/index.ts` — REPL 与 CLI 入口。

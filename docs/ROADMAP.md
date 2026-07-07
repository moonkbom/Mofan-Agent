# 鲁班 Agent · 项目路线图

> 国产自研 AI 开发 Agent 工具 · 演进式对标 Claude Code / Codex / Trae
> 起始基线:现有 `/Users/moon/agent` 项目(v0.1.0,5179 行 TS,功能广度 70-80%)
> 编制日期:2026-07-02

---

## 一、项目愿景

### 1.1 命名

**鲁班 Agent**(LuBan Agent)——取自中国工匠之神鲁班,寓意"匠心铸工具,自主强开发"。

- 包名:`luban-agent`(npm)
- CLI 命令:`luban`
- 仓库:`luban-agent`

### 1.2 定位

面向国内开发者的开源 AI 开发 Agent,以 CLI 为核心、IDE 插件为延伸,深度适配国产模型与本土生态,在功能上对标 Claude Code,在隔离上学习 Codex,在协同上借鉴 Trae。

### 1.3 核心价值观

1. **国产优先** — 模型、生态、文档、语境全链路本土化
2. **离线可用** — 本地模型优先,网络不稳也能干活
3. **初学者友好** — 渐进式难度,源码即教材
4. **匠心精神** — 不堆功能,每个模块做到位
5. **开放扩展** — 技能/子 Agent/工具零代码门槛

---

## 二、现状基线(基于对标报告)

### 2.1 已具备能力

- ReAct 循环 + 事件流([agent.ts](file:///Users/moon/agent/src/agent.ts))
- 16+ 内置工具([builtin.ts](file:///Users/moon/agent/src/tools/builtin.ts))
- 流式输出 + 工具调用 + 重试([llm.ts](file:///Users/moon/agent/src/llm.ts))
- 交互式 REPL + 20+ 斜杠命令([repl.ts](file:///Users/moon/agent/src/repl.ts))
- MCP 集成(stdio + SSE)([mcp.ts](file:///Users/moon/agent/src/mcp.ts))
- 权限/钩子/沙箱/工作树/后台进程/会话持久化/子 Agent/技能/HTTP 服务
- 21 个测试文件,14 个内置技能

### 2.2 综合评级(对标三大工具)

| 维度 | 当前 | 目标(A 级) | 差距 |
|---|---|---|---|
| 架构 | B+ | A | 状态机 + 并发 |
| 算法效率 | B- | A | 增量计数 + 并行 |
| 功能完整 | B | A | 多模态 + LSP |
| 创新 | B+ | A | 国产化护城河 |
| 安全 | C | A | P0 修复 + 跨平台沙箱 |
| 可扩展 | B+ | A | 拆模块 + 统一校验 |
| 可维护 | B | A | 拆 builtin + 集成测试 |
| 开发效率 | B | A | LSP + 并行 |
| 错误处理 | B- | A | 超时 + 状态一致 |
| 体验 | B- | A | 多行 + 富文本 + spinner |
| **综合** | **B** | **A** | **2-3 个月演进** |

---

## 三、五阶段路线图

### 阶段 0:基线加固(P0 安全与数据完整性修复)

**目标**:消除高危安全问题,达到"准生产级"基线。

**前置学习**(初学者):
- Node.js 异步编程(async/await、Promise、AbortController)
- TypeScript 严格模式
- HTTP/SSSE 流式协议
- 正则表达式与 shell 解析

**任务清单**:

| 编号 | 任务 | 工作量 | 关键文件 |
|---|---|---|---|
| S0-1 | SSRF 防护:webFetch/webSearch 加内网/元数据地址过滤 + fetch 超时 | 0.5 天 | [builtin.ts:748-779](file:///Users/moon/agent/src/tools/builtin.ts#L748-L779) |
| S0-2 | 流式超时:streamChat 加 AbortController(120s 空闲 + 600s 整体) | 0.5 天 | [llm.ts:274-354](file:///Users/moon/agent/src/llm.ts#L274-L354) |
| S0-3 | 压缩修复:compactCore 边界退化(末尾全工具结果时保留 recent) | 0.5 天 | [agent.ts:478-499](file:///Users/moon/agent/src/agent.ts#L478-L499) |
| S0-4 | TOCTOU 修复:applyPatch 第二遍重读 + mtime 比对 | 0.5 天 | [builtin.ts:1158-1208](file:///Users/moon/agent/src/tools/builtin.ts#L1158-L1208) |
| S0-5 | gitCommit 默认 addAll=false,加 .env/密钥检测提示 | 0.2 天 | [builtin.ts:964](file:///Users/moon/agent/src/tools/builtin.ts#L964) |
| S0-6 | summarize 传 signal,中断可取消 | 0.2 天 | [agent.ts:514](file:///Users/moon/agent/src/agent.ts#L514) |
| S0-7 | 清理过时注释(registry.ts/types.ts 残留 Gemini) | 0.1 天 | [registry.ts](file:///Users/moon/agent/src/tools/registry.ts) |
| S0-8 | 补充 builtin.ts 单元测试(SSRF/TOCTOU/边界) | 1 天 | tests/ |

**里程碑**:通过所有 P0 测试,综合评级 B → B+。

**预计周期**:1 周(初学者节奏)。

---

### 阶段 1:核心对标(功能补齐到 A-级)

**目标**:补齐三大工具的核心功能,达到 Claude Code 80% 深度。

**前置学习**:
- JSON Schema 校验
- 并发编程(Promise.all、Map 并发)
- token 计数(tiktoken)
- shell-quote 解析

**任务清单**:

| 编号 | 任务 | 工作量 | 收益 |
|---|---|---|---|
| S1-1 | 并行工具执行(独立 call 并发 + id 配对) | 1 天 | 吞吐 +3-5x |
| S1-2 | 历史增量 token 计数(替代全量 JSON.stringify) | 0.5 天 | 长会话性能 |
| S1-3 | 统一工具参数 JSON Schema 校验层 | 1 天 | 类型安全 |
| S1-4 | 危险命令 shell-quote 解析替代正则黑名单 | 1 天 | 安全显著提升 |
| S1-5 | 拆分 builtin.ts(每工具一文件,tools/files/tools/shell/tools/web) | 1 天 | 可维护性 |
| S1-6 | 历史落库语义对齐(中断/上限分支精简化) | 0.5 天 | 续接正确性 |
| S1-7 | finishReason 透传(便于排查) | 0.2 天 | 可观测 |
| S1-8 | 集成测试(端到端跑真实任务) | 1 天 | 质量保障 |
| S1-9 | 审计日志(所有工具调用落盘) | 0.5 天 | 合规基础 |

**里程碑**:综合评级 B+ → A-。✅ 已完成（253 测试全绿）

**实施记录**:
- S1-5: 拆分 builtin.ts（1437 行 → 27 文件，单文件最大 127 行）✅
- S1-3: 统一工具参数 JSON Schema 校验层（零依赖递归校验器）✅
- S1-4: 危险命令 shell-quote 解析（AST 解析器 + 双层检测）✅
- S1-1: 并行工具执行（Promise.all + id 配对 + 顺序回传）✅
- S1-2: 历史增量 token 计数（O(1) 增量缓存替代全量序列化）✅
- S1-6: 历史落库语义对齐（提取 appendNoticeAndCommit + error 分支保留已完成回合）✅
- S1-7: finishReason 透传（final 分支携带 + 非 STOP 时显示）✅
- S1-9: 审计日志（JSON Lines 落盘 + 串行化写入 + success/error/rejected 三态）✅
- S1-8: 集成测试（10 个端到端场景：读写/编辑/纠错/并行/中断/权限/压缩）✅

**预计周期**:2 周。

---

### 阶段 2:国产化差异化(鲁班 Agent 的护城河)

**目标**:完成国产模型适配与中文语境优化,形成差异化竞争力。

**前置学习**:
- OpenAI 兼容协议细节
- 国产模型 API 差异(通义/DeepSeek/智谱/Kimi)
- 提示词工程
- 中文分词与搜索

**任务清单**:

| 编号 | 任务 | 工作量 | 收益 |
|---|---|---|---|
| S2-1 | 国产模型适配层(统一工具调用格式转换) | 2 天 | 多模型支持 |
| S2-2 | 多模型路由(按任务类型自动选模型 + fallback) | 1 天 | 成本与质量平衡 |
| S2-3 | 系统提示词中文化(保留技术术语) | 0.5 天 | 中文语境 |
| S2-4 | commit/注释/文档中文生成(技能包) | 0.5 天 | 中文语境 |
| S2-5 | 中文语义搜索(拼音/同义词) | 1 天 | 搜索体验 |
| S2-6 | 敏感信息检测(.env/密钥/token 扫描) | 0.5 天 | 安全合规 |
| S2-7 | 本地模型一键接入(MLX/Ollama 配置向导) | 1 天 | 离线可用 |
| S2-8 | 中文文档体系(README/快速上手/API/技能开发) | 2 天 | 初学者友好 |
| S2-9 | 国产技能包(微信小程序/Spring Boot/Vue3/Uni-app) | 2 天 | 本土场景 |
| S2-10 | 多行输入 + Markdown 着色 + spinner | 1 天 | 体验提升 |
| S2-11 | Linux 沙箱(bubblewrap)+ Windows 沙箱 | 1.5 天 | 跨平台安全 |
| S2-12 | 会话 SQLite FTS 索引 | 1 天 | 搜索性能 |

**里程碑**:综合评级 A- → A,差异化护城河形成。

**预计周期**:3-4 周。

---

### 阶段 3:生态完善与协同

**目标**:补齐 LSP/IDE 集成与多 Agent 协同,达到 Claude Code/Trae 同级深度。

**前置学习**:
- LSP 协议(Language Server Protocol)
- VSCode 扩展开发
- 多 Agent 调度算法
- 图像输入处理(多模态)

**任务清单**:

| 编号 | 任务 | 工作量 | 收益 |
|---|---|---|---|
| S3-1 | LSP 集成(符号定义/引用/重命名) | 3 天 | 重构准确率 95%+ |
| S3-2 | 子 Agent 完整化(独立上下文 + 调度器) | 3 天 | 复杂任务分解 |
| S3-3 | 多 Agent 协同(架构/UI/审查人格库) | 2 天 | 对标 Trae |
| S3-4 | VSCode 扩展(共享 CLI 核心) | 5 天 | IDE 集成 |
| S3-5 | 多模态输入(图像 parts) | 2 天 | 场景扩展 |
| S3-6 | MCP 国产服务器(Gitee/飞书/钉钉) | 2 天 | 本土生态 |
| S3-7 | 国产 CI/CD 集成(极狐/Jenkins 钩子) | 1 天 | DevOps |
| S3-8 | 性能剖析与优化(火焰图 + 热点修复) | 1 天 | 性能 |

**里程碑**:综合评级 A → A+。

**预计周期**:4-5 周。

---

### 阶段 4:发布就绪与持续运营

**目标**:打包发布、建立社区、持续迭代。

**前置学习**:
- npm 发布流程
- CI/CD(GitHub Actions / Gitee Go)
- 语义化版本
- 社区运营

**任务清单**:

| 编号 | 任务 | 工作量 | 收益 |
|---|---|---|---|
| S4-1 | 包名迁移(agent → luban-agent)+ CLI 重命名 | 0.5 天 | 品牌 |
| S4-2 | npm 发布 + 国内镜像同步(cnpm/taobao) | 0.5 天 | 分发 |
| S4-3 | 一键安装脚本(curl/brew/scoop) | 0.5 天 | 上手 |
| S4-4 | 用户文档站(VitePress + 中文) | 2 天 | 文档 |
| S4-5 | 视频教程(快速上手 + 技能开发) | 2 天 | 教学 |
| S4-6 | 示例项目库(各技术栈模板) | 2 天 | 学习 |
| S4-7 | CI 流水线(测试/构建/发布自动化) | 1 天 | 质量 |
| S4-8 | Issue/PR 模板 + 行为准则 | 0.5 天 | 社区 |
| S4-9 | 容器化执行后端(可选,Docker) | 5 天 | 隔离升级 |
| S4-10 | 桌面端统一(Electron 共享 CLI 核心) | 5 天 | GUI |

**里程碑**:v1.0 正式发布,社区启动。

**预计周期**:3-4 周(不含容器化与桌面端)。

---

## 四、技术栈与架构演进

### 4.1 技术栈选型(初学者友好)

| 层 | 当前 | 演进 | 理由 |
|---|---|---|---|
| 语言 | TypeScript | TypeScript(保持) | 初学者友好,生态成熟 |
| 运行时 | Node.js ≥20 | Node.js ≥20(保持) | LTS 稳定 |
| CLI 框架 | Commander | Commander(保持) | 轻量足够 |
| 模型协议 | OpenAI 兼容 | OpenAI 兼容 + 国产扩展 | 兼容性最大化 |
| 数据存储 | JSON 文件 | JSON + SQLite(索引) | 渐进升级 |
| 测试 | node:test | node:test(保持) | 零依赖 |
| 沙箱 | seatbelt(macOS) | + bubblewrap(Linux) + Sandbox(Windows) | 跨平台 |
| IDE 集成 | 无 | VSCode 扩展 | 主流 |
| 桌面端 | Electron(独立) | Electron(共享核心) | 复用 |
| 性能模块 | 无 | Rust(N-API,可选) | 后期热点优化 |

**关键决策**:不引入 Rust(Codex 路线)与不引入纯 Python(Trae 部分路线),保持纯 TypeScript,降低初学者门槛。性能瓶颈用 N-API 可选引入 Rust。

### 4.2 架构演进路径

```
当前(阶段 0 基线):
┌─────────────────────────────────────┐
│ CLI(REPL) / HTTP serve / Electron  │
├─────────────────────────────────────┤
│        Agent(ReAct 循环)            │
├─────────────────────────────────────┤
│  Tools(16+)  Skills  SubAgents     │
├─────────────────────────────────────┤
│  LLM(OpenAI 兼容)  MCP  Hooks       │
├─────────────────────────────────────┤
│  Permissions  Sandbox  Session      │
└─────────────────────────────────────┘

目标(阶段 4):
┌────────────────────────────────────────────┐
│ CLI  /  VSCode 插件  /  Electron  /  HTTP  │
├────────────────────────────────────────────┤
│         Agent(状态机 + 并发循环)            │
├────────────────────────────────────────────┤
│  Tools  Skills  SubAgents(协同)  LSP       │
├────────────────────────────────────────────┤
│  Model Router(国产多模型)  MCP  Hooks       │
├────────────────────────────────────────────┤
│  Permissions  Sandbox(跨平台)  SQLite      │
│  Audit  Sensitive Scan  Compliance         │
└────────────────────────────────────────────┘
```

### 4.3 目录结构演进

```
luban-agent/
├── src/
│   ├── core/              # 阶段 1:核心循环抽出
│   │   ├── agent.ts       # 状态机化
│   │   ├── loop.ts        # 并发工具执行
│   │   └── context.ts     # 上下文管理
│   ├── models/            # 阶段 2:国产模型适配
│   │   ├── router.ts      # 多模型路由
│   │   ├── qwen.ts        # 通义千问
│   │   ├── deepseek.ts    # DeepSeek
│   │   ├── zhipu.ts       # 智谱
│   │   ├── kimi.ts        # Kimi
│   │   └── local.ts       # Ollama/MLX
│   ├── tools/             # 阶段 1:拆分 builtin
│   │   ├── files/         # 文件类(read/write/edit/patch)
│   │   ├── shell/         # 命令类(exec/bg)
│   │   ├── web/           # 网络类(search/fetch)
│   │   ├── search/        # 搜索类(grep/glob + LSP)
│   │   └── ...
│   ├── security/          # 阶段 0+2:安全模块
│   │   ├── ssrf.ts
│   │   ├── command-parse.ts
│   │   ├── sensitive-scan.ts
│   │   └── sandbox/
│   ├── agents/            # 子 Agent 人格库
│   ├── i18n/              # 阶段 2:国际化
│   │   └── zh-CN.json
│   └── ...
├── skills/                # 技能(中文)
├── docs/                  # 中文文档
├── tests/
├── packages/              # 阶段 3:多包
│   ├── core/              # 共享核心
│   ├── cli/               # CLI
│   ├── vscode/            # VSCode 扩展
│   └── desktop/           # Electron
└── ...
```

---

## 五、初学者学习路径

### 5.1 必备知识点(按阶段)

**阶段 0 前置**(已有项目基础即可):
- [x] TypeScript 基础(类型、泛型、strict 模式)
- [x] Node.js 异步(async/await、Promise)
- [x] 文件系统(fs/promises)
- [ ] AbortController(阶段 0 重点学)
- [ ] HTTP 流式(SSE)

**阶段 1 前置**:
- [ ] JSON Schema
- [ ] 并发编程(Promise.all、并发控制)
- [ ] token 计数(tiktoken)
- [ ] shell-quote

**阶段 2 前置**:
- [ ] OpenAI 工具调用协议
- [ ] 国产模型 API 差异
- [ ] 提示词工程
- [ ] SQLite + FTS5

**阶段 3 前置**:
- [ ] LSP 协议
- [ ] VSCode 扩展 API
- [ ] 多 Agent 调度
- [ ] 多模态输入

**阶段 4 前置**:
- [ ] npm 发布
- [ ] CI/CD
- [ ] 语义化版本
- [ ] 文档站构建(VitePress)

### 5.2 推荐学习资源

| 主题 | 资源 |
|---|---|
| TypeScript | 官方 Handbook(中文)、TypeScript Deep Dive |
| Node.js 异步 | Node.js 官方文档 Streams、AbortController |
| Agent 原理 | LangChain 文档、ReAct 论文、OpenAI Function Calling |
| MCP 协议 | modelcontextprotocol.io |
| LSP 协议 | microsoft.github.io/language-server-protocol |
| VSCode 扩展 | code.visualstudio.com/api |
| 国产模型 | 通义/DeepSeek/智谱/Kimi 官方文档 |

### 5.3 实战顺序建议

1. **先读现有代码**:从 [agent.ts](file:///Users/moon/agent/src/agent.ts) 入手,理解 ReAct 循环
2. **跑通现有项目**:`npm install && npm run dev`,用 `--auto` 体验
3. **改一个小工具**:给 [builtin.ts](file:///Users/moon/agent/src/tools/builtin.ts) 加一个新工具(如 listProcesses)
4. **写一个技能**:在 `skills/` 下写个 Markdown 技能(如"生成单元测试")
5. **修一个 P0**:从阶段 0 任务清单选一个,实战入手
6. **逐步推进阶段 0 → 4**

---

## 六、风险与对策

| 风险 | 概率 | 影响 | 对策 |
|---|---|---|---|
| 初学者中途放弃 | 高 | 项目夭折 | 阶段 0 任务小而具体,每周可见进展;社区互助 |
| 国产模型 API 变更 | 中 | 适配层失效 | 抽象适配层,版本化兼容;自动化监控 |
| 安全漏洞利用 | 中 | 信誉受损 | 阶段 0 优先修复;引入安全扫描 CI |
| 性能瓶颈 | 中 | 体验差 | 阶段 1 增量优化;性能剖析常态化 |
| 三大工具快速迭代 | 高 | 对标失效 | 持续跟进;差异化而非全面追赶 |
| 国内合规变化 | 低 | 下架风险 | 关注《生成式 AI 服务管理办法》;本地优先 |
| 社区冷启动 | 高 | 无人用 | 初学者教程 + 示例库;技术博客推广 |

---

## 七、交付物清单

### 7.1 阶段交付物

| 阶段 | 交付物 | 验收标准 |
|---|---|---|
| 0 | v0.2.0 安全加固版 | P0 全部修复,测试通过 |
| 1 | v0.3.0 核心对标版 | 并行 + 性能 + 拆模块,评级 A- |
| 2 | v0.5.0 国产化版 | 国产模型 + 中文 + 文档,差异化形成 |
| 3 | v0.8.0 生态版 | LSP + IDE + 多 Agent,评级 A+ |
| 4 | v1.0.0 正式版 | npm 发布 + 文档站 + 社区 |

### 7.2 最终交付物(对应需求)

- ✅ 可运行的 AI 开发 Agent 工具(`luban` CLI)
- ✅ 完整源代码(GitHub/Gitee 双托管)
- ✅ 技术文档(架构设计、API 参考、贡献指南)
- ✅ 用户使用手册(快速上手、技能开发、FAQ)
- ✅ 视频教程(快速上手 + 进阶)
- ✅ 示例项目库(各技术栈模板)

---

## 八、立即行动建议

**从阶段 0 开始,推荐顺序**:

1. **S0-1 SSRF 修复**(0.5 天) — 最严重且最简单,建立信心
2. **S0-2 流式超时**(0.5 天) — 学习 AbortController,核心知识点
3. **S0-3 压缩修复**(0.5 天) — 数据完整性,理解 ReAct 历史
4. **S0-4 TOCTOU 修复**(0.5 天) — 文件操作原子性
5. **S0-5/S0-6 小修**(0.4 天) — 收尾
6. **S0-8 补测试**(1 天) — 养成测试习惯

**第一个里程碑**:1 周内完成阶段 0,产出 v0.2.0,综合评级 B+。

---

## 九、版本规划

| 版本 | 阶段 | 目标 | 周期 |
|---|---|---|---|
| v0.2.0 | 阶段 0 | 安全加固 | 1 周 |
| v0.3.0 | 阶段 1 | 核心对标 | 2 周 |
| v0.5.0 | 阶段 2 | 国产化 | 3-4 周 |
| v0.8.0 | 阶段 3 | 生态 | 4-5 周 |
| v1.0.0 | 阶段 4 | 正式发布 | 3-4 周 |
| **合计** | — | — | **13-16 周(3-4 个月)** |

---

## 十、社区与运营

- **代码托管**:GitHub(国际)+ Gitee(国内镜像)
- **文档站**:`luban-agent.dev`(中文优先)
- **社区**:微信群 + QQ 群 + GitHub Discussions
- **更新机制**:语义化版本 + 月度发布 + 安全修复即时
- **反馈渠道**:Issue 模板 + 用户调研问卷 + 用户访谈

---

**路线图版本**:v1.0
**最后更新**:2026-07-02
**维护者**:鲁班 Agent 团队

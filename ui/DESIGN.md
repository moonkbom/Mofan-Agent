# AGENT · Codex 骨架 + JARVIS 皮肤 设计文档（v2）

> 技术栈：React 18 + TypeScript + Tailwind CSS + Framer Motion + Zustand + marked/DOMPurify
> 运行形态：Electron 桌面端（真实数据）/ 浏览器（演示模式，自动降级）

## 一、设计原则

**骨架照 Codex，皮肤是 JARVIS。**
- 布局、信息层级、按钮形态、间距、交互流程 → 对齐 Codex 桌面版（对话为中心、极简）
- 配色、发光、字体气质 → 保留科幻控制台（深蓝黑 #0B0F1A + 青色辉光 + 状态变色）
- 界面文字以中文为主

## 二、布局

```
┌─────────┬──────────────────────────────┬──────────┐
│ 侧栏 260 │  细顶栏（项目/对话 · 状态 · 面板开关）│ 系统面板  │
│ 新对话   │                              │ 300(可收) │
│ 搜索     │   对话线程（max-w 780 居中）   │ AI CORE  │
│ 项目     │   · 用户气泡（右对齐青色）     │ TOKEN    │
│ 对话列表 │   · assistant Markdown       │ 监控曲线  │
│         │   · 工具卡（可展开输出）       │ 工具调用  │
│ 设置     │   · 计划卡 / 内联审批卡       │ 系统日志  │
│ 账户    │   底部停靠输入卡              │          │
└─────────┴──────────────────────────────┴──────────┘
空态：居中「我们应该在 <项目> 中做些什么？」+ 输入卡 + 4 张建议卡（粒子背景）
```

## 三、组件结构

```
src/components/chat/
├── Sidebar.tsx        # 新对话/搜索/项目/对话历史/设置/状态账户环
├── ChatTopBar.tsx     # 细顶栏：侧栏开关+标题+状态+系统面板开关
├── Thread.tsx         # 线程渲染：user/assistant/tool/plan/approval/notice
├── Composer.tsx       # 输入卡：@引用/权限模式/优化/模型选择/发送停止
├── Markdown.tsx       # marked + DOMPurify
├── HudDrawer.tsx      # 右侧系统面板（JARVIS 元素收纳处）
└── SettingsDialog.tsx # 连接设置（接口地址/API Key/上下文窗口）
```

数据层：`store`（turns 线程 + convs 会话 + projects + models）、
`lib/agentBridge.ts`（事件流→线程回合，会话/项目/模型操作）、
`hooks/useAgent`（桌面真实 / 浏览器演示自动切换）。

## 四、对话线程回合（Turn）

| kind | 渲染 | 数据来源 |
|---|---|---|
| user | 右对齐青色气泡 | 发送时本地加入 |
| assistant | Markdown 正文（流式光标） | text_delta / text |
| tool | 单行卡，点击展开输出 | tool_call / tool_result |
| plan | 紫色任务计划卡（原地更新） | updatePlan 工具 |
| approval | 内联授权卡：允许/拒绝/始终允许 | approval-request |
| notice | 居中灰字（错误为红） | notice / finish(error) |

## 五、皮肤 token（与 v1 相同的配色体系）

底色 #0B0F1A · 面板 #0D1322/85+blur · 主青 #00F0FF · 推理紫 #A855F7 ·
执行蓝 #4A7BFF · 成功绿 #00FF88 · 警戒红 #FF4473 · 模式琥珀 #F59E0B。
状态变色：顶栏状态点、侧栏账户环、HUD 抽屉核心环同步 idle绿/thinking紫/executing蓝/error红。

## 六、运行方式

```bash
cd desktop && npm run sync-hud && npm start   # 桌面版（新界面默认生效）
# 菜单 视图→切换界面（HUD ⇄ 经典）可回旧界面；AGENT_UI=classic 同效
cd ui && npm run dev                          # 浏览器演示模式开发
AGENT_UI_DEV_URL=http://localhost:5199 npm start  # Electron 连 dev server 热更新
```

## 七、已按 Codex 真机截图对齐（2026-07-03 第二轮）

- 侧栏：新对话/搜索/**已安排**/**插件** 四入口；对话嵌套在当前项目下（带相对时间 3 分/2 时）；
  底部账户行 + 弹出菜单（个人资料 · 设置 ⌘, · 上下文用量）
- 输入卡：横幅位（未连接提示，对应 Codex 额度横幅）、底部项目上下文 chip、
  对话中占位符「要求后续变更」、完全访问 = 橙色警示
- 对话流：代码块语言头 + 复制按钮、悬浮滚到底按钮
- **整页设置**（Codex 式返回应用 + 分组导航）：常规（权限三档 + 语言）、记忆（真实编辑）、
  MCP 服务器（列表 + 全部重连）、技能（列表）、连接（真实保存测试）、环境（只读）、关于
- **已安排**页：定时任务列表 + 立即运行（真实 runScheduledNow）

## 八、工作面板（2026-07-03 第三轮）

右侧工作面板（`WorkPanel.tsx`，对照 Codex 截图的右侧面板），顶栏 ⧉ 按钮或快捷键开关，
与系统面板互斥。手风琴三分区：
- **文件 ⌘P**：项目树（listTree 缩进文本解析为可点击树）→ 点文件进只读代码预览（readProjectFile）
- **浏览器 ⌘T**：Electron WebContentsView 停靠——渲染层把停靠区矩形经 browserBounds 发给主进程，
  地址栏/前进后退/刷新走 browserLoad/browserNav，标题经 onBrowserTitle 回流；浏览器预览模式显示占位
- **终端**：后台任务列表（bgList）→ 输出快照每 2s 轮询（bgOutput）+ 停止（bgStop）

## 九、搬入批次 3（2026-07-03 第四轮）

- **已安排**：新建/编辑/删除/启停开关（真实 schedule 结构：每天 time / 每隔 minutes / 一次 at）
- **MCP 服务器**：添加/编辑/删除表单（本地命令 或 远程 URL，保存后自动重连），连接状态与错误展示
- **@文件自动补全**：输入 @ 触发项目文件搜索（listFiles），↑↓ 选择、Tab/Enter 补全
- **消息队列**：AI 忙时发送自动排队（notice 提示第几条），任务完成按序派发，中断清空；
  `#` 开头的消息直接存入长期记忆（不发给模型）
- **撤销按钮**：顶栏琥珀色 ↩︎ 角标显示可撤销改动数（undoCount），点击撤销上次文件改动，结果进线程
- **会话重命名**：侧栏悬停铅笔 → 行内编辑，Enter 保存 / Esc 取消

## 十、搬入批次 4（2026-07-03 第五轮）

- **子 Agent**（设置 → 集成）：新建/编辑/删除专职小助手（名字/简介/工具权限只读或全部/系统提示），
  内置的可改不可删，自定义存 `~/.agent/agents/`
- **会话分叉**：侧栏悬停 ⑂ 图标，复制历史为「xx 副本」并切换过去
- **Git**（设置 → 编码）：当前分支 + 未提交改动列表（修改/新增/删除/未跟踪 状态着色），非 git 目录给原因
- **外观**（设置 → 个人）：背景粒子 / 网格背景 开关，localStorage 持久化、立即生效
- **键盘快捷键**（设置 → 个人）：快捷操作参考卡（⌘, / ⌘P / ⌘T / @ / # / Tab 等）

## 十一、收尾批次 5（2026-07-03 第六轮）

- **权限规则**（设置 → 编码）：允许/禁止白名单管理——审批卡「始终允许」写入的规则在这里可见可撤销，
  支持手动添加（如 `executeCommand:npm *`），改动即时保存
- **钩子**（设置 → 编码）：preToolUse / postToolUse 的 JSON 配置编辑（带格式校验与示例）
- **顶栏 ⋯ 菜单**：导出对话为 Markdown（原生保存框，结果进线程）、在访达 / 终端 / VS Code 打开项目

## 十二、功能覆盖状态

旧界面（desktop/index.html）的功能已全部搬入新 UI，唯一例外：
**电脑操控设置页**——其后端能力（屏幕控制授权等）尚未在主进程实现，等核心功能落地后再补 UI。
新增功能直接在 ui/ 里开发；旧界面进入纯维护状态（菜单可切回应急）。

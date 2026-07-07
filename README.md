<div align="center">

<img src="docs/assets/logo.png" width="120" alt="Mofan" />

# Mofan

**本地 + API 双模型的 AI 编程助手**

思考交给 API，写码交给本地 —— 在保证代码质量的同时把 token 成本压到最低。

[![Release](https://img.shields.io/github/v/release/moonkbom/Mofan-Agent?label=下载&color=339CFF)](https://github.com/moonkbom/Mofan-Agent/releases/latest)
![Platform](https://img.shields.io/badge/平台-macOS%20%7C%20Windows-lightgrey)
![Tests](https://img.shields.io/badge/测试-316%20passing-brightgreen)
![Electron](https://img.shields.io/badge/Electron-33-47848F)

[下载安装](#-下载安装) · [核心特性](#-核心特性) · [从源码构建](#-从源码构建) · [接入模型](#-接入模型)

</div>

---

## 📦 下载安装

前往 **[Releases 页面](https://github.com/moonkbom/Mofan-Agent/releases/latest)** 下载对应你系统的安装包：

| 系统 | 下载 |
|---|---|
| 🍎 **macOS（Apple 芯片 M1/M2/M3…）** | `Mofan-*-arm64.dmg` |
| 🍎 **macOS（Intel 芯片）** | `Mofan-*.dmg` |
| 🪟 **Windows（安装版）** | `Mofan.Setup.*.exe` |
| 🪟 **Windows（免安装便携版）** | `Mofan.*.exe` |

> **首次打开提示**：因未做付费代码签名，macOS 右键图标 →「打开」即可；Windows 若弹 SmartScreen 点「仍要运行」。这是自制软件的正常现象。

---

## ✨ 核心特性

### 🤝 双模型自动模式（省 token 的黄金分工）
一条完整的分工链，把「思考」和「产出」拆开各取所长：

```
① API 定方案  →  ② 本地写码  →  ③ API 审查  →  ④ 本地修  →  ⑤ 卡住 API 接手
  (方向/框架)      (海量代码)      (只读 diff)     (改)          (兜底)
```

- **API 先定方案**：强模型给出方向、框架、文件结构（输出短，几乎不费额度）；
- **本地写代码**：按方案实现，token 大头本地免费扛；
- **API 审查**：只读 diff 找问题，本地负责修；
- **卡死 / 空转自动接手**：本地陷入循环、或连续多轮只查看不产出时，自动切 API 接管，做完再切回本地。

### 🚀 全自动开发流水线
一句话说想法 + 回答几个访谈问题，之后**全程无人工**：写需求书 → 定方案搭骨架 → 拆开发计划 → 逐项实现（写→验证→提交）→ 整体验收。覆盖网站 / 后端 / 后台 / 桌面 / 脚本 / 移动端等多种项目类型。

### 🧰 完整工具链
文件读写与精确编辑、多处/跨文件原子改动、持久化终端（命令沙箱写保护）、后台进程、Git、联网搜索抓取、**GitHub**（搜索/仓库/建仓/上传）、**内嵌浏览器**、**桌面操控**（截屏/点击/键入，默认关、每次审批）、计划、记忆、子 Agent 委派。

### 🏪 智能体市场
接入 230+ 专家人格（前端/后端/审查/DevOps…），一键装成可派活的子 Agent，支持中文翻译。

### 🧠 上下文与记忆
真实 token 触发的自动压缩、结构化摘要、自动记忆提取；**全局记忆 / 项目独立记忆**可切换。

### 🖥️ 三种形态
- **桌面版**（Electron，本项目主体）
- **VS Code 扩展**（`vscode/`）：侧边栏对话 + **编辑器内联 diff 审批** + 跳转到文件
- **CLI 核心**（`src/`）：命令行 Agent

---

## 🛠 从源码构建

```bash
# 1. 安装依赖并编译核心（tsc → dist/）
npm install
npm run build

# 2. 桌面版：开发运行
cd desktop
npm install
npm start            # 直接运行
npm run pack         # 打本平台未压缩包（release/）
npm run dist:mac     # 打 macOS 安装包（dmg + zip）
npm run dist:win     # 打 Windows 安装包（需在 Windows 上）
```

> 双平台安装包由 GitHub Actions 自动构建：打一个 `v*` tag（如 `git tag v0.1.2 && git push origin v0.1.2`），CI 会在 macOS 与 Windows 原生机器上分别构建并发布到 Releases。

**VS Code 扩展**：`npm run build` 后用 VS Code 打开 `vscode/` 文件夹，按 `F5` 启动扩展开发宿主。

---

## 🔌 接入模型

Mofan 用 **OpenAI 兼容接口**连接任意推理服务。在 **设置 → 连接** 里：

- **本地模型**：填本地服务地址（如 oMLX / Ollama / LM Studio 的 `http://127.0.0.1:8888/v1`），数据不出机；
- **API 大模型**：填 DeepSeek / OpenAI / OpenRouter 等地址 + API Key；找不到供应商可点「+ 添加供应商」自定义；
- **双模型自动模式**：主力设为本地、审查/接手设为 API，开启后即享上面的黄金分工。

---

## 🗂 项目结构

```
src/            Agent 核心（ReAct 循环、工具、上下文压缩、子 Agent）
desktop/        Electron 桌面版（主进程 main.js / 界面 app.js + index.html）
vscode/         VS Code 扩展（内联 diff / 侧栏对话）
agents/ skills/ 内置子 Agent 与技能
tests/          316 项测试
.github/        双平台构建与发布工作流
```

---

<div align="center">

**Mofan** © 2026 [moonkbom](https://github.com/moonkbom)

</div>

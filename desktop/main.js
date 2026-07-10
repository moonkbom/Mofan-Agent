"use strict";
// Agent 桌面版主进程：复用 CLI 的 Agent 核心（../dist 的 ESM 模块，用动态 import 加载）。
// 对标 Codex 桌面版：分区侧栏、项目、三级权限、设置、技能（插件）、模型选择、流式对话、中断。

const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Notification, safeStorage } = require("electron");
try { app.setName("Mofan"); } catch (e) { /* 品牌名，菜单栏/关于用 */ }
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFile } = require("node:child_process");
const { pathToFileURL } = require("node:url");

// 打包后 dist 被放进 App 的 Resources 目录；源码运行时用上一级的 dist。
const DIST = app.isPackaged
  ? path.join(process.resourcesPath, "dist")
  : path.join(__dirname, "..", "dist");
const SKILLS_DIR = path.join(DIST, "..", "skills");
const AGENTS_DIR = path.join(DIST, "..", "agents"); // 内置子 Agent
const USER_AGENTS_DIR = path.join(os.homedir(), ".agent", "agents"); // 用户自定义子 Agent（全局）
const USER_SKILLS_DIR = path.join(os.homedir(), ".agent", "skills"); // 用户安装的技能（从 GitHub 热门发现下载，全局可用）
async function loadAgentDefs(cwd) {
  const c = await loadCore();
  try { return await c.agents.loadAgentDefsFrom([AGENTS_DIR, USER_AGENTS_DIR, path.join(cwd, "agents")]); } catch { return []; }
}
function imp(rel) {
  return import(pathToFileURL(path.join(DIST, rel)).href);
}

// ── 错误日志：静默容错不再无声，按天写入 ~/.agent/logs/ ──────
const LOG_DIR = path.join(os.homedir(), ".agent", "logs");
function logErr(tag, e) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const line = "[" + new Date().toISOString() + "] [" + tag + "] " + ((e && e.stack) || String(e)) + "\n";
    fs.appendFileSync(path.join(LOG_DIR, "desktop-" + new Date().toISOString().slice(0, 10) + ".log"), line);
  } catch {}
  try { console.error("[Agent]", tag, e); } catch {}
}

// ── 本地持久化（最近项目 / 设置）───────────────────────────
const STORE_DIR = path.join(os.homedir(), ".agent");
const STORE_FILE = path.join(STORE_DIR, "desktop.json");
function loadStore() {
  try { return JSON.parse(fs.readFileSync(STORE_FILE, "utf8")); } catch { return {}; }
}
function saveStore() {
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2));
    fs.chmodSync(STORE_FILE, 0o600); // 含密钥，仅本用户可读写
  } catch (e) { logErr("saveStore", e); }
}
const store = loadStore();
store.recentProjects = Array.isArray(store.recentProjects) ? store.recentProjects : [];
store.reasoningByModel = store.reasoningByModel && typeof store.reasoningByModel === "object" ? store.reasoningByModel : {}; // 推理级别按模型各记一份
store.projectModelMode = store.projectModelMode && typeof store.projectModelMode === "object" ? store.projectModelMode : {}; // 自动模式按项目各记一份（防止在别的对话里开关串到正在跑的项目）
store.settings = Object.assign({ permMode: "default", workMode: "coding", theme: "iceblue", model: "", customInstructions: "", persona: {}, confineWrites: true, contextBudget: 300000, maxLoops: 200, baseUrl: "", apiKey: "", contextWindow: 0, verifyLoop: true, computerUse: false, computerControl: false, sandboxCmd: true, perProjectMemory: false, autoPlan: true, apiPolishUi: false, reasoningEffort: "", tokenBudget: 0, delegateMode: "proactive", visionProfile: "" }, store.settings);
// 一次性迁移：把默认主题切到「冰蓝白」（老用户已存过 theme，故显式迁移一次；之后用户可自由改）。
if (!store.settings.themeMigratedIceblue) { store.settings.theme = "iceblue"; store.settings.themeMigratedIceblue = true; saveStore(); }
store.connProfiles = Array.isArray(store.connProfiles) ? store.connProfiles : []; // 保存的连接（本地/API 一键切换）
store.customPresets = Array.isArray(store.customPresets) ? store.customPresets : []; // 用户自定义供应商预设
if (store.settings.contextWindow === 1000000) store.settings.contextWindow = 0; // 旧默认迁移：0 = 自动从服务检测

// 把「个性化」预设 + 「配置」自定义指令合成一段系统提示（注入 userSystemPrompt）。
function composeUserPrompt() {
  const p = store.settings.persona || {};
  const bits = [];
  if (p.language === "zh") bits.push("始终用简体中文回复。");
  if (p.verbosity === "concise") bits.push("回答尽量简洁：直接给结论和关键代码，少铺垫。");
  else if (p.verbosity === "detailed") bits.push("回答详细一些：解释思路与取舍，代码补充注释。");
  if (p.tone === "friendly") bits.push("语气友好、有耐心，照顾新手。");
  else if (p.tone === "professional") bits.push("语气专业、精炼。");
  const custom = (store.settings.customInstructions || "").trim();
  if (custom) bits.push(custom);
  return bits.join("\n");
}
store.goals = store.goals && typeof store.goals === "object" ? store.goals : {}; // { [cwd]: goal }
store.runCmds = store.runCmds && typeof store.runCmds === "object" ? store.runCmds : {}; // { [cwd]: 运行命令 }（Run 按钮用）
store.scheduled = Array.isArray(store.scheduled) ? store.scheduled : []; // 定时任务
let permMode = store.settings.permMode || "default"; // default | autoedit | full
function recordProject(dir) {
  if (dir === GENERAL_DIR) return; // 通用目录不算「项目」，不进最近项目列表
  const prev = store.recentProjects.find((p) => p.path === dir);
  // 用户自定义过的显示名（customName）在重新打开时保留，不被目录名覆盖
  const name = (prev && prev.customName) || path.basename(dir) || dir;
  store.recentProjects = [Object.assign({}, prev || {}, { path: dir, name, at: Date.now() }), ...store.recentProjects.filter((p) => p.path !== dir)].slice(0, 12);
  saveStore();
}

// 项目行 ⋯ 菜单：重命名（仅显示名）/ 从列表移除（不动磁盘上的文件夹）
ipcMain.handle("rename-project", (_e, dir, newName) => {
  const it = store.recentProjects.find((p) => p.path === dir);
  const n = String(newName || "").trim();
  if (it && n) { it.name = n; it.customName = n; saveStore(); }
  return store.recentProjects;
});
ipcMain.handle("remove-project", (_e, dir) => {
  store.recentProjects = store.recentProjects.filter((p) => p.path !== dir);
  saveStore();
  return store.recentProjects;
});

// API Key 用系统钥匙串加密存储（Electron safeStorage）；不可用时退回明文并靠 600 权限兜底。
function setApiKey(v) {
  const val = String(v || "").trim();
  try {
    if (val && safeStorage.isEncryptionAvailable()) {
      store.settings.apiKeyEnc = safeStorage.encryptString(val).toString("base64");
      store.settings.apiKey = "";
      return;
    }
  } catch (e) { logErr("setApiKey", e); }
  store.settings.apiKey = val;
  delete store.settings.apiKeyEnc;
}
function storedApiKey() {
  const enc = store.settings.apiKeyEnc;
  if (enc) {
    try { if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(enc, "base64")); }
    catch (e) { logErr("apiKeyDecrypt", e); }
  }
  return (store.settings.apiKey || "").trim();
}
function migrateApiKey() { // 旧版明文 → 加密（app ready 后调用）
  try {
    if ((store.settings.apiKey || "").trim() && safeStorage.isEncryptionAvailable()) {
      setApiKey(store.settings.apiKey);
      saveStore();
    }
  } catch (e) { logErr("migrateApiKey", e); }
}

// 把界面里设置的服务地址 / API Key / 模型覆盖到配置上。
// 生效配置：默认用全局设置；传了 cwd 且该项目存过自己的连接（projectConn）→ 用项目自己的（每个项目/对话独立控制模型，互不串）。
function effectiveConfig(base, cwd) {
  const pc = cwd && store.projectConn ? store.projectConn[cwd] : null;
  const model = (pc && pc.model) || store.settings.model || base.model;
  const baseUrl = (((pc && pc.baseUrl) || store.settings.baseUrl) || "").trim() || base.baseUrl;
  const apiKey = pc ? (pc.apiKeyEnc ? decKey(pc.apiKeyEnc) : "") : (storedApiKey() || base.apiKey);
  return Object.assign({}, base, { model, baseUrl, apiKey, reasoningEffort: (store.reasoningByModel && store.reasoningByModel[model]) || "" });
}
// 自动模式按项目取：该项目设过就用它自己的；没设过回退旧的全局值（迁移期兼容）。
// 在项目 B 开/关自动模式只写 B 自己的格子，正在跑自动开发的项目 A 完全不受影响。
function modelModeFor(cwd) {
  const m = store.projectModelMode ? store.projectModelMode[cwd] : undefined;
  return m === "auto" || m === "single" ? m : (store.settings.modelMode || "single");
}
// 把当前活跃连接快照到「本项目专属连接」——用户在某项目里换了模型，就记成这个项目的。
function snapshotProjectConn(cwd) {
  if (!cwd) return;
  store.projectConn = store.projectConn || {};
  store.projectConn[cwd] = { baseUrl: store.settings.baseUrl || "", model: store.settings.model || "", apiKeyEnc: store.settings.apiKeyEnc || "" };
  saveStore();
}
// 切到某项目时，把它专属的连接恢复成全局活跃（这样界面模型选择器显示的是这个项目的模型）。
function applyProjectConn(cwd) {
  const pc = cwd && store.projectConn ? store.projectConn[cwd] : null;
  if (!pc) return;
  store.settings.baseUrl = pc.baseUrl || "";
  store.settings.model = pc.model || "";
  if (pc.apiKeyEnc) store.settings.apiKeyEnc = pc.apiKeyEnc; else delete store.settings.apiKeyEnc;
  store.settings.contextWindow = 0; // 换连接重新检测窗口
}

// 自动检测模型上下文窗口：读服务 /models 的 max_model_len（OpenAI 兼容服务常见字段），按 服务|模型 缓存。
const ctxWinCache = new Map();
async function detectContextWindow(config) {
  const key = (config.baseUrl || "") + "|" + (config.model || "");
  if (ctxWinCache.has(key)) return ctxWinCache.get(key);
  let win = 0;
  try {
    const base = (config.baseUrl || "").replace(/\/$/, "");
    const headers = {}; if (config.apiKey) headers.authorization = "Bearer " + config.apiKey;
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 3000);
    const r = await fetch(base + "/models", { headers, signal: ctrl.signal }); clearTimeout(to);
    if (r.ok) {
      const j = await r.json();
      const list = (j && (j.data || j.models)) || [];
      const m = list.find((x) => x && x.id === config.model);
      const len = m && (m.max_model_len || m.context_length || m.context_window || m.max_context_length);
      if (typeof len === "number" && len > 0) win = len;
    }
  } catch (e2) { logErr("main", e2); }
  ctxWinCache.set(key, win);
  return win;
}
async function effectiveContextWindow(config) {
  const manual = store.settings.contextWindow;
  if (typeof manual === "number" && manual > 0) return manual; // 手动设置优先
  return detectContextWindow(config);
}

let core = null;
async function loadCore() {
  if (core) return core;
  const [config, llm, agent, registry, runtime, project, memory, session, skills, optimizer, mentions, mcp, agents, hooks] = await Promise.all([
    imp("config.js"), imp("llm.js"), imp("agent.js"), imp("tools/registry.js"),
    imp("runtime.js"), imp("project-config.js"), imp("memory.js"), imp("session.js"), imp("skills.js"), imp("optimizer.js"), imp("mentions.js"), imp("mcp.js"), imp("agents.js"), imp("hooks.js"),
  ]);
  const permissions = await imp("permissions.js");
  const background = await imp("background.js");
  const shell = await imp("shell.js");
  const autoMemory = await imp("autoMemory.js");
  const sandbox = await imp("sandbox.js");
  core = { config, llm, agent, registry, runtime, project, memory, session, skills, optimizer, mentions, mcp, agents, hooks, permissions, background, shell, autoMemory, sandbox };
  return core;
}

// 命令沙箱（macOS seatbelt）：开启时命令只能写项目目录与临时/缓存目录，从内核层挡住误写系统。
function sandboxProfileFor(c, cwd) {
  if (store.settings.sandboxCmd === false) return undefined;
  try { if (c.sandbox && c.sandbox.isSandboxAvailable()) return c.sandbox.buildWorkspaceProfile(cwd); } catch (e) { logErr("sandbox", e); }
  return undefined;
}

let win = null;
// 「普通对话」通用工作目录：无项目时的默认落脚点（普通对话里让它写文件/建东西都落这，写入受限在此，安全好找）。
const GENERAL_DIR = path.join(app.getPath("home"), "Mofan");
try { fs.mkdirSync(GENERAL_DIR, { recursive: true }); } catch (e) { logErr("generalDir", e); }
// 启动默认进「普通对话」——不再自动进上次的项目（对齐 Codex：无项目=普通聊天，要做项目再进项目）。
let currentCwd = GENERAL_DIR;
let sess = null; // { agent, planner, config, ..., checkpoints }
let currentSessionId = null;
// 多任务并行：每个对话至多一个运行。runs: convId → { sess, abort }。
// 运行中的会话被切走时不销毁（退休到 detachedSessions），它的任务跑完再清理。
const runs = new Map();
let detachedSessions = [];
const sessInUse = (s) => [...runs.values()].some((r) => r.sess === s);

// 改动前确认：主进程发请求给界面，界面点按钮后回传结果。
const pendingApprovals = new Map();
let approvalSeq = 0;
function askApproval(req) {
  return new Promise((resolve) => {
    const id = ++approvalSeq;
    pendingApprovals.set(id, resolve);
    win?.webContents.send("approval-request", { id, req });
  });
}
ipcMain.on("approval-response", (_e, msg) => {
  // 「始终允许」：热更新运行中会话的权限（下次同类调用直接放行，不再弹卡），并持久化到全局规则文件。
  if (msg && typeof msg.always === "string" && msg.always) {
    try { if (sess && sess.perms) sess.perms.addAllow(msg.always); } catch (e2) { logErr("main", e2); }
    try {
      const cfg = readJson(PERMS_FILE) || {};
      const allow = Array.isArray(cfg.allow) ? cfg.allow : [];
      if (!allow.includes(msg.always)) allow.push(msg.always);
      cfg.allow = allow;
      cfg.deny = Array.isArray(cfg.deny) ? cfg.deny : [];
      fs.mkdirSync(path.dirname(PERMS_FILE), { recursive: true });
      fs.writeFileSync(PERMS_FILE, JSON.stringify(cfg, null, 2), "utf8");
    } catch (e2) { logErr("main", e2); }
  }
  const resolve = pendingApprovals.get(msg?.id);
  if (resolve) { pendingApprovals.delete(msg.id); resolve(Boolean(msg.approved)); }
});

// 三级权限：默认=所有改动都问；自动审核=编辑类自动放行、命令/提交仍问；完全访问=全放行。
const EDIT_TOOLS = new Set(["writeFile", "editFile", "multiEdit", "applyPatch", "editNotebook"]);
// 自动放行时也把改动的 diff 送去界面显示（像 Codex 一样，即便不询问也能看到改了什么）。
function sendDiffPreview(req) { win?.webContents.send("event", { type: "diff_preview", tool: req.tool, title: req.title, detail: req.detail, convId: req.convId }); }
function decideApproval(req) {
  if (permMode === "full") { sendDiffPreview(req); return Promise.resolve(true); }
  if (permMode === "autoedit" && EDIT_TOOLS.has(req.tool)) { sendDiffPreview(req); return Promise.resolve(true); }
  return askApproval(req);
}

// ── MCP 外部工具接入 ───────────────────────────────────────
const MCP_FILE = path.join(os.homedir(), ".agent", "mcp.json");
function readMcpFile() { try { return JSON.parse(fs.readFileSync(MCP_FILE, "utf8")); } catch { return { mcpServers: {} }; } }
function writeMcpFile(cfg) { try { fs.mkdirSync(path.dirname(MCP_FILE), { recursive: true }); fs.writeFileSync(MCP_FILE, JSON.stringify(cfg, null, 2)); } catch (e2) { logErr("main", e2); } }
let mcpClients = [];
let mcpStatus = []; // [{name, connected, tools, type, error}]
let mcpGen = 0;
async function connectMcpFor(cwd, registry) {
  const gen = ++mcpGen;
  for (const cl of mcpClients) { try { cl.stop(); } catch (e2) { logErr("main", e2); } }
  mcpClients = []; mcpStatus = [];
  const c = await loadCore();
  let servers = {};
  try { servers = await c.mcp.loadMcpConfig(cwd); } catch (e2) { logErr("main", e2); }
  for (const [name, sc] of Object.entries(servers)) {
    if (gen !== mcpGen) return;
    const type = sc.url ? "sse" : "stdio";
    const client = new c.mcp.McpClient(name, sc);
    try {
      await client.start();
      const tools = await client.listTools();
      for (const t of c.mcp.mcpToolsToTools(client, tools)) { try { registry.register(t); } catch (e2) { logErr("main", e2); } }
      // 资源能力 → 注册 listResources/readResource 两个工具；提示词 → 存进状态供斜杠面板
      let extraTools = 0;
      if (client.hasResources) {
        for (const t of c.mcp.mcpResourceTools(client)) { try { registry.register(t); extraTools++; } catch (e2) { logErr("main", e2); } }
      }
      let prompts = [];
      if (client.hasPrompts) { try { prompts = await client.listPrompts(); } catch (e2) { logErr("mcpPrompts", e2); } }
      if (gen !== mcpGen) { try { client.stop(); } catch (e2) { logErr("main", e2); } return; }
      mcpClients.push(client);
      mcpStatus.push({ name, connected: true, tools: tools.length + extraTools, type, prompts });
    } catch (err) {
      try { client.stop(); } catch (e2) { logErr("main", e2); }
      mcpStatus.push({ name, connected: false, tools: 0, type, error: String((err && err.message) || err) });
    }
  }
  // 工具搜索（对标 Codex）：MCP 工具超过阈值 → 设为延迟（不进每轮声明，省上下文），注册 searchTools 供模型按需启用。
  try {
    const mcpNames = [...registry.names].filter((n) => n.startsWith("mcp__"));
    if (mcpNames.length > 10) {
      registry.setDeferred(mcpNames);
      if (!registry.has("searchTools")) registry.register(c.registry.makeToolSearchTool(registry));
    }
  } catch (e2) { logErr("mcpDefer", e2); }
  win?.webContents.send("mcp-updated");
}
// MCP 提示词：列出（斜杠面板用）与取正文（插入输入框）。
ipcMain.handle("list-mcp-prompts", async () => {
  const out = [];
  for (const st of mcpStatus) {
    if (!st.connected || !Array.isArray(st.prompts)) continue;
    for (const pr of st.prompts) out.push({ server: st.name, name: pr.name, description: pr.description || "", args: (pr.arguments || []).map((a) => a.name) });
  }
  return out;
});
ipcMain.handle("get-mcp-prompt", async (_e, server, name) => {
  const client = mcpClients.find((c2) => c2.serverName === server);
  if (!client) return { ok: false, error: "该 MCP 服务器未连接" };
  try { return { ok: true, text: await client.getPrompt(String(name || ""), {}) }; }
  catch (e2) { logErr("mcpPrompt", e2); return { ok: false, error: String((e2 && e2.message) || e2) }; }
});
ipcMain.handle("list-mcp", async () => {
  const c = await loadCore();
  let servers = {};
  try { servers = await c.mcp.loadMcpConfig(currentCwd); } catch (e2) { logErr("main", e2); }
  return Object.entries(servers).map(([name, sc]) => {
    const st = mcpStatus.find((s) => s.name === name);
    return { name, type: sc.url ? "sse" : "stdio", command: sc.command || "", args: sc.args || [], url: sc.url || "", connected: st ? st.connected : false, tools: st ? st.tools : 0, error: st ? st.error : "" };
  });
});
ipcMain.handle("save-mcp", async (_e, srv) => {
  if (!srv || !srv.name) return false;
  const cfg = readMcpFile(); cfg.mcpServers = cfg.mcpServers || {};
  cfg.mcpServers[srv.name] = srv.url ? { url: srv.url } : { command: srv.command || "", args: Array.isArray(srv.args) ? srv.args : String(srv.args || "").split(/\s+/).filter(Boolean) };
  writeMcpFile(cfg);
  sess = await buildSession(currentCwd);
  return true;
});
ipcMain.handle("delete-mcp", async (_e, name) => {
  const cfg = readMcpFile(); if (cfg.mcpServers) delete cfg.mcpServers[name]; writeMcpFile(cfg);
  sess = await buildSession(currentCwd);
  return true;
});
ipcMain.handle("reconnect-mcp", async () => { if (sess && sess.registry) await connectMcpFor(currentCwd, sess.registry); return true; });

// ── 钩子（工具执行前后自动跑命令）─────────────────────────
const HOOKS_FILE = path.join(os.homedir(), ".agent", "hooks.json");
ipcMain.handle("get-hooks", async () => {
  const cfg = readJson(HOOKS_FILE) || {};
  return { preToolUse: Array.isArray(cfg.preToolUse) ? cfg.preToolUse : [], postToolUse: Array.isArray(cfg.postToolUse) ? cfg.postToolUse : [] };
});
ipcMain.handle("save-hooks", async (_e, cfg) => {
  const clean = {
    preToolUse: (cfg && Array.isArray(cfg.preToolUse) ? cfg.preToolUse : []).filter((r) => r && r.command),
    postToolUse: (cfg && Array.isArray(cfg.postToolUse) ? cfg.postToolUse : []).filter((r) => r && r.command),
  };
  try { fs.mkdirSync(path.dirname(HOOKS_FILE), { recursive: true }); fs.writeFileSync(HOOKS_FILE, JSON.stringify(clean, null, 2), "utf8"); } catch { return false; }
  sess = await buildSession(currentCwd); // 重新加载钩子
  return true;
});

// ── 权限规则（allow/deny 白黑名单）─────────────────────────
const PERMS_FILE = path.join(os.homedir(), ".agent", "permissions.json");
ipcMain.handle("get-permissions", async () => {
  const cfg = readJson(PERMS_FILE) || {};
  return { allow: Array.isArray(cfg.allow) ? cfg.allow : [], deny: Array.isArray(cfg.deny) ? cfg.deny : [] };
});
ipcMain.handle("save-permissions", async (_e, cfg) => {
  const clean = {
    allow: (cfg && Array.isArray(cfg.allow) ? cfg.allow : []).filter(Boolean),
    deny: (cfg && Array.isArray(cfg.deny) ? cfg.deny : []).filter(Boolean),
  };
  try { fs.mkdirSync(path.dirname(PERMS_FILE), { recursive: true }); fs.writeFileSync(PERMS_FILE, JSON.stringify(clean, null, 2), "utf8"); } catch { return false; }
  sess = await buildSession(currentCwd); // 重新加载规则
  return true;
});

// ── 子 Agent 管理 ─────────────────────────────────────────
ipcMain.handle("list-agents", async () => {
  const defs = await loadAgentDefs(currentCwd);
  return defs.map((d) => ({ name: d.name, description: d.description, tools: d.tools, prompt: d.prompt, custom: fs.existsSync(path.join(USER_AGENTS_DIR, d.name + ".md")) }));
});
ipcMain.handle("save-agent", async (_e, def) => {
  if (!def || !def.name) return false;
  const name = String(def.name).trim().replace(/[^\w一-龥-]/g, "");
  if (!name) return false;
  const md = "---\nname: " + name + "\ndescription: " + String(def.description || "").replace(/\s+/g, " ") + "\ntools: " + (def.tools || "read") + "\n---\n\n" + String(def.prompt || "");
  try { fs.mkdirSync(USER_AGENTS_DIR, { recursive: true }); fs.writeFileSync(path.join(USER_AGENTS_DIR, name + ".md"), md, "utf8"); } catch { return false; }
  sess = await buildSession(currentCwd);
  return true;
});
ipcMain.handle("delete-agent", async (_e, name) => {
  try { fs.unlinkSync(path.join(USER_AGENTS_DIR, String(name).replace(/[^\w一-龥-]/g, "") + ".md")); } catch (e2) { logErr("main", e2); }
  sess = await buildSession(currentCwd);
  return true;
});

// ── 内置浏览器（嵌在应用窗口内，像 Claude Code 一样在软件里打开）──
const { WebContentsView } = require("electron");
let browserView = null;
let browserBounds = { x: 280, y: 96, width: 920, height: 640 };
function getBrowserView() {
  if (browserView && browserView.webContents && !browserView.webContents.isDestroyed()) return browserView;
  // 无人值守弹窗策略：模型点不了系统级弹窗，所以内嵌浏览器可能弹的每一类窗都由 harness 代为处置。
  // disableDialogs：网页的 alert/confirm/prompt 静默处理；独立 partition：策略不影响主窗口。
  browserView = new WebContentsView({ webPreferences: { sandbox: true, partition: "embedded-browser", disableDialogs: true } });
  win.contentView.addChildView(browserView);
  browserView.setBounds(browserBounds);
  browserView.setVisible(false);
  const wc = browserView.webContents;
  const ses = wc.session;
  if (!ses.agentHardened_) {
    ses.agentHardened_ = true;
    // 下载：不弹「保存为」，静默存到当前项目的 downloads/（模型用 ls 就能核实文件）。
    ses.on("will-download", (_ev, item) => {
      try {
        const dir = path.join(currentCwd || app.getPath("downloads"), "downloads");
        fs.mkdirSync(dir, { recursive: true });
        const name = item.getFilename() || ("下载-" + Date.now());
        const ext = path.extname(name), stem = path.basename(name, ext);
        let dest = path.join(dir, name), n = 2;
        while (fs.existsSync(dest)) dest = path.join(dir, stem + "-" + n++ + ext);
        item.setSavePath(dest);
      } catch (e) { logErr("browser", e); try { item.cancel(); } catch (e2) { logErr("browser", e2); } }
    });
    // 网页权限请求（通知/摄像头/麦克风/定位等）一律拒绝，不弹授权窗。
    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  }
  wc.on("login", (ev) => ev.preventDefault()); // HTTP 认证框：自动取消
  wc.on("will-prevent-unload", (ev) => ev.preventDefault()); // 「确定要离开此页吗」：自动离开
  const notify = () => win?.webContents.send("browser-title", { title: wc.getTitle(), url: wc.getURL(), canBack: wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack(), canFwd: wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward() });
  wc.on("page-title-updated", notify);
  wc.on("did-navigate", notify);
  wc.on("did-navigate-in-page", notify);
  wc.setWindowOpenHandler(({ url }) => { wc.loadURL(url); return { action: "deny" }; });
  return browserView;
}
function showBrowserPanel(url) { getBrowserView(); win?.webContents.send("browser-open", { url }); }
ipcMain.on("browser-bounds", (_e, b) => { if (b && b.width > 0 && b.height > 0) { browserBounds = b; if (browserView) browserView.setBounds(b); } });
ipcMain.on("browser-visible", (_e, v) => { if (browserView) browserView.setVisible(!!v); });
ipcMain.on("browser-nav", (_e, action) => {
  if (!browserView) return; const wc = browserView.webContents;
  if (action === "back") wc.navigationHistory ? wc.navigationHistory.goBack() : wc.goBack();
  else if (action === "forward") wc.navigationHistory ? wc.navigationHistory.goForward() : wc.goForward();
  else if (action === "reload") wc.reload();
});
ipcMain.handle("browser-load", async (_e, url) => {
  try {
    const wc = getBrowserView().webContents;
    let u = String(url || "").trim(); if (u && !/^https?:|^file:/i.test(u)) u = "http://" + u;
    await wc.loadURL(u); showBrowserPanel(u);
    return { ok: true, title: wc.getTitle(), url: wc.getURL() };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
const truncate = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n) + "\n…（已截断）" : s; };
async function browserJS(js) { return getBrowserView().webContents.executeJavaScript(js, true); }
function browserToolDefs() {
  const P = { type: "OBJECT" }; // 占位 parameters（真实 schema 走 parametersJsonSchema）
  return [
    {
      name: "browserNavigate", parameters: P,
      description: "用内置浏览器打开一个网址（会弹出可见浏览器窗口）。返回页面标题和可见文本摘要。可用于查资料、或测试你自己开发的网页（如 http://localhost:3000）。",
      parametersJsonSchema: { type: "object", properties: { url: { type: "string", description: "要打开的完整网址" } }, required: ["url"] },
      async execute(args) {
        try {
          const wc = getBrowserView().webContents;
          let url = String(args.url || "").trim();
          if (url && !/^https?:\/\//i.test(url) && !/^file:/i.test(url)) url = "http://" + url;
          await wc.loadURL(url);
          showBrowserPanel(url);
          const title = wc.getTitle();
          const text = await browserJS("document.body ? document.body.innerText : ''");
          return { ok: true, output: "标题：" + title + "\n网址：" + wc.getURL() + "\n\n" + truncate(text, 4000) };
        } catch (e) { return { ok: false, output: "打开失败：" + String((e && e.message) || e) }; }
      },
    },
    {
      name: "browserReadText", parameters: P,
      description: "读取内置浏览器当前页面的可见文本（用于在导航或点击后查看页面内容）。",
      parametersJsonSchema: { type: "object", properties: {} },
      async execute() {
        try { return { ok: true, output: truncate(await browserJS("document.body ? document.body.innerText : ''"), 6000) }; }
        catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
    {
      name: "browserClick", parameters: P,
      description: "点击内置浏览器当前页面上的元素：优先按 CSS 选择器，找不到再按可见文字匹配链接/按钮。",
      parametersJsonSchema: { type: "object", properties: { selector: { type: "string", description: "CSS 选择器，或元素上的可见文字" } }, required: ["selector"] },
      async execute(args) {
        try {
          const sel = JSON.stringify(String(args.selector || ""));
          const js = "(function(){var s=" + sel + ";var el=null;try{el=document.querySelector(s);}catch(e){}" +
            "if(!el){el=[].slice.call(document.querySelectorAll('a,button,[role=button],input[type=submit],summary')).find(function(e){return ((e.innerText||e.value||'')).trim().indexOf(s)>=0;});}" +
            "if(el){el.click();return '已点击：'+((el.innerText||el.value||el.tagName)).slice(0,60);}return 'NOT_FOUND';})()";
          const r = await browserJS(js);
          return r === "NOT_FOUND" ? { ok: false, output: "没找到匹配的元素：" + args.selector } : { ok: true, output: String(r) };
        } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
    {
      name: "browserFill", parameters: P,
      description: "在内置浏览器当前页面的输入框里填入文字（按 CSS 选择器定位）。",
      parametersJsonSchema: { type: "object", properties: { selector: { type: "string" }, value: { type: "string" } }, required: ["selector", "value"] },
      async execute(args) {
        try {
          const js = "(function(){var el=document.querySelector(" + JSON.stringify(String(args.selector || "")) + ");if(!el)return 'NOT_FOUND';el.focus();el.value=" + JSON.stringify(String(args.value || "")) + ";el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return 'OK';})()";
          const r = await browserJS(js);
          return r === "NOT_FOUND" ? { ok: false, output: "没找到输入框：" + args.selector } : { ok: true, output: "已填入" };
        } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
    {
      name: "browserScreenshot", parameters: P,
      description: "把内置浏览器当前页面截图保存为 PNG，返回文件路径（供用户查看，也可用于验证网页外观）。",
      parametersJsonSchema: { type: "object", properties: {} },
      async execute() {
        try {
          const img = await getBrowserView().webContents.capturePage();
          const p = path.join(os.tmpdir(), "agent-shot-" + Date.now() + ".png");
          fs.writeFileSync(p, img.toPNG());
          return { ok: true, output: "截图已保存：" + p };
        } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
  ];
}

// 电脑操控工具（受设置→电脑操控开关控制；全部为 macOS 原生、只读/低风险动作）。
// 注意：截图对无视觉的本地模型价值有限，接入带视觉的 API 模型后可组合使用。
function computerToolDefs() {
  const { execFile } = require("child_process");
  const run = (cmd, args, timeout = 15000) => new Promise((resolve) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => resolve({ err, stdout: String(stdout || ""), stderr: String(stderr || "") }));
  });
  const P = { type: "OBJECT" };
  return [
    {
      name: "desktopScreenshot", parameters: P,
      description: "对整个屏幕截图保存为 PNG，返回文件路径（用于查看当前桌面/其他应用状态，或验证 GUI 操作结果）。",
      parametersJsonSchema: { type: "object", properties: {} },
      async execute() {
        try {
          const p = path.join(os.tmpdir(), "agent-desktop-" + Date.now() + ".png");
          const r = await run("screencapture", ["-x", p]);
          if (r.err || !fs.existsSync(p)) return { ok: false, output: "截图失败（可能缺少屏幕录制权限）：" + (r.stderr || (r.err && r.err.message) || "") };
          return { ok: true, output: "桌面截图已保存：" + p };
        } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
    {
      name: "openApp", parameters: P,
      description: "打开一个 macOS 应用程序（等价于 open -a）。例如 Safari、备忘录、Visual Studio Code。",
      parametersJsonSchema: { type: "object", properties: { app: { type: "string", description: "应用显示名" } }, required: ["app"] },
      async execute(args) {
        const app = String(args.app || "").trim();
        if (!app) return { ok: false, output: "未提供应用名" };
        const r = await run("open", ["-a", app]);
        return r.err ? { ok: false, output: "打开失败：" + (r.stderr || r.err.message) } : { ok: true, output: "已打开：" + app };
      },
    },
    {
      name: "listApps", parameters: P,
      description: "列出当前正在运行的可见应用程序名称（用于了解桌面上开着哪些窗口）。",
      parametersJsonSchema: { type: "object", properties: {} },
      async execute() {
        const r = await run("osascript", ["-e", 'tell application "System Events" to get name of (every process whose background only is false)']);
        return r.err ? { ok: false, output: "读取失败：" + (r.stderr || r.err.message) } : { ok: true, output: r.stdout.trim() };
      },
    },
  ];
}

// 模拟鼠标助手：把 CGEvent 小程序编译进 userData 缓存（首次用编译一次）；缺 clang 则返回清晰错误。
let cgctlPath = null;
function ensureCgctl() {
  if (cgctlPath && fs.existsSync(cgctlPath)) return cgctlPath;
  const { execFileSync } = require("child_process");
  const out = path.join(app.getPath("userData"), "agent-cgctl");
  if (fs.existsSync(out)) { cgctlPath = out; return out; }
  const src = path.join(app.getPath("userData"), "agent-cgctl.c");
  const C = [
    "#include <CoreGraphics/CoreGraphics.h>",
    "#include <stdlib.h>", "#include <string.h>", "#include <unistd.h>",
    "int main(int c,char**v){ if(c<2) return 1;",
    " if(!strcmp(v[1],\"move\")&&c>=4){ CGPoint p=CGPointMake(atof(v[2]),atof(v[3]));",
    "  CGEventPost(kCGHIDEventTap,CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,p,kCGMouseButtonLeft)); return 0; }",
    " if(!strcmp(v[1],\"click\")&&c>=4){ CGPoint p=CGPointMake(atof(v[2]),atof(v[3]));",
    "  int right=(c>4&&!strcmp(v[4],\"right\")), dbl=(c>4&&!strcmp(v[4],\"double\"));",
    "  CGEventType dn=right?kCGEventRightMouseDown:kCGEventLeftMouseDown, up=right?kCGEventRightMouseUp:kCGEventLeftMouseUp;",
    "  CGMouseButton b=right?kCGMouseButtonRight:kCGMouseButtonLeft;",
    "  CGEventPost(kCGHIDEventTap,CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,p,b)); usleep(60000);",
    "  for(int i=0;i<(dbl?2:1);i++){ CGEventRef d=CGEventCreateMouseEvent(NULL,dn,p,b); if(dbl)CGEventSetIntegerValueField(d,kCGMouseEventClickState,i+1); CGEventPost(kCGHIDEventTap,d); CFRelease(d); usleep(40000);",
    "   CGEventRef u=CGEventCreateMouseEvent(NULL,up,p,b); if(dbl)CGEventSetIntegerValueField(u,kCGMouseEventClickState,i+1); CGEventPost(kCGHIDEventTap,u); CFRelease(u); usleep(40000);} return 0; }",
    " return 1; }",
  ].join("\n");
  try {
    fs.writeFileSync(src, C);
    execFileSync("clang", [src, "-o", out, "-framework", "CoreGraphics", "-framework", "CoreFoundation"], { timeout: 30000 });
    cgctlPath = out; return out;
  } catch (e) { logErr("cgctl", e); return null; }
}
function computerControlToolDefs() {
  const { execFile } = require("child_process");
  const run = (cmd, args, timeout = 15000) => new Promise((resolve) => execFile(cmd, args, { timeout }, (err, so, se) => resolve({ err, stdout: String(so || ""), stderr: String(se || "") })));
  const P = { type: "OBJECT" };
  const KEYCODE = { enter: 36, return: 36, tab: 48, space: 49, delete: 51, backspace: 51, escape: 53, esc: 53, left: 123, right: 124, down: 125, up: 126, "return\\n": 36 };
  return [
    {
      name: "computerClick", parameters: P,
      description: "模拟鼠标点击屏幕坐标（先用 desktopScreenshot 看清位置再点）。坐标为屏幕逻辑坐标（截图左上为原点）。高风险，每次执行前需你确认。",
      parametersJsonSchema: { type: "object", properties: { x: { type: "number" }, y: { type: "number" }, button: { type: "string", description: "left（默认）/ right" }, double: { type: "boolean", description: "是否双击" } }, required: ["x", "y"] },
      async execute(args) {
        const bin = ensureCgctl();
        if (!bin) return { ok: false, output: "无法模拟点击：本机缺少 clang（请安装 Xcode 命令行工具：xcode-select --install）。" };
        const extra = args.button === "right" ? "right" : args.double ? "double" : "";
        const r = await run(bin, ["click", String(args.x), String(args.y), ...(extra ? [extra] : [])]);
        return r.err ? { ok: false, output: "点击失败（可能缺少辅助功能权限：系统设置→隐私与安全性→辅助功能，勾选 Agent）：" + (r.stderr || r.err.message) } : { ok: true, output: "已在 (" + args.x + ", " + args.y + ") " + (extra || "点击") };
      },
    },
    {
      name: "computerType", parameters: P,
      description: "模拟键盘输入一段文字到当前聚焦的输入框（经剪贴板粘贴，兼容中文输入法）。高风险，执行前需你确认。",
      parametersJsonSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
      async execute(args) {
        const text = String(args.text || "");
        if (!text) return { ok: false, output: "未提供文字" };
        // 存旧剪贴板→写入新文字→⌘V→尽力还原剪贴板。
        let old = ""; try { old = require("electron").clipboard.readText(); } catch (e) { logErr("cgctl", e); }
        try { require("electron").clipboard.writeText(text); } catch (e) { return { ok: false, output: "写剪贴板失败：" + String((e && e.message) || e) }; }
        const r = await run("osascript", ["-e", 'tell application "System Events" to keystroke "v" using command down']);
        setTimeout(() => { try { require("electron").clipboard.writeText(old); } catch (e) { logErr("cgctl", e); } }, 600);
        return r.err ? { ok: false, output: "输入失败（可能缺少辅助功能权限）：" + (r.stderr || r.err.message) } : { ok: true, output: "已输入：" + text.slice(0, 60) };
      },
    },
    {
      name: "computerKey", parameters: P,
      description: "模拟按键或快捷键。key 可为 enter/tab/escape/space/delete/up/down/left/right，或组合如 cmd+s、cmd+shift+t。高风险，执行前需你确认。",
      parametersJsonSchema: { type: "object", properties: { key: { type: "string" } }, required: ["key"] },
      async execute(args) {
        const key = String(args.key || "").trim().toLowerCase();
        if (!key) return { ok: false, output: "未提供按键" };
        if (key.includes("+")) {
          const parts = key.split("+").map((s) => s.trim());
          const base = parts.pop();
          const mods = parts.map((m) => ({ cmd: "command down", command: "command down", ctrl: "control down", control: "control down", shift: "shift down", alt: "option down", option: "option down" }[m])).filter(Boolean);
          const r = await run("osascript", ["-e", 'tell application "System Events" to keystroke "' + base.replace(/"/g, "") + '" using {' + mods.join(", ") + "}"]);
          return r.err ? { ok: false, output: "按键失败：" + (r.stderr || r.err.message) } : { ok: true, output: "已按 " + key };
        }
        const code = KEYCODE[key];
        const r = code != null
          ? await run("osascript", ["-e", 'tell application "System Events" to key code ' + code])
          : await run("osascript", ["-e", 'tell application "System Events" to keystroke "' + key.replace(/"/g, "") + '"']);
        return r.err ? { ok: false, output: "按键失败（可能缺少辅助功能权限）：" + (r.stderr || r.err.message) } : { ok: true, output: "已按 " + key };
      },
    },
  ];
}

function disposeSession(s) {
  if (!s || !s.ctx) return;
  try { s.ctx.shell && s.ctx.shell.kill(); } catch (e2) { logErr("main", e2); }
  try { s.ctx.background && s.ctx.background.stopAll(); } catch (e2) { logErr("main", e2); }
}
async function buildSession(cwd) {
  // 清理被替换的会话；若它正在跑任务则先退休，跑完（run 的 finally）再清理。
  if (sess) {
    if (sessInUse(sess)) detachedSessions.push(sess);
    else disposeSession(sess);
  }
  const c = await loadCore();
  const config = effectiveConfig(c.config.loadConfig(), cwd); // 按项目取连接：每个项目用自己存的模型，互不串
  const llm = new c.llm.LLM(config);
  const project = await c.project.loadProjectConfig(cwd);
  const memory = await c.memory.loadMergedMemory(memoryFileFor(cwd));
  const pc = project ? project.content : undefined;
  const agentDefs = await loadAgentDefs(cwd);
  const ctxWin = await effectiveContextWindow(config); // 手动设置优先，否则自动从服务检测（缓存）
  // 子 Agent（delegate）也用主模型真实窗口做 token 级压缩，长调研任务不再过早截断。
  const ctx = c.runtime.buildToolContext(llm, cwd, pc, agentDefs, { contextWindow: ctxWin, contextBudget: store.settings.contextBudget || 300000 });
  const sbProfile = sandboxProfileFor(c, cwd);
  ctx.shell = new c.shell.ShellSession(cwd, sbProfile);              // 持久终端：cd/env 跨命令保留（对齐 CLI）
  ctx.background = new c.background.BackgroundManager(sbProfile);    // 后台进程：dev server 等长驻任务
  ctx.confineWrites = store.settings.confineWrites !== false; // 写入保护：默认开，限制写在项目目录内
  const registry = new c.registry.ToolRegistry(ctx);
  for (const t of browserToolDefs()) { try { registry.register(t); } catch (e2) { logErr("main", e2); } } // 内置浏览器工具
  if (store.settings.computerUse) { for (const t of computerToolDefs()) { try { registry.register(t); } catch (e2) { logErr("main", e2); } } } // 电脑操控只读（设置开关控制）
  if (store.settings.computerControl) { for (const t of computerControlToolDefs()) { try { registry.register(t); } catch (e2) { logErr("main", e2); } } } // 模拟点击/键入（默认关，每次审批）
  for (const t of githubToolDefs()) { try { registry.register(t); } catch (e2) { logErr("main", e2); } } // GitHub 只读三件套（无 Token 也可用）
  if (store.githubTokenEnc) { for (const t of githubWriteToolDefs()) { try { registry.register(t); } catch (e2) { logErr("main", e2); } } } // GitHub 建仓/上传（连了 Token 才有）
  // remember 工具换成「项目感知」版：开了项目独立记忆就写项目文件（核心原版永远写全局，会让项目约定污染全局）；
  // 写完顺手热更新当前 agent 的记忆，本会话下一句话即生效（holder 在 agent 构建后回填）。
  const rememberHolder = { agent: null };
  try {
    registry.unregister("remember");
    registry.register({
      name: "remember",
      description: "记住关于用户的长期偏好/习惯/约定，写入长期记忆（开了项目独立记忆则记到本项目），后续会话也会遵循。仅在用户明确表达偏好或要求记住时使用。",
      parameters: { type: "OBJECT", properties: { note: { type: "STRING", description: "要记住的一句话（用户的偏好/习惯/约定）" } }, required: ["note"] },
      async execute(args) {
        const note = String((args && args.note) || "").trim();
        if (!note) return { ok: false, output: "参数 note 必须为非空字符串" };
        try { await c.memory.appendMemory(note, memoryFileFor(cwd)); } catch (e2) { return { ok: false, output: "记忆写入失败：" + String((e2 && e2.message) || e2) }; }
        try { if (rememberHolder.agent) rememberHolder.agent.addMemory(note); } catch (e2) { logErr("remember", e2); }
        return { ok: true, output: "已记住：" + note };
      },
    });
  } catch (e2) { logErr("rememberWrap", e2); }
  // 委派分级（对标 Codex）：off=不给派活工具；explicit=仅用户明示才派；proactive=命中专家领域主动派（默认）。
  const delegateMode = store.settings.delegateMode || "proactive";
  if (delegateMode === "off") { try { registry.unregister("delegate"); registry.unregister("delegateMany"); } catch (e2) { logErr("main", e2); } }
  const subAgents = delegateMode === "off" ? [] : agentDefs.map((d) => ({ name: d.name, description: d.description }));
  const hooks = await c.hooks.loadHooks(cwd); // 工具执行前后自动运行命令
  const perms = await c.permissions.loadPermissions(cwd); // 细粒度 allow/deny 规则
  const agent = new c.agent.Agent(llm, registry, { cwd, memory, projectConfig: pc, goal: store.goals[cwd] || "", userSystemPrompt: composeUserPrompt(), subAgents, delegatePolicy: delegateMode === "explicit" ? "explicit" : "proactive", hooks, checkPermission: (t, a) => perms.check(t, a), maxLoops: store.settings.maxLoops || 200, contextBudget: store.settings.contextBudget || 300000, contextWindow: ctxWin, verifyLoop: store.settings.verifyLoop !== false, mutatingTools: CONTROL_TOOLS, autoMemory: c.autoMemory.createAutoMemory(llm, true, () => memoryFileFor(cwd), strongLLMForMemory) });
  agent.setConfirm(decideApproval);
  rememberHolder.agent = agent; // remember 工具热更新回填
  const planner = c.runtime.makePlanner(llm, cwd, pc, memory);
  currentSessionId = c.session.newSessionId();
  // 接入 MCP 外部工具（不阻塞会话构建，连上后自动可用）。
  connectMcpFor(cwd, registry).catch(() => {});
  try { hooks.lifecycle && hooks.lifecycle("sessionStart", { cwd }).catch(() => {}); } catch (e2) { logErr("main", e2); }
  // checkpoints 挂在会话对象上（每条用户消息记录文件改动栈深度，一体化回溯用）
  return { agent, planner, config, llm, registry, ctx, perms, checkpoints: [] };
}
async function ensureSession() {
  if (!sess) sess = await buildSession(currentCwd);
  return sess;
}

ipcMain.handle("get-info", async () => {
  const s = await ensureSession();
  const safeSettings = Object.assign({}, store.settings); delete safeSettings.apiKey; delete safeSettings.apiKeyEnc;
  return {
    cwd: currentCwd, model: s.config.model, baseUrl: s.config.baseUrl,
    settings: safeSettings, apiKeySet: !!(store.settings.apiKeyEnc || (store.settings.apiKey || "").trim()),
    projects: store.recentProjects, goal: store.goals[currentCwd] || "",
    general: currentCwd === GENERAL_DIR, generalDir: GENERAL_DIR,
    modelMode: modelModeFor(currentCwd), // 当前工作区自己的自动模式（按项目各记）
  };
});

// 切到「普通对话」通用桶：无项目模式，会话独立存在通用目录下，不影响任何项目。
ipcMain.handle("enter-general", async () => {
  currentCwd = GENERAL_DIR;
  try { fs.mkdirSync(GENERAL_DIR, { recursive: true }); } catch (e) { logErr("generalDir", e); }
  applyProjectConn(GENERAL_DIR); // 通用桶也有自己的连接/模型记忆，和项目一样互不串
  store.settings.lastCwd = GENERAL_DIR; saveStore();
  sess = await buildSession(GENERAL_DIR);
  return { cwd: GENERAL_DIR, model: sess.config.model, projects: store.recentProjects, general: true };
});

ipcMain.handle("select-folder", async () => {
  // createDirectory：让原生对话框带上「新建文件夹」按钮，可在当前位置直接建新文件夹再选中。
  const r = await dialog.showOpenDialog(win, {
    properties: ["openDirectory", "createDirectory"],
    buttonLabel: "选为项目文件夹",
  });
  if (r.canceled || !r.filePaths[0]) return null;
  currentCwd = r.filePaths[0];
  recordProject(currentCwd);
  store.settings.lastCwd = currentCwd; saveStore();
  sess = await buildSession(currentCwd);
  return { cwd: currentCwd, model: sess.config.model, projects: store.recentProjects };
});

ipcMain.handle("open-project", async (_e, dir) => {
  if (!dir || !fs.existsSync(dir)) return null;
  currentCwd = dir;
  recordProject(dir);
  applyProjectConn(dir); // 恢复这个项目专属的模型/连接（界面模型选择器显示的是它自己的）
  store.settings.lastCwd = dir; saveStore();
  sess = await buildSession(dir);
  return { cwd: dir, model: sess.config.model, projects: store.recentProjects };
});

ipcMain.handle("list-projects", async () => store.recentProjects);
// 记忆范围：默认全局共享（~/.agent/memory.md，跨项目串联）；开「项目独立记忆」后，
// 当前项目用自己的记忆文件（~/.agent/proj-memory/<项目名+短哈希>.md），A、B 项目互不干扰。
function memoryFileFor(cwd) {
  if (!store.settings.perProjectMemory) return null; // null = 用核心默认（全局）
  const dir = String(cwd || currentCwd || "");
  let h = 0; for (let i = 0; i < dir.length; i++) { h = (h * 31 + dir.charCodeAt(i)) | 0; }
  const key = (path.basename(dir) || "proj").replace(/[^\w一-龥-]/g, "") + "-" + (h >>> 0).toString(36);
  return path.join(os.homedir(), ".agent", "proj-memory", key + ".md");
}
ipcMain.handle("get-memory", async () => { const c = await loadCore(); try { return await c.memory.loadMemory(memoryFileFor(currentCwd)); } catch { return ""; } });
// 快捷记忆（# 开头的消息）：追加一条到长期记忆文件 + 当前会话立即生效。
ipcMain.handle("add-memory", async (_e, note) => {
  const c = await loadCore();
  const t = String(note || "").trim();
  if (!t) return false;
  try { await c.memory.appendMemory(t, memoryFileFor(currentCwd)); } catch { return false; }
  if (sess && sess.agent && typeof sess.agent.addMemory === "function") sess.agent.addMemory(t);
  return true;
});
ipcMain.handle("set-memory", async (_e, text) => {
  const c = await loadCore();
  try { const p = c.memory.memoryPath(memoryFileFor(currentCwd)); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, String(text || ""), "utf8"); }
  catch { return false; }
  if (sess && sess.agent && typeof sess.agent.setMemory === "function") sess.agent.setMemory(String(text || ""));
  return true;
});
ipcMain.handle("compact-context", async (_e, instruction) => {
  const s = await ensureSession();
  const r = await s.agent.compact(typeof instruction === "string" ? instruction : undefined);
  return { before: r.before, after: r.after, contextChars: s.agent.contextChars, contextBudget: s.agent.contextBudget };
});
ipcMain.handle("get-status", async () => {
  const s = await ensureSession();
  const base = (s.config.baseUrl || "").replace(/\/$/, "");
  let connected = false, modelCount = 0;
  try {
    const headers = {}; if (s.config.apiKey) headers.authorization = "Bearer " + s.config.apiKey;
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 3000);
    const r = await fetch(base + "/models", { headers, signal: ctrl.signal }); clearTimeout(to);
    if (r.ok) { connected = true; const j = await r.json(); modelCount = ((j.data || j.models || []) || []).length; }
  } catch (e2) { logErr("main", e2); }
  return {
    model: s.config.model, baseUrl: s.config.baseUrl, cwd: currentCwd, version: app.getVersion(),
    contextChars: s.agent.contextChars, contextBudget: s.agent.contextBudget,
    contextTokens: s.agent.contextTokens, contextWindow: s.agent.contextWindow, connected, modelCount,
  };
});
ipcMain.handle("get-goal", async () => store.goals[currentCwd] || "");
ipcMain.handle("set-goal", async (_e, goal) => {
  const g = String(goal || "").trim();
  if (g) store.goals[currentCwd] = g; else delete store.goals[currentCwd];
  saveStore();
  if (sess && sess.agent) sess.agent.setGoal(g);
  return g;
});
ipcMain.handle("list-sessions", async () => { const c = await loadCore(); return c.session.listSessions(currentCwd); });
ipcMain.handle("search-sessions", async (_e, query) => {
  const c = await loadCore();
  try { return await c.session.searchSessions(currentCwd, String(query || "")); } catch { return []; }
});
ipcMain.handle("rename-session", async (_e, id, title) => {
  const c = await loadCore();
  try { return await c.session.renameSession(currentCwd, id, String(title || "")); } catch { return false; }
});
ipcMain.handle("delete-session", async (_e, id) => {
  const c = await loadCore();
  try { return await c.session.deleteSession(currentCwd, id); } catch { return false; }
});
ipcMain.handle("fork-session", async (_e, id) => {
  const c = await loadCore();
  try {
    const src = await c.session.loadSession(currentCwd, id);
    if (!src) return null;
    const newId = c.session.newSessionId();
    await c.session.saveSession(currentCwd, newId, src.history, (src.title || "对话") + " 副本", src.archive || []);
    return { id: newId };
  } catch { return null; }
});

ipcMain.handle("resume-session", async (_e, id) => {
  const c = await loadCore();
  const saved = await c.session.loadSession(currentCwd, id);
  if (!saved) return null;
  // 有任务在跑：给切过去的对话建全新会话，正在跑的那个退休、继续后台跑完。
  const s = runs.size > 0 ? (sess = await buildSession(currentCwd)) : await ensureSession();
  s.agent.importHistory(saved.history); // LLM 上下文只装压缩后的历史（省 token）
  if (saved.archive && saved.archive.length && typeof s.agent.importArchived === "function") s.agent.importArchived(saved.archive); // 归档随会话恢复，后续保存不丢
  s.checkpoints = []; // 检查点只对本进程内产生的改动有效，换对话即失效
  currentSessionId = saved.id;
  // 展示给用户的是完整记录：归档的早期原文 + 当前历史（压缩不丢档）。
  return { id: saved.id, title: saved.title, history: [...(saved.archive || []), ...saved.history] };
});

ipcMain.handle("new-session", async () => {
  const c = await loadCore();
  const s = runs.size > 0 ? (sess = await buildSession(currentCwd)) : await ensureSession();
  s.agent.clearHistory();
  s.checkpoints = [];
  currentSessionId = c.session.newSessionId();
  return { id: currentSessionId };
});

ipcMain.handle("get-settings", async () => store.settings);
ipcMain.handle("set-settings", async (_e, patch) => {
  Object.assign(store.settings, patch || {});
  if (store.settings.permMode) permMode = store.settings.permMode;
  saveStore();
  // 委派分级影响会话装配（工具集/系统提示）：空闲时重建立即生效，运行中则下次会话生效。
  if (patch && "delegateMode" in patch && !sessInUse(sess)) { try { sess = await buildSession(currentCwd); } catch (e2) { logErr("main", e2); } }
  // 自定义指令 / 个性化改动：热更新当前会话，无需重建、不丢历史。
  if (patch && (("customInstructions" in patch) || ("persona" in patch)) && sess && sess.agent) {
    sess.agent.setUserSystemPrompt(composeUserPrompt());
  }
  // 写入保护：热更新工具上下文，立即生效。
  if (patch && ("confineWrites" in patch) && sess && sess.ctx) sess.ctx.confineWrites = !!patch.confineWrites;
  // 桌面工具开关：热插拔工具（不重建会话、不丢历史）。
  if (patch && ("computerUse" in patch)) hotSwapTools(computerToolDefs(), !!store.settings.computerUse);
  if (patch && ("computerControl" in patch)) hotSwapTools(computerControlToolDefs(), !!store.settings.computerControl);
  // 记忆范围切换：把对应文件的记忆热载进当前会话（不重建、不丢历史）。
  if (patch && ("perProjectMemory" in patch) && sess && sess.agent) {
    try { const c = await loadCore(); const m = await c.memory.loadMergedMemory(memoryFileFor(currentCwd)); sess.agent.setMemory(m); } catch (e) { logErr("main", e); }
  }
  return store.settings;
});
// 按需在当前会话注册/注销一组工具（设置开关即时生效）。
function hotSwapTools(defs, on) {
  if (!sess || !sess.registry) return;
  for (const t of defs) {
    try { if (on && !sess.registry.has(t.name)) sess.registry.register(t); else if (!on && sess.registry.has(t.name)) sess.registry.unregister(t.name); }
    catch (e) { logErr("main", e); }
  }
}

ipcMain.handle("list-skills", async () => {
  const c = await loadCore();
  try {
    const dirs = [SKILLS_DIR, USER_SKILLS_DIR, path.join(currentCwd, "skills")];
    const skills = await c.skills.loadSkillsFrom(dirs);
    return skills.map((s) => ({ name: s.name, description: s.description }));
  } catch { return []; }
});

ipcMain.handle("list-models", async () => {
  const s = await ensureSession();
  const base = (s.config.baseUrl || "").replace(/\/$/, "");
  const cur = s.config.model;
  try {
    const headers = {};
    if (s.config.apiKey) headers.authorization = "Bearer " + s.config.apiKey;
    const r = await fetch(base + "/models", { headers });
    if (r.ok) {
      const j = await r.json();
      const ids = (j.data || j.models || []).map((m) => (typeof m === "string" ? m : m.id)).filter(Boolean);
      if (ids.length) return { current: cur, models: ids };
    }
  } catch (e2) { logErr("main", e2); }
  return { current: cur, models: [cur] };
});

ipcMain.handle("set-connection", async (_e, conn) => {
  if (conn && "baseUrl" in conn) store.settings.baseUrl = String(conn.baseUrl || "").trim();
  if (conn && conn.clearApiKey) setApiKey("");
  else if (conn && "apiKey" in conn && String(conn.apiKey || "").trim()) setApiKey(conn.apiKey); // 留空 = 保持已存密钥不变
  if (conn && "contextWindow" in conn) { const n = parseInt(conn.contextWindow, 10); store.settings.contextWindow = Number.isFinite(n) && n > 0 ? n : 0; }
  snapshotProjectConn(currentCwd); // 记成本项目专属连接
  saveStore();
  sess = await buildSession(currentCwd);
  // 测试连接
  const base = (sess.config.baseUrl || "").replace(/\/$/, "");
  let connected = false, modelCount = 0;
  try {
    const headers = {}; if (sess.config.apiKey) headers.authorization = "Bearer " + sess.config.apiKey;
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(base + "/models", { headers, signal: ctrl.signal }); clearTimeout(to);
    if (r.ok) { connected = true; const j = await r.json(); modelCount = ((j.data || j.models || []) || []).length; }
  } catch (e2) { logErr("main", e2); }
  return { connected, modelCount, baseUrl: sess.config.baseUrl, model: sess.config.model };
});
// ── 连接档案（本地/API 一键切换）──────────────────────────────
// 每个档案存 {id,name,baseUrl,model,keyEnc}；密钥用 safeStorage 加密，返回给界面时抹掉。
function profilesForUi() {
  return (store.connProfiles || []).map((p) => ({ id: p.id, name: p.name, baseUrl: p.baseUrl, model: p.model, hasKey: !!p.keyEnc }));
}
function encKey(v) {
  const val = String(v || "").trim();
  if (!val) return "";
  try { if (safeStorage.isEncryptionAvailable()) return safeStorage.encryptString(val).toString("base64"); } catch (e) { logErr("encKey", e); }
  return "plain:" + val; // 钥匙串不可用时退回明文（靠 desktop.json 的 600 权限兜底）
}
function decKey(enc) {
  if (!enc) return "";
  if (enc.startsWith("plain:")) return enc.slice(6);
  try { if (safeStorage.isEncryptionAvailable()) return safeStorage.decryptString(Buffer.from(enc, "base64")); } catch (e) { logErr("decKey", e); }
  return "";
}
ipcMain.handle("list-conn-profiles", () => ({ profiles: profilesForUi(), currentBaseUrl: store.settings.baseUrl || "", currentModel: store.settings.model || "" }));
ipcMain.handle("save-conn-profile", (_e, prof) => {
  const name = String((prof && prof.name) || "").trim() || "未命名连接";
  const baseUrl = String((prof && prof.baseUrl) || "").trim();
  const model = String((prof && prof.model) || "").trim();
  // 密钥：显式给了就用给的；没给则沿用当前已保存的密钥（把当前连接原样存成档案）
  const rawKey = prof && "apiKey" in prof ? String(prof.apiKey || "") : storedApiKey();
  const p = { id: "cp-" + Date.now().toString(36), name, baseUrl, model, keyEnc: encKey(rawKey) };
  store.connProfiles = [p, ...(store.connProfiles || []).filter((x) => x.name !== name)].slice(0, 12);
  saveStore();
  return { profiles: profilesForUi() };
});
ipcMain.handle("delete-conn-profile", (_e, id) => {
  store.connProfiles = (store.connProfiles || []).filter((p) => p.id !== id);
  saveStore();
  return { profiles: profilesForUi() };
});
// 列出某个连接档案服务上的可用模型（带它自己的密钥请求 /models），供「改模型」选择器用。
ipcMain.handle("list-profile-models", async (_e, id) => {
  const p = (store.connProfiles || []).find((x) => x.id === id);
  if (!p || !p.baseUrl) return { ok: false, error: "档案不存在" };
  try {
    const key = decKey(p.keyEnc);
    const r = await fetch(String(p.baseUrl).replace(/\/+$/, "") + "/models", { headers: key ? { Authorization: "Bearer " + key } : {}, signal: AbortSignal.timeout(10000) });
    if (!r.ok) return { ok: false, error: "HTTP " + r.status + (r.status === 401 ? "（密钥无效，请重存该连接）" : "") };
    const j = await r.json();
    const models = (Array.isArray(j && j.data) ? j.data : []).map((m) => String((m && m.id) || "")).filter(Boolean);
    return { ok: models.length > 0, models, error: models.length ? "" : "该服务没有返回模型列表" };
  } catch (e) { logErr("main", e); return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("set-profile-model", (_e, payload) => {
  const p = (store.connProfiles || []).find((x) => x.id === ((payload && payload.id) || ""));
  if (!p) return { ok: false };
  p.model = String((payload && payload.model) || "").trim();
  saveStore();
  return { ok: true, profiles: profilesForUi() };
});

// 高风险自定义工具：这些执行前必须经用户审批（在内置改动类之外补充）。
const CONTROL_TOOLS = ["computerClick", "computerType", "computerKey", "githubCreateRepo", "githubPushProject"];

// ── 智能体市场：实时从公开仓库 agency-agents 拉取 230+ 专家人格，一键装成子 Agent ───
const AGENT_MARKET_REPO = "msitarzewski/agency-agents";
const AGENT_MARKET_SKIP = new Set([".github", "scripts", "integrations", "examples", "tools", "assets", ".git"]);
async function amFetch(pathname) {
  const tok = ghToken();
  const r = await fetch("https://api.github.com/repos/" + AGENT_MARKET_REPO + "/contents/" + pathname, {
    headers: Object.assign({ "User-Agent": "agent-desktop", Accept: "application/vnd.github+json" }, tok ? { Authorization: "Bearer " + tok } : {}),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error("HTTP " + r.status + (r.status === 403 ? "（GitHub 限流：到 设置→工具 连接 Token 可提额）" : ""));
  return r.json();
}
function amInstalledSet() {
  try { return new Set(fs.readdirSync(USER_AGENTS_DIR).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3))); } catch { return new Set(); }
}
// 部门列表（顶层目录里的分组，滤掉脚本/集成等非人格目录）。
ipcMain.handle("agentmarket-divisions", async () => {
  try {
    const list = await amFetch("");
    return { ok: true, divisions: (Array.isArray(list) ? list : []).filter((x) => x.type === "dir" && !AGENT_MARKET_SKIP.has(x.name)).map((x) => x.name) };
  } catch (e) { logErr("agentmarket", e); return { ok: false, error: String((e && e.message) || e) }; }
});
// 某部门下的智能体清单（文件名 → 可读名；已安装的标出来）。
ipcMain.handle("agentmarket-list", async (_e, div) => {
  try {
    const list = await amFetch(String(div || ""));
    const installed = amInstalledSet();
    const items = (Array.isArray(list) ? list : []).filter((x) => x.type === "file" && x.name.endsWith(".md")).map((x) => {
      const stem = x.name.slice(0, -3);
      const label = stem.replace(new RegExp("^" + div + "-?"), "").replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
      return { file: x.name, stem, label, installed: installed.has(safeAgentName(stem)) };
    });
    return { ok: true, items };
  } catch (e) { logErr("agentmarket", e); return { ok: false, error: String((e && e.message) || e) }; }
});
function safeAgentName(s) { return String(s).trim().replace(/[^\w一-龥-]/g, ""); }
// 清理智能体 md：翻译时本地模型常把整段套进 ```markdown 围栏、或丢掉 frontmatter 闭合 ---，
// 导致 name/description 解析不出（子 Agent 半残）。落盘前统一修好，保证结构合法。
function sanitizeAgentMd(text) {
  let t = String(text || "").replace(/^﻿/, "").trim();
  const fence = t.match(/^```[a-zA-Z]*\n([\s\S]*?)\n```$/);
  if (fence) t = fence[1].trim();
  if (t.startsWith("---") && t.slice(3).indexOf("\n---") === -1) {
    const lines = t.split("\n");
    let end = 1;
    while (end < lines.length && /^[A-Za-z_][\w-]*\s*:/.test(lines[end])) end++;
    lines.splice(end, 0, "---");
    t = lines.join("\n");
  }
  return t.trim() + "\n";
}
// 预览：取原文（前若干行给 UI 展示）。
ipcMain.handle("agentmarket-preview", async (_e, div, file) => {
  try {
    const j = await amFetch(String(div) + "/" + String(file));
    const text = Buffer.from(String(j.content || ""), "base64").toString("utf8");
    return { ok: true, text: text.slice(0, 3000) };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
// 安装：下载该智能体的 .md 存进用户子 Agent 目录 → 立即可用（delegate 派活）。
ipcMain.handle("agentmarket-install", async (_e, div, file, translate) => {
  try {
    const j = await amFetch(String(div) + "/" + String(file));
    let text = Buffer.from(String(j.content || ""), "base64").toString("utf8");
    if (translate) text = sanitizeAgentMd(await translateToZh(text));
    const stem = safeAgentName(String(file).replace(/\.md$/, ""));
    if (!stem) return { ok: false, error: "文件名非法" };
    fs.mkdirSync(USER_AGENTS_DIR, { recursive: true });
    fs.writeFileSync(path.join(USER_AGENTS_DIR, stem + ".md"), text, "utf8");
    if (!sessInUse(sess)) sess = await buildSession(currentCwd); // 空闲才重建（装进新子 Agent），运行中则下次自动生效
    return { ok: true, name: stem };
  } catch (e) { logErr("agentmarket", e); return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("agentmarket-uninstall", async (_e, stem) => {
  try { fs.unlinkSync(path.join(USER_AGENTS_DIR, safeAgentName(stem) + ".md")); } catch (e) { logErr("agentmarket", e); }
  if (!sessInUse(sess)) sess = await buildSession(currentCwd);
  return { ok: true };
});

// ── 🔥 热门发现：实时搜 GitHub 各社区的热门「技能」和「工具(MCP)」，一键下载安装 ──
function ghHeaders() { const tok = ghToken(); return Object.assign({ "User-Agent": "agent-desktop", Accept: "application/vnd.github+json" }, tok ? { Authorization: "Bearer " + tok } : {}); }
// 每种类别一组精选查询词（覆盖各社区常见命名/话题），合并去重、按星标或更新时间排。
const DISCOVER_QUERIES = {
  skill: ['topic:claude-skills', 'topic:claude-code', 'topic:agent-skills', '"claude skills" in:name,description', '"agent skills" in:name,description'],
  tool: ['topic:mcp-server', 'topic:model-context-protocol', '"mcp server" in:name,description'],
};
ipcMain.handle("discover-search", async (_e, payload) => {
  try {
    const kind = (payload && payload.kind) === "tool" ? "tool" : "skill";
    const sort = (payload && payload.sort) === "updated" ? "updated" : "stars";
    const extra = String((payload && payload.q) || "").trim();
    const queries = extra ? [extra + (kind === "tool" ? " mcp" : " skill") + " in:name,description,readme"] : DISCOVER_QUERIES[kind];
    const byName = new Map();
    for (const q of queries) {
      const url = "https://api.github.com/search/repositories?q=" + encodeURIComponent(q) + "&sort=" + sort + "&order=desc&per_page=20";
      let r;
      try { r = await fetch(url, { headers: ghHeaders(), signal: AbortSignal.timeout(15000) }); }
      catch (e) { logErr("discover", e); continue; }
      if (!r.ok) { if (r.status === 403) return { ok: false, error: "GitHub 限流（到 设置→工具 连接 Token 可提额）" }; continue; }
      const j = await r.json();
      for (const it of (j.items || [])) {
        if (byName.has(it.full_name)) continue;
        byName.set(it.full_name, {
          full_name: it.full_name, name: it.name, owner: (it.owner && it.owner.login) || "",
          desc: it.description || "", stars: it.stargazers_count || 0, language: it.language || "",
          updated: it.pushed_at || it.updated_at || "", url: it.html_url || "",
        });
      }
      if (extra) break; // 用户自定义搜索只跑一条
    }
    let items = [...byName.values()];
    items.sort((a, b) => sort === "updated" ? String(b.updated).localeCompare(String(a.updated)) : b.stars - a.stars);
    return { ok: true, items: items.slice(0, 40) };
  } catch (e) { logErr("discover", e); return { ok: false, error: String((e && e.message) || e) }; }
});
// 列出某仓库里像「技能」的 .md 文件（根目录 + skills/ 目录），供选择安装。
ipcMain.handle("discover-skill-files", async (_e, fullName) => {
  try {
    const grab = async (sub) => {
      const r = await fetch("https://api.github.com/repos/" + String(fullName) + "/contents/" + sub, { headers: ghHeaders(), signal: AbortSignal.timeout(15000) });
      if (!r.ok) return [];
      const j = await r.json();
      return (Array.isArray(j) ? j : []).filter((x) => x.type === "file" && /\.md$/i.test(x.name) && !/^readme/i.test(x.name)).map((x) => ({ name: x.name, path: x.path }));
    };
    let files = [...await grab("skills"), ...await grab("")];
    // 去重（按 path）
    const seen = new Set(); files = files.filter((f) => !seen.has(f.path) && seen.add(f.path));
    return { ok: true, files: files.slice(0, 40) };
  } catch (e) { logErr("discover", e); return { ok: false, error: String((e && e.message) || e) }; }
});
// 安装技能：下载该 .md → ~/.agent/skills（全局可用，/技能 里立刻能选）。
ipcMain.handle("discover-install-skill", async (_e, payload) => {
  try {
    const fullName = String((payload && payload.fullName) || ""), fpath = String((payload && payload.path) || "");
    if (!fullName || !fpath) return { ok: false, error: "参数缺失" };
    const r = await fetch("https://api.github.com/repos/" + fullName + "/contents/" + fpath, { headers: ghHeaders(), signal: AbortSignal.timeout(15000) });
    if (!r.ok) return { ok: false, error: "HTTP " + r.status };
    const j = await r.json();
    const text = Buffer.from(String(j.content || ""), "base64").toString("utf8");
    const base = fpath.split("/").pop().replace(/\.md$/i, "").replace(/[^\w一-龥-]/g, "-").replace(/^-+|-+$/g, "") || "skill";
    fs.mkdirSync(USER_SKILLS_DIR, { recursive: true });
    let dest = path.join(USER_SKILLS_DIR, base + ".md"), n = 2;
    while (fs.existsSync(dest)) dest = path.join(USER_SKILLS_DIR, base + "-" + n++ + ".md");
    fs.writeFileSync(dest, text, "utf8");
    if (!sessInUse(sess)) sess = await buildSession(currentCwd); // 空闲重建，技能立刻可用
    return { ok: true, name: path.basename(dest, ".md") };
  } catch (e) { logErr("discover", e); return { ok: false, error: String((e && e.message) || e) }; }
});
// 安装工具(MCP)：读仓库 package.json，若是可执行 npm 包 → 加 npx MCP 条目；否则回退让用户去 GitHub 看安装说明。
ipcMain.handle("discover-install-tool", async (_e, payload) => {
  try {
    const fullName = String((payload && payload.fullName) || ""); if (!fullName) return { ok: false, error: "参数缺失" };
    const r = await fetch("https://api.github.com/repos/" + fullName + "/contents/package.json", { headers: ghHeaders(), signal: AbortSignal.timeout(15000) });
    if (!r.ok) return { ok: false, needsManual: true, error: "该仓库不是 npm 包（无 package.json），请在 GitHub 看安装说明后到「MCP」页手动添加。" };
    const pkg = JSON.parse(Buffer.from(String((await r.json()).content || ""), "base64").toString("utf8"));
    const pkgName = pkg.name, hasBin = !!pkg.bin;
    if (!pkgName || !hasBin) return { ok: false, needsManual: true, error: "该包没有可执行入口（bin），无法用 npx 直接跑，请到「MCP」页按仓库说明手动添加。" };
    const srvName = String(pkgName).replace(/^@[^/]+\//, "").replace(/[^\w-]/g, "-");
    const cfg = readMcpFile(); cfg.mcpServers = cfg.mcpServers || {};
    if (cfg.mcpServers[srvName]) return { ok: false, error: "已存在同名 MCP：" + srvName };
    cfg.mcpServers[srvName] = { command: "npx", args: ["-y", pkgName] };
    writeMcpFile(cfg);
    if (!sessInUse(sess)) sess = await buildSession(currentCwd);
    return { ok: true, name: srvName, pkg: pkgName };
  } catch (e) { logErr("discover", e); return { ok: false, error: String((e && e.message) || e) }; }
});
// 翻译助手：优先用审查档案（DeepSeek 等强模型，质量好），没有则用当前会话模型。best-effort，失败返回原文。
async function translateToZh(text) {
  const t = String(text || "");
  if (!t.trim()) return t;
  const sys = "你是专业中英翻译。把用户给的内容完整翻译成简体中文，保持 Markdown 结构、代码块和 YAML frontmatter 的键名（name/description/tools 等键名保留英文，值翻译成中文）不变。只输出翻译结果，不要加说明。";
  const tryOne = async (llm) => {
    const resp = await llm.generate([{ role: "user", parts: [{ text: t }] }], [], sys);
    const out = (resp.candidates?.[0]?.content?.parts || []).map((p) => (typeof p.text === "string" ? p.text : "")).join("").trim();
    if (!out) throw new Error("空译文");
    return out;
  };
  // 优先审查模型（DeepSeek 质量好）；它挂了（如密钥失效）自动退回本地模型，本地也翻得动。
  if (store.settings.reviewerProfile) {
    try { const r = await buildProfileLLM(store.settings.reviewerProfile); if (r) return await tryOne(r.llm); }
    catch (e) { logErr("translate", e); }
  }
  try { const s = await ensureSession(); return await tryOne(s.llm); }
  catch (e) { logErr("translate", e); return t; }
}
ipcMain.handle("agentmarket-translate", async (_e, div, file) => {
  try {
    const j = await amFetch(String(div) + "/" + String(file));
    const text = Buffer.from(String(j.content || ""), "base64").toString("utf8");
    return { ok: true, text: await translateToZh(text.slice(0, 3000)) };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
// 一键装「写代码黄金组合」：6 个覆盖写代码全流程的工程专家。可选翻译成中文。
ipcMain.handle("agentmarket-install-combo", async (_e, translate) => {
  const combo = [
    ["engineering", "engineering-backend-architect.md"],
    ["engineering", "engineering-frontend-developer.md"],
    ["engineering", "engineering-code-reviewer.md"],
    ["engineering", "engineering-devops-automator.md"],
    ["engineering", "engineering-git-workflow-master.md"],
    ["engineering", "engineering-database-optimizer.md"],
  ];
  const done = [];
  fs.mkdirSync(USER_AGENTS_DIR, { recursive: true });
  for (const [div, file] of combo) {
    try {
      const j = await amFetch(div + "/" + file);
      let text = Buffer.from(String(j.content || ""), "base64").toString("utf8");
      if (translate) text = sanitizeAgentMd(await translateToZh(text));
      const stem = safeAgentName(file.replace(/\.md$/, ""));
      fs.writeFileSync(path.join(USER_AGENTS_DIR, stem + ".md"), text, "utf8");
      done.push(stem);
    } catch (e) { logErr("agentmarket", e); }
  }
  if (!sessInUse(sess)) sess = await buildSession(currentCwd);
  return { ok: done.length > 0, installed: done };
});

// ── GitHub 连接：Token 加密保存；三个只读工具（搜仓库/看详情/查 issue），不填 Token 也能用（限流较低）───
function ghToken() { return decKey(store.githubTokenEnc || ""); }
async function ghApi(pathname, params) {
  const tok = ghToken();
  const url = new URL("https://api.github.com" + pathname);
  for (const [k, v] of Object.entries(params || {})) if (v != null && v !== "") url.searchParams.set(k, String(v));
  const r = await fetch(url, {
    headers: Object.assign({ "User-Agent": "agent-desktop", Accept: "application/vnd.github+json" }, tok ? { Authorization: "Bearer " + tok } : {}),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error("GitHub API HTTP " + r.status + (r.status === 403 ? "（触发限流：到 设置→工具 连接 GitHub Token 可大幅提额）" : r.status === 401 ? "（Token 无效，请到 设置→工具 重新保存）" : ""));
  return r.json();
}
function githubToolDefs() {
  const P = { type: "OBJECT" };
  const fmtRepo = (x) => x.full_name + " ★" + x.stargazers_count + "｜" + (x.language || "?") + "｜更新 " + String(x.pushed_at || "").slice(0, 10) + "\n  " + String(x.description || "").slice(0, 160);
  return [
    {
      name: "githubSearch", parameters: P,
      description: "在 GitHub 上搜索开源仓库（找现成的库、参考实现、模板）。返回名称/星数/语言/简介。",
      parametersJsonSchema: { type: "object", properties: { query: { type: "string", description: "搜索关键词" }, sort: { type: "string", description: "可选：stars（按星数）/ updated（按更新）" } }, required: ["query"] },
      async execute(args) {
        try {
          const j = await ghApi("/search/repositories", { q: args.query, sort: args.sort || "", per_page: 8 });
          return { ok: true, output: (j.items || []).map(fmtRepo).join("\n") || "（无结果）" };
        } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
    {
      name: "githubRepo", parameters: P,
      description: "查看某个 GitHub 仓库的详情和 README 摘要。repo 形如 owner/name（如 facebook/react）。",
      parametersJsonSchema: { type: "object", properties: { repo: { type: "string", description: "owner/name" } }, required: ["repo"] },
      async execute(args) {
        try {
          const info = await ghApi("/repos/" + args.repo);
          let readme = "";
          try { const rd = await ghApi("/repos/" + args.repo + "/readme"); readme = Buffer.from(String(rd.content || ""), "base64").toString("utf8").slice(0, 4000); } catch (e2) { logErr("github", e2); }
          return { ok: true, output: fmtRepo(info) + "\n默认分支: " + info.default_branch + "\n\n# README（截断）\n" + readme };
        } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
    {
      name: "githubIssues", parameters: P,
      description: "查某个 GitHub 仓库的 issue（找已知 bug、解决方案、讨论）。可带关键词过滤。",
      parametersJsonSchema: { type: "object", properties: { repo: { type: "string", description: "owner/name" }, state: { type: "string", description: "open/closed/all，默认 open" }, query: { type: "string", description: "可选关键词" } }, required: ["repo"] },
      async execute(args) {
        try {
          if (args.query) {
            const j = await ghApi("/search/issues", { q: "repo:" + args.repo + " " + args.query, per_page: 10 });
            return { ok: true, output: (j.items || []).map((i) => "#" + i.number + " [" + i.state + "] " + i.title).join("\n") || "（无结果）" };
          }
          const j = await ghApi("/repos/" + args.repo + "/issues", { state: args.state || "open", per_page: 10 });
          return { ok: true, output: (Array.isArray(j) ? j : []).map((i) => "#" + i.number + " [" + i.state + "] " + i.title).join("\n") || "（无 issue）" };
        } catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
  ];
}
// GitHub 写操作的模块级 helper：工具与界面按钮共用。
function ghGit(dir, args, timeout = 60000) {
  const { execFile } = require("child_process");
  return new Promise((resolve) => execFile("git", ["-C", dir, ...args], { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, so, se) => resolve({ err, stdout: String(so || ""), stderr: String(se || "") })));
}
async function ghCreateRepo(name, priv, desc) {
  const tok = ghToken();
  if (!tok) throw new Error("未连接 GitHub：请到 设置→GitHub 保存带 repo 权限的 Token");
  const r = await fetch("https://api.github.com/user/repos", {
    method: "POST",
    headers: { "User-Agent": "agent-desktop", Accept: "application/vnd.github+json", Authorization: "Bearer " + tok, "Content-Type": "application/json" },
    body: JSON.stringify({ name, private: priv !== false, description: desc || "", auto_init: false }),
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 422) { const info = await ghApi("/repos/" + (await ghApi("/user")).login + "/" + name); return info; } // 已存在→取回
  if (!r.ok) throw new Error("建仓失败 HTTP " + r.status + (r.status === 403 ? "（Token 缺少 repo 权限）" : ""));
  return r.json();
}
// 把某目录 init/add/commit 后推送到 GitHub（仓库不存在则建）；token 用一次性 URL 不落 config。
async function ghPushDir(dir, name, priv, message) {
  const tok = ghToken();
  if (!tok) throw new Error("未连接 GitHub");
  const login = (await ghApi("/user")).login;
  const info = await ghCreateRepo(name, priv, "");
  if (!fs.existsSync(path.join(dir, ".git"))) { const gi = await ghGit(dir, ["init"]); if (gi.err) throw new Error("git init 失败：" + gi.stderr); }
  await ghGit(dir, ["add", "-A"]);
  const status = await ghGit(dir, ["status", "--porcelain"]);
  if (status.stdout.trim()) { const cm = await ghGit(dir, ["commit", "-m", String(message || "").trim() || "上传到 GitHub"]); if (cm.err && !/nothing to commit/.test(cm.stdout + cm.stderr)) throw new Error("提交失败：" + (cm.stderr || cm.stdout)); }
  await ghGit(dir, ["branch", "-M", "main"]);
  const cleanUrl = "https://github.com/" + login + "/" + name + ".git";
  const authUrl = "https://x-access-token:" + tok + "@github.com/" + login + "/" + name + ".git";
  const pushR = await ghGit(dir, ["push", authUrl, "main", "--force"], 120000);
  if (pushR.err) throw new Error("推送失败：" + (pushR.stderr || pushR.stdout).replace(tok, "***"));
  const hasOrigin = (await ghGit(dir, ["remote"])).stdout.split(/\s+/).includes("origin");
  await ghGit(dir, hasOrigin ? ["remote", "set-url", "origin", cleanUrl] : ["remote", "add", "origin", cleanUrl]);
  return info;
}
// GitHub 写工具（建仓 + 上传）：需要带 repo 权限的 Token；每次执行前经审批。
function githubWriteToolDefs() {
  const P = { type: "OBJECT" };
  const git = ghGit, apiCreateRepo = ghCreateRepo;
  return [
    {
      name: "githubCreateRepo", parameters: P,
      description: "在用户的 GitHub 账号下新建一个仓库（不上传代码，只创建）。需带 repo 权限的 Token。高风险，执行前需确认。",
      parametersJsonSchema: { type: "object", properties: { name: { type: "string" }, private: { type: "boolean", description: "是否私有，默认 true" }, description: { type: "string" } }, required: ["name"] },
      async execute(args) {
        try { const info = await apiCreateRepo(String(args.name || "").trim(), args.private, args.description); return { ok: true, output: "仓库已就绪：" + info.html_url }; }
        catch (e) { return { ok: false, output: String((e && e.message) || e) }; }
      },
    },
    {
      name: "githubPushProject", parameters: P,
      description: "把当前项目的代码提交并推送到 GitHub（仓库不存在会自动创建）。会 git init/add/commit 后推送到远端。需带 repo 权限的 Token。高风险，执行前需确认。",
      parametersJsonSchema: { type: "object", properties: { name: { type: "string", description: "仓库名，默认用项目文件夹名" }, private: { type: "boolean", description: "新建时是否私有，默认 true" }, message: { type: "string", description: "提交信息" } }, required: [] },
      async execute(args) {
        const tok = ghToken();
        if (!tok) return { ok: false, output: "未连接 GitHub：请到 设置→工具 保存带 repo 权限的 Token" };
        const dir = currentCwd;
        const name = String(args.name || "").trim() || path.basename(dir);
        try {
          try { await ghApi("/user"); } catch (e) { return { ok: false, output: "Token 无效：" + String((e && e.message) || e) }; }
          const login = (await ghApi("/user")).login;
          const info = await apiCreateRepo(name, args.private, "");
          // 本地准备：init（如需）→ add → commit（有改动才提交）
          if (!fs.existsSync(path.join(dir, ".git"))) { const gi = await git(dir, ["init"]); if (gi.err) return { ok: false, output: "git init 失败：" + gi.stderr }; }
          await git(dir, ["add", "-A"]);
          const status = await git(dir, ["status", "--porcelain"]);
          if (status.stdout.trim()) { const cm = await git(dir, ["commit", "-m", String(args.message || "").trim() || "上传到 GitHub"]); if (cm.err && !/nothing to commit/.test(cm.stdout + cm.stderr)) return { ok: false, output: "提交失败：" + (cm.stderr || cm.stdout) }; }
          await git(dir, ["branch", "-M", "main"]);
          // 用带 token 的一次性 URL 推送（不写进 .git/config），随后把干净 URL 设为 origin。
          const cleanUrl = "https://github.com/" + login + "/" + name + ".git";
          const authUrl = "https://x-access-token:" + tok + "@github.com/" + login + "/" + name + ".git";
          const pushR = await git(dir, ["push", authUrl, "main", "--force"], 120000);
          if (pushR.err) return { ok: false, output: "推送失败：" + (pushR.stderr || pushR.stdout).replace(tok, "***") };
          const hasOrigin = (await git(dir, ["remote"])).stdout.split(/\s+/).includes("origin");
          await git(dir, hasOrigin ? ["remote", "set-url", "origin", cleanUrl] : ["remote", "add", "origin", cleanUrl]);
          return { ok: true, output: "✅ 已上传到 GitHub：" + info.html_url };
        } catch (e) { return { ok: false, output: String((e && e.message) || e).replace(tok, "***") }; }
      },
    },
  ];
}

// 自定义供应商预设：用户可添加更多模型服务地址，持久化，出现在连接页预设区。
ipcMain.handle("list-provider-presets", () => Array.isArray(store.customPresets) ? store.customPresets : []);
ipcMain.handle("add-provider-preset", (_e, p) => {
  const name = String((p && p.name) || "").trim();
  let url = String((p && p.baseUrl) || "").trim();
  if (!name || !url) return { ok: false, error: "名称和地址都要填" };
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  store.customPresets = Array.isArray(store.customPresets) ? store.customPresets : [];
  store.customPresets = [{ name, baseUrl: url, note: String((p && p.note) || "").trim() || "自定义" }, ...store.customPresets.filter((x) => x.name !== name)].slice(0, 20);
  saveStore();
  return { ok: true, presets: store.customPresets };
});
ipcMain.handle("delete-provider-preset", (_e, name) => {
  store.customPresets = (store.customPresets || []).filter((x) => x.name !== name);
  saveStore();
  return { ok: true, presets: store.customPresets };
});

ipcMain.handle("set-github-token", (_e, tok) => {
  const t = String(tok || "").trim();
  store.githubTokenEnc = t ? encKey(t) : "";
  saveStore();
  hotSwapTools(githubWriteToolDefs(), !!t); // 连了 Token 才有建仓/上传工具
  return { ok: true, saved: !!t };
});
ipcMain.handle("get-github-status", async () => {
  const tok = ghToken();
  if (!tok) return { connected: false, saved: false };
  try {
    const j = await ghApi("/user");
    return { connected: true, saved: true, login: j.login };
  } catch (e) { return { connected: false, saved: true, error: String((e && e.message) || e) }; }
});
// GitHub 界面操作：列仓库 / 新建 / 改公开私有 / 上传当前项目（都需 repo 权限 Token）。
ipcMain.handle("github-list-repos", async () => {
  if (!ghToken()) return { ok: false, error: "未连接 Token" };
  try {
    const j = await ghApi("/user/repos", { per_page: 100, sort: "updated", affiliation: "owner" });
    return { ok: true, repos: (Array.isArray(j) ? j : []).map((r) => ({ name: r.name, full: r.full_name, private: !!r.private, url: r.html_url, pushedAt: String(r.pushed_at || "").slice(0, 10) })) };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("github-create-repo", async (_e, payload) => {
  try {
    const info = await ghCreateRepo(String((payload && payload.name) || "").trim(), payload && payload.private, (payload && payload.description) || "");
    return { ok: true, url: info.html_url, name: info.name, private: !!info.private };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("github-set-visibility", async (_e, full, priv) => {
  const tok = ghToken();
  if (!tok) return { ok: false, error: "未连接 Token" };
  try {
    const r = await fetch("https://api.github.com/repos/" + full, {
      method: "PATCH",
      headers: { "User-Agent": "agent-desktop", Accept: "application/vnd.github+json", Authorization: "Bearer " + tok, "Content-Type": "application/json" },
      body: JSON.stringify({ private: !!priv }), signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) return { ok: false, error: "HTTP " + r.status };
    return { ok: true, private: !!priv };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("github-push-current", async (_e, name, priv, message) => {
  try {
    const info = await ghPushDir(currentCwd, String(name || "").trim() || path.basename(currentCwd), priv, message);
    return { ok: true, url: info.html_url };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
// 工具清单（实时）：把当前会话真实注册的全部工具（内置+GitHub+电脑操控+MCP）连同说明返回给工具中心页。
ipcMain.handle("list-tools", async () => {
  try {
    const s = await ensureSession();
    const decls = (s.registry && s.registry.declarations) || [];
    return decls.map((d) => ({ name: d.name, description: String(d.description || "") }));
  } catch (e) { logErr("main", e); return []; }
});

// ── 隔离副本（git worktree）：并行任务各拿一份独立代码，互不踩踏；完成后一键合并回主项目 ───
function gitSync(dir, args) {
  const { execFileSync } = require("child_process");
  return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
}
ipcMain.handle("list-worktrees", () => store.worktrees || []);
ipcMain.handle("create-worktree", async (_e, parentDir) => {
  try {
    const parent = String(parentDir || currentCwd);
    try { gitSync(parent, ["rev-parse", "--git-dir"]); }
    catch { return { ok: false, error: "该项目不是 git 仓库（隔离副本依赖 git worktree）" }; }
    const base = path.join(parent, ".worktrees");
    fs.mkdirSync(base, { recursive: true });
    // 把 .worktrees/ 写进 .git/info/exclude（不污染仓库文件）
    try {
      const gitDir = gitSync(parent, ["rev-parse", "--git-common-dir"]).trim();
      const excl = path.resolve(parent, gitDir, "info", "exclude");
      const cur = fs.existsSync(excl) ? fs.readFileSync(excl, "utf8") : "";
      if (!cur.includes(".worktrees/")) fs.appendFileSync(excl, "\n.worktrees/\n");
    } catch (e2) { logErr("worktree", e2); }
    let n = 1, name = "副本-1";
    while (fs.existsSync(path.join(base, name))) name = "副本-" + ++n;
    const branch = "agent/" + name + "-" + Date.now().toString(36);
    const dir = path.join(base, name);
    gitSync(parent, ["worktree", "add", "-b", branch, dir]);
    store.worktrees = Array.isArray(store.worktrees) ? store.worktrees : [];
    store.worktrees.push({ dir, parent, branch, name });
    currentCwd = dir; recordProject(dir); store.settings.lastCwd = dir; saveStore();
    sess = await buildSession(dir);
    return { ok: true, cwd: dir, model: sess.config.model, projects: store.recentProjects, worktrees: store.worktrees };
  } catch (e) { logErr("worktree", e); return { ok: false, error: String((e && e.message) || e) }; }
});
ipcMain.handle("merge-worktree", async (_e, dir) => {
  const w = (store.worktrees || []).find((x) => x.dir === dir);
  if (!w) return { ok: false, error: "这个项目不是隔离副本" };
  try {
    // 副本里未提交的改动先自动提交，防止合并时丢工作。
    try { if (gitSync(w.dir, ["status", "--porcelain"]).trim()) { gitSync(w.dir, ["add", "-A"]); gitSync(w.dir, ["commit", "-m", "副本收尾：合并前自动提交"]); } } catch (e2) { logErr("worktree", e2); }
    gitSync(w.parent, ["merge", "--no-ff", w.branch, "-m", "合并隔离副本 " + w.name]);
  } catch (e) {
    try { gitSync(w.parent, ["merge", "--abort"]); } catch (e3) { logErr("worktree", e3); }
    logErr("worktree", e);
    return { ok: false, error: "合并有冲突，已安全取消（主项目未受影响）。可先在副本里让 Agent 同步主项目最新改动，再重新合并。" };
  }
  try { gitSync(w.parent, ["worktree", "remove", "--force", w.dir]); } catch (e4) { logErr("worktree", e4); }
  try { gitSync(w.parent, ["branch", "-D", w.branch]); } catch (e5) { logErr("worktree", e5); }
  store.worktrees = store.worktrees.filter((x) => x.dir !== dir);
  store.recentProjects = (store.recentProjects || []).filter((p) => p.path !== dir);
  currentCwd = w.parent; store.settings.lastCwd = w.parent; saveStore();
  sess = await buildSession(w.parent);
  return { ok: true, cwd: w.parent, model: sess.config.model, projects: store.recentProjects, worktrees: store.worktrees };
});
ipcMain.handle("discard-worktree", async (_e, dir) => {
  const w = (store.worktrees || []).find((x) => x.dir === dir);
  if (!w) return { ok: false, error: "这个项目不是隔离副本" };
  try { gitSync(w.parent, ["worktree", "remove", "--force", w.dir]); } catch (e) { logErr("worktree", e); }
  try { gitSync(w.parent, ["branch", "-D", w.branch]); } catch (e) { logErr("worktree", e); }
  store.worktrees = store.worktrees.filter((x) => x.dir !== dir);
  store.recentProjects = (store.recentProjects || []).filter((p) => p.path !== dir);
  let switched = false;
  if (currentCwd === dir) { currentCwd = w.parent; store.settings.lastCwd = w.parent; sess = await buildSession(w.parent); switched = true; }
  saveStore();
  return { ok: true, cwd: currentCwd, projects: store.recentProjects, worktrees: store.worktrees, switched };
});

// ── 人工触发审查：用审查模型（没配则用当前模型）读工作区 diff 找问题 ───
ipcMain.handle("review-now", async () => {
  try {
    const diff = await workingDiff(currentCwd);
    if (!diff || !diff.trim()) return { ok: false, error: "当前工作区没有未提交的改动（git diff 为空）" };
    let r = null;
    if (store.settings.reviewerProfile) { try { r = await buildProfileLLM(store.settings.reviewerProfile); } catch (e2) { logErr("review", e2); } }
    if (!r) { const s = await ensureSession(); r = { llm: s.llm, name: "当前模型" }; }
    const rev = await runReview(r, "（人工触发：请审查当前工作区的全部未提交改动）", diff);
    if (rev.skipped) return { ok: false, error: "审查模型不可用：" + rev.text };
    return { ok: true, pass: rev.pass, text: rev.text, by: r.name };
  } catch (e) { logErr("review", e); return { ok: false, error: String((e && e.message) || e) }; }
});
// 测试审查模型连接：给审查档案发一个真实的最小请求，当场返回成功/确切错误/耗时，让用户能亲眼看到 DeepSeek 到底接没接上。
ipcMain.handle("test-reviewer", async () => {
  if (!store.settings.reviewerProfile) return { ok: false, error: "还没选审查模型（连接页 → 模型模式里选一个 API 连接）" };
  let r = null;
  try { r = await buildProfileLLM(store.settings.reviewerProfile); } catch (e) { return { ok: false, error: "构建连接失败：" + String((e && e.message) || e) }; }
  if (!r) return { ok: false, error: "审查档案不存在或缺地址" };
  const t0 = Date.now();
  try {
    const resp = await r.llm.generate([{ role: "user", parts: [{ text: "只回复两个字：在线" }] }], [], "你是连接测试。只回复：在线");
    const reply = (resp.candidates?.[0]?.content?.parts || []).map((p) => (typeof p.text === "string" ? p.text : "")).join("").trim();
    return { ok: true, name: r.name, model: r.model, ms: Date.now() - t0, reply: reply.slice(0, 40) };
  } catch (e) {
    const m = String((e && e.message) || e);
    const kind = /governor|429|rate|concurren/i.test(m) ? "限流（并发/RPM 超了，稍等或降低频率；已自动重试仍失败说明限得较狠）"
      : /invalid|401.*key|Authentication Fails,/i.test(m) ? "密钥无效（到连接页重新填 Key）"
      : /model|not exist|not found|404/i.test(m) ? "模型名不对（改模型选官方支持的，如 deepseek-chat / deepseek-reasoner）"
      : /timeout|ETIMEDOUT|ENOTFOUND|fetch failed|network/i.test(m) ? "网络不通（检查地址/代理）" : "其它错误";
    return { ok: false, error: m, kind, ms: Date.now() - t0 };
  }
});
ipcMain.handle("switch-conn-profile", async (_e, id) => {
  const p = (store.connProfiles || []).find((x) => x.id === id);
  if (!p) return { ok: false };
  store.settings.baseUrl = p.baseUrl || "";
  if (p.model) store.settings.model = p.model;
  setApiKey(decKey(p.keyEnc));           // 把档案密钥设为当前密钥
  store.settings.contextWindow = 0;      // 换服务后重新自动检测上下文窗口
  snapshotProjectConn(currentCwd);       // 记成「本项目专属模型」——换项目/别项目跑任务时互不串
  saveStore();
  sess = await buildSession(currentCwd);
  // 测试连接
  const base = (sess.config.baseUrl || "").replace(/\/$/, "");
  const isLocal = /127\.0\.0\.1|localhost|0\.0\.0\.0/.test(base);
  let connected = false, modelCount = 0;
  try {
    const headers = {}; if (sess.config.apiKey) headers.authorization = "Bearer " + sess.config.apiKey;
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(base + "/models", { headers, signal: ctrl.signal }); clearTimeout(to);
    if (r.ok) {
      connected = true; const j = await r.json();
      const list = ((j.data || j.models || []) || []).map((m) => (m && (m.id || m.name)) || "").filter(Boolean);
      modelCount = list.length;
      // 本地连接自愈：档案里存的模型服务器根本没有（如 omlx 存了 mimo-v2.5-pro 但本地跑的是别的）→ 用服务器真实模型并回写档案，
      // 避免一直显示错的模型名、也避免用不存在的模型名发请求。只对本地做（本地 /models 可靠反映实际加载的模型）。
      if (isLocal && list.length && (!store.settings.model || !list.includes(store.settings.model))) {
        store.settings.model = list[0]; if (p) p.model = list[0];
        snapshotProjectConn(currentCwd); saveStore();
        sess = await buildSession(currentCwd);
      }
    }
  } catch (e2) { logErr("main", e2); }
  return { ok: true, connected, modelCount, baseUrl: sess.config.baseUrl, model: sess.config.model, profiles: profilesForUi() };
});

// ── 双模型（本地主力 + API 审查/接手）─────────────────────────
// 用某个连接档案的配置构建纯文本 LLM（审查用，不带工具）。
async function buildProfileLLM(profileId) {
  const prof = (store.connProfiles || []).find((p) => p.id === profileId);
  if (!prof || !prof.baseUrl) return null;
  const c = await loadCore();
  const base = effectiveConfig(c.config.loadConfig());
  const cfg = Object.assign({}, base, { baseUrl: prof.baseUrl, apiKey: decKey(prof.keyEnc), model: prof.model || base.model });
  // 名字带上具体模型（如 deepseek·deepseek-v4-pro），审查/接手的每条提示都能看清用的是哪个模型。
  return { llm: new c.llm.LLM(cfg), model: cfg.model, name: prof.name + "·" + String(cfg.model || "").replace(/^.*\//, "") };
}
// 供自动记忆「归并整理」用的强模型（关键把关模型）。没配就返回 null → 不整理，绝不让本地弱模型乱动记忆。
async function strongLLMForMemory() {
  try { const r = await buildProfileLLM(store.settings.reviewerProfile); return (r && r.llm) || null; } catch (e) { logErr("strongLLMForMemory", e); return null; }
}
// 用某个连接档案构建一个完整、隔离的会话（API 接手修复用）；用完即弃，不动全局 sess。
async function buildEphemeralSession(profileId, cwd) {
  const prof = (store.connProfiles || []).find((p) => p.id === profileId);
  if (!prof || !prof.baseUrl) return null;
  const c = await loadCore();
  const base = effectiveConfig(c.config.loadConfig());
  const config = Object.assign({}, base, { baseUrl: prof.baseUrl, apiKey: decKey(prof.keyEnc), model: prof.model || base.model });
  const llm = new c.llm.LLM(config);
  const project = await c.project.loadProjectConfig(cwd);
  const pc = project ? project.content : undefined;
  const memory = await c.memory.loadMergedMemory(memoryFileFor(cwd));
  const agentDefs = await loadAgentDefs(cwd);
  const ctxWin = await effectiveContextWindow(config);
  const ctx = c.runtime.buildToolContext(llm, cwd, pc, agentDefs, { contextWindow: ctxWin, contextBudget: store.settings.contextBudget || 300000 });
  const sbProfile2 = sandboxProfileFor(c, cwd);
  ctx.shell = new c.shell.ShellSession(cwd, sbProfile2);
  ctx.background = new c.background.BackgroundManager(sbProfile2);
  ctx.confineWrites = store.settings.confineWrites !== false;
  const registry = new c.registry.ToolRegistry(ctx);
  for (const t of browserToolDefs()) { try { registry.register(t); } catch (e2) { logErr("main", e2); } }
  for (const t of githubToolDefs()) { try { registry.register(t); } catch (e2) { logErr("main", e2); } }
  if (store.githubTokenEnc) { for (const t of githubWriteToolDefs()) { try { registry.register(t); } catch (e2) { logErr("main", e2); } } }
  const dm = store.settings.delegateMode || "proactive"; // 委派分级与主会话一致
  if (dm === "off") { try { registry.unregister("delegate"); registry.unregister("delegateMany"); } catch (e2) { logErr("main", e2); } }
  const subAgents = dm === "off" ? [] : agentDefs.map((d) => ({ name: d.name, description: d.description }));
  const perms = await c.permissions.loadPermissions(cwd);
  // loopGuard:false —— 卡死/打转/空转检测只用来逮「弱的本地模型」好让强模型接手；接手的强模型是最后一道防线，不再套这套限制（它「重复」多半是在正经迭代，且卡了没人接手），只留 maxLoops 兜底。
  const agent = new c.agent.Agent(llm, registry, { cwd, memory, projectConfig: pc, userSystemPrompt: composeUserPrompt(), subAgents, delegatePolicy: dm === "explicit" ? "explicit" : "proactive", checkPermission: (t, a) => perms.check(t, a), maxLoops: store.settings.maxLoops || 200, contextBudget: store.settings.contextBudget || 300000, contextWindow: ctxWin, verifyLoop: true, mutatingTools: CONTROL_TOOLS, loopGuard: false });
  agent.setConfirm(decideApproval);
  return { agent, ctx, config };
}
// API 接手：用审查档案开一个隔离会话独立完成任务，用完即弃。
// 主会话（本地模型）不受影响 —— 接手结束后下一条消息天然回到本地，无需手动切换。
// 返回真实结果：{ ok, error? }。接手模型自己出错（密钥失效/断网）必须如实上报，不许谎报完成。
async function apiTakeover(profileId, cwd, task, signal, emit) {
  const eph = await buildEphemeralSession(profileId, cwd);
  if (!eph) return { ok: false, error: "审查档案不可用" };
  let fin = null;
  try {
    for await (const ev of eph.agent.run(task, signal)) {
      if (ev && ev.type === "finish") fin = ev;
      emit(Object.assign({}, ev));
    }
  } finally {
    try { eph.ctx.shell && eph.ctx.shell.kill(); eph.ctx.background && eph.ctx.background.stopAll(); } catch (e4) { logErr("main", e4); }
  }
  if (fin && fin.reason === "error") return { ok: false, error: fin.error || "模型调用失败" };
  if (fin && fin.reason === "stuck") return { ok: false, error: "接手模型也陷入了循环" };
  return { ok: true };
}
// 取工作区改动的 diff（git 优先，限长），供审查模型评估。
function workingDiff(cwd) {
  const { execFile } = require("child_process");
  return new Promise((resolve) => {
    execFile("git", ["-C", cwd, "diff", "--no-color"], { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      let d = String(stdout || "");
      execFile("git", ["-C", cwd, "diff", "--cached", "--no-color"], { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (e2, staged) => {
        d = (d + "\n" + String(staged || "")).trim();
        resolve(d.length > 12000 ? d.slice(0, 12000) + "\n…(diff 过长已截断)" : d);
      });
    });
  });
}
// 「本轮改动」diff：未提交（工作区+暂存）+ 运行期间已提交的部分（sinceRef..HEAD）。
// 关键：自动开发每做完一项就 git commit，只看未提交 diff 会拿到空白 → 审查/精修等于没接入。带上 sinceRef 才能看到真实改动。
function runDiff(cwd, sinceRef) {
  return new Promise((resolve) => {
    Promise.resolve(workingDiff(cwd)).then((uncommitted) => {
      if (!sinceRef) { resolve(uncommitted); return; }
      require("child_process").execFile("git", ["-C", cwd, "diff", "--no-color", sinceRef + "..HEAD"], { timeout: 8000, maxBuffer: 4 * 1024 * 1024 }, (e, committed) => {
        let d = [String(committed || ""), String(uncommitted || "")].filter((x) => x.trim()).join("\n").trim();
        resolve(d.length > 12000 ? d.slice(0, 12000) + "\n…(diff 过长已截断)" : d);
      });
    });
  });
}
const REVIEW_SYSTEM = [
  "你是资深代码审查员 + 产品设计把关人。下面给你「用户原始需求」、可选的「项目蓝图（设计规范）」和本次改动的 git diff。",
  "从三个维度找「必须修」的问题：",
  "A. 正确性：bug、逻辑错误、遗漏的需求、明显的安全/边界隐患。",
  "B. 品质（尤其是 UI/前端改动）：是否偏离项目蓝图的设计规范；是否明显粗糙、平庸、偷工减料（如无间距层次、无 hover/focus/loading/空状态、不响应式、配色随意、直接堆默认样式）。做出来要“高级、精致”，不是“能跑就行”。",
  "C. 简洁（删繁就简）：有没有过度设计、多余的抽象/依赖/配置、复制粘贴的重复代码、没用到的代码或文件、为不存在的需求提前造的轮子？能删就删——臃肿、过度工程也算「必须修」，用最少的代码达成目标。",
  "拿捏分寸：只列真正影响正确性、明显拉低成品档次、或明显冗余的问题，不要吹毛求疵、不纠结无关紧要的个人偏好。",
  "如果改动正确、品质达标、且没有明显冗余，只回复一个词：PASS。",
  "否则用简短中文编号列表列出「必须修」的问题，每条一句话、指明位置，标注属于 A 正确性 / B 品质 / C 简洁。不要客套、不要给完整代码。",
].join("\n");
// API 定「项目蓝图」（架构 + 设计系统）：强模型定方向和审美标准，本地全程照做。每个项目只定一次并存盘复用（省调用、防限流、保证一致）。
const BLUEPRINT_SYSTEM = [
  "你是资深技术负责人 + 产品设计师。下面是这个项目的开发任务和现状。请输出一份【项目蓝图】，作为整个项目的最高准则，供另一个（能力较弱的）模型全程照着写代码。",
  "【先质疑、再简化（最重要）】动手定架构前，先质疑需求本身：哪些是真正必要的、哪些是想当然堆上去的？能砍就砍、能合并就合并，用尽量少的模块/依赖/代码达成目标——宁可少做也别过度设计。把删剩下的、真正必要的东西，才写进下面的架构。",
  "必须包含两大块：",
  "【一、技术架构】1) 技术/框架选型（已有项目则沿用）；2) 目录与模块划分、各自职责；3) 关键实现要点与常见坑（如 .ts 里不能写 JSX 要用 .tsx、状态管理、鉴权流程等）；4) 每步如何验证。",
  "【二、设计系统（决定成品档次，必须给出可直接抄的具体值，不许只给“方向”）】5) 视觉风格定位（一句话，如“现代科技感、留白克制、参考 Linear/Vercel”）；6) 设计令牌（写死具体值）：完整色板（主色/辅色/背景层次/文字层级/语义色的十六进制色值；明暗两套）、字号阶梯（如 12/13.5/15/18/24/32）与字重、间距尺度（如 4/8/12/16/24/32）、圆角分级、阴影分级；严禁默认浏览器蓝、severe 禁止 Bootstrap 默认风、禁止五颜六色乱堆；7) 组件规范（按钮/输入框/卡片/弹窗的统一样式，含 hover/active/disabled 三态）；8) 动效规范（过渡时长/缓动，克制、统一）。",
  "【三、体验完整性清单（工业级底线，逐条列出、后续会变成开发计划里必须完成的项）】页面必须覆盖：空状态（无数据时的引导，不是白屏）、加载态（骨架屏或 loading）、错误态（出错提示+重试）、移动端响应式（≥1 个断点真实可用）、键盘可达（focus 可见）、所有交互有即时反馈。按本项目实际列出具体要做的条目。",
  "要求：给规范与具体值，不要写完整代码（可给关键类名/结构示意）；用清晰中文编号；宁可写足也别含糊——这份蓝图直接决定成品是“能用”还是“高级”。",
].join("\n");
// 生成项目蓝图（失败抛错，由上层决定重试/提示）。
async function runBlueprint(planner, task, projectCtx) {
  const contents = [{ role: "user", parts: [{ text: "【项目任务】\n" + task + (projectCtx ? "\n\n【当前项目现状】\n" + projectCtx : "") }] }];
  const resp = await planner.llm.generate(contents, [], BLUEPRINT_SYSTEM);
  return (resp.candidates?.[0]?.content?.parts || []).map((p) => (typeof p.text === "string" ? p.text : "")).join("").trim();
}
// ── 视觉走查：离屏打开项目页面截图（桌面+移动两档），发给「能看图」的审查模型当设计评审 ──
// 让审查员从「只读 diff 的瞎子」变成真的看见成品长什么样——质感问题（间距乱/层级平/默认蓝/无反馈）只有看图才抓得住。
async function captureProjectShots(cwd) {
  const entry = path.join(cwd, "index.html");
  if (!fs.existsSync(entry)) return null; // V1 只支持根目录 index.html 的网页项目；其他类型先跳过
  const { BrowserWindow: BW } = require("electron");
  const win2 = new BW({ show: false, width: 1280, height: 800, webPreferences: { offscreen: true, sandbox: true } });
  try {
    const load = () => new Promise((res, rej) => {
      const to = setTimeout(() => rej(new Error("页面加载超时")), 15000);
      win2.webContents.once("did-finish-load", () => { clearTimeout(to); setTimeout(res, 1200); }); // 多等 1.2s 让字体/动画就位
      win2.loadFile(entry).catch((e) => { clearTimeout(to); rej(e); });
    });
    await load();
    const shots = [];
    const snap = async () => (await win2.webContents.capturePage()).toPNG().toString("base64");
    shots.push({ label: "桌面 1280 宽", data: await snap() });
    win2.setSize(390, 844); await new Promise((r) => setTimeout(r, 900)); // 移动断点重排
    shots.push({ label: "移动 390 宽", data: await snap() });
    return shots;
  } finally { try { win2.destroy(); } catch (e2) { logErr("visual", e2); } }
}
const VISUAL_REVIEW_SYSTEM = [
  "你是资深产品设计评审。给你一个项目的界面截图（桌面宽度 + 移动宽度），对照工业级标准挑【必须修】的问题：",
  "视觉层级是否清晰、间距是否成体系（而非忽大忽小）、配色是否统一克制（默认浏览器蓝/Bootstrap 默认风=直接不合格）、字号层级、组件质感（按钮/输入框/卡片是否精致统一）、留白、移动端是否真实可用（溢出/挤压/字太小）、空态与加载态是否可见。",
  "输出要求：每行一个问题，格式「位置：问题 → 具体怎么改（给具体值，如色值/px）」；只挑真问题，最多 8 条，按严重度排序；整体已达工业级水准则只输出 PASS。",
].join("\n");
ipcMain.handle("ad-visual-review", async (_e, dir) => {
  try {
    const cwd = dir && fs.existsSync(String(dir)) ? String(dir) : currentCwd; // 走查 autodev 自己的项目目录（可能在后台跑）
    // 看图专项优先用「视觉走查模型」（如 MiMo 全模态）；没单独配则回退把关模型——把关可以是 DeepSeek 管动脑，看图归看图。
    const visionId = store.settings.visionProfile || store.settings.reviewerProfile;
    if (!visionId) return { ok: false, skipped: true, reason: "没配视觉走查/审查模型" };
    const shots = await captureProjectShots(cwd);
    if (!shots) return { ok: false, skipped: true, reason: "项目根目录没有 index.html（非静态网页项目），视觉走查跳过" };
    const r = await buildProfileLLM(visionId);
    if (!r) return { ok: false, skipped: true, reason: "视觉走查模型连接不可用" };
    const parts = [{ text: "项目《" + (path.basename(cwd) || "当前项目") + "》的界面截图，请按标准评审：" }];
    for (const s of shots) { parts.push({ text: "【" + s.label + "】" }); parts.push({ inlineData: { mimeType: "image/png", data: s.data } }); }
    let resp;
    try { resp = await r.llm.generate([{ role: "user", parts }], [], VISUAL_REVIEW_SYSTEM); }
    catch (e2) { return { ok: false, skipped: true, reason: "审查模型不支持看图或调用失败：" + String((e2 && e2.message) || e2).slice(0, 120) }; }
    const text = (resp.candidates?.[0]?.content?.parts || []).map((p) => (typeof p.text === "string" ? p.text : "")).join("").trim();
    const pass = /^pass\b/i.test(text) || text === "PASS" || text.length === 0;
    return { ok: true, pass, text, by: r.name };
  } catch (e) { logErr("visualReview", e); return { ok: false, skipped: true, reason: String((e && e.message) || e).slice(0, 160) }; }
});
function blueprintPath(cwd) { return path.join(cwd, "docs", "项目蓝图.md"); } // 可见文件（和需求书/开发计划并列），用户能直接看
function oldBlueprintPath(cwd) { return path.join(cwd, "docs", ".mofan-blueprint.md"); } // 旧的隐藏文件（兼容读取+迁移）
function readBlueprint(cwd) {
  try { return fs.readFileSync(blueprintPath(cwd), "utf8"); } catch (e) { /* 没有新文件，试旧的 */ }
  try {
    const old = fs.readFileSync(oldBlueprintPath(cwd), "utf8"); // 旧隐藏文件 → 顺手迁移成可见文件
    try { fs.mkdirSync(path.dirname(blueprintPath(cwd)), { recursive: true }); fs.writeFileSync(blueprintPath(cwd), old, "utf8"); fs.unlinkSync(oldBlueprintPath(cwd)); } catch (e2) { logErr("plan", e2); }
    return old;
  } catch (e) { return ""; }
}
function saveBlueprint(cwd, text) { try { fs.mkdirSync(path.dirname(blueprintPath(cwd)), { recursive: true }); fs.writeFileSync(blueprintPath(cwd), text, "utf8"); } catch (e) { logErr("plan", e); } }
// 取项目现状摘要（目录树前若干行 + 有无 package.json 等），给定方案当上下文。
function projectSnapshot(cwd) {
  const { execFileSync } = require("child_process");
  try {
    const files = execFileSync("git", ["-C", cwd, "ls-files"], { encoding: "utf8", timeout: 5000 }).split("\n").filter(Boolean);
    if (files.length) return "已有文件（" + files.length + " 个，节选）：\n" + files.slice(0, 60).join("\n");
  } catch (e) { logErr("plan", e); }
  try {
    const ls = execFileSync("ls", ["-1", cwd], { encoding: "utf8", timeout: 5000 }).split("\n").filter(Boolean);
    return ls.length ? "目录内容：\n" + ls.slice(0, 40).join("\n") : "空项目（全新目录）";
  } catch { return ""; }
}
// 跑一轮审查：返回 { pass, text }。带上项目蓝图，让审查也按设计规范把关品质。
async function runReview(reviewer, userReq, diff, blueprint) {
  if (!diff || !diff.trim()) return { pass: true, text: "（无代码改动，跳过审查）" };
  const bp = blueprint && blueprint.trim() ? "【项目蓝图（设计规范，按此把关品质）】\n" + blueprint.slice(0, 4000) + "\n\n" : "";
  const contents = [{ role: "user", parts: [{ text: "【用户原始需求】\n" + userReq + "\n\n" + bp + "【本次改动 diff】\n" + diff }] }];
  try {
    const resp = await reviewer.llm.generate(contents, [], REVIEW_SYSTEM);
    const text = (resp.candidates?.[0]?.content?.parts || []).map((p) => (typeof p.text === "string" ? p.text : "")).join("").trim();
    const pass = /^pass\b/i.test(text) || text === "PASS" || text.length === 0;
    return { pass, text };
  } catch (e) { logErr("review", e); return { pass: true, skipped: true, text: String((e && e.message) || e) }; }
}
ipcMain.handle("get-model-mode", () => {
  const curModel = sess ? sess.config.model : (store.settings.model || "");
  return {
    mode: modelModeFor(currentCwd), // 当前项目自己的自动模式
    reviewerProfile: store.settings.reviewerProfile || "",
    reviewCycles: store.settings.reviewCycles || 2,
    autoEscalate: store.settings.autoEscalate !== false,
    autoPlan: store.settings.autoPlan !== false,
    apiPolishUi: !!store.settings.apiPolishUi,
    profiles: profilesForUi(),
    reasoningEffort: (store.reasoningByModel && store.reasoningByModel[curModel]) || "", // 当前模型自己的推理级别
    reasoningModel: curModel,
    visionProfile: store.settings.visionProfile || "", // 视觉走查专用模型（看截图评审 UI）；空=回退用把关模型
  };
});
ipcMain.handle("set-model-mode", (_e, patch) => {
  // 自动模式只写「当前项目」的格子（不再写全局），别的项目（含正在跑自动开发的）不受影响。
  if (patch && "mode" in patch) { store.projectModelMode = store.projectModelMode || {}; store.projectModelMode[currentCwd] = patch.mode === "auto" ? "auto" : "single"; }
  if (patch && "reviewerProfile" in patch) store.settings.reviewerProfile = String(patch.reviewerProfile || "");
  if (patch && "visionProfile" in patch) store.settings.visionProfile = String(patch.visionProfile || "");
  if (patch && "reviewCycles" in patch) { const n = parseInt(patch.reviewCycles, 10); store.settings.reviewCycles = Number.isFinite(n) && n > 0 ? Math.min(5, n) : 2; }
  if (patch && "autoEscalate" in patch) store.settings.autoEscalate = !!patch.autoEscalate;
  if (patch && "autoPlan" in patch) store.settings.autoPlan = !!patch.autoPlan;
  if (patch && "apiPolishUi" in patch) store.settings.apiPolishUi = !!patch.apiPolishUi;
  saveStore();
  return { ok: true, mode: modelModeFor(currentCwd) };
});

// 语音输入：把录音发到当前连接的 /audio/transcriptions（OpenAI Whisper 兼容）转成文字。
// 转写模型名可在设置里改（transcribeModel，默认 whisper-1）；地址/密钥用当前连接。服务不支持时给清晰报错。
// 聊天式转写兜底：服务没有 /audio/transcriptions（如 MiMo 全模态）时，把录音作为音频消息发给当前模型逐字转写。
// 先试 audio_url（MiMo/GLM 风格，与已支持的 video_url 同款 data URL），不行再试 input_audio（OpenAI 官方风格）。
async function chatTranscribeFallback(base, headers, model, mime, b64) {
  const sys = "你是语音转写引擎。把音频内容逐字转写成文本，只输出转写结果本身：不要解释、不要引号、不要任何多余内容；听不清的部分用（听不清）标注。";
  const mk = (audioBlock) => ({ model, stream: false, messages: [{ role: "system", content: sys }, { role: "user", content: [{ type: "text", text: "请逐字转写这段音频：" }, audioBlock] }] });
  const tryOnce = async (body) => {
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 60000);
    try {
      const r = await fetch(base + "/chat/completions", { method: "POST", headers: Object.assign({ "content-type": "application/json" }, headers), body: JSON.stringify(body), signal: ctrl.signal });
      const t = await r.text();
      if (!r.ok) return { ok: false, error: "HTTP " + r.status + (t ? "：" + t.slice(0, 100) : "") };
      const j = JSON.parse(t);
      const out = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      const s = typeof out === "string" ? out.trim() : "";
      return s ? { ok: true, text: s } : { ok: false, error: "空结果" };
    } catch (e) { return { ok: false, error: String((e && e.message) || e).slice(0, 100) }; }
    finally { clearTimeout(to); }
  };
  const r1 = await tryOnce(mk({ type: "audio_url", audio_url: { url: "data:" + mime + ";base64," + b64 } }));
  if (r1.ok) return r1;
  const fmt = /wav/.test(mime) ? "wav" : /mp4|m4a/.test(mime) ? "mp4" : /mpeg|mp3/.test(mime) ? "mp3" : "webm";
  const r2 = await tryOnce(mk({ type: "input_audio", input_audio: { data: b64, format: fmt } }));
  return r2.ok ? r2 : { ok: false, error: "audio_url：" + r1.error + "；input_audio：" + r2.error };
}
ipcMain.handle("transcribe-audio", async (_e, payload) => {
  try {
    const c = await loadCore();
    const cfg = effectiveConfig(c.config.loadConfig(), currentCwd);
    const base = (cfg.baseUrl || "").replace(/\/+$/, "");
    if (!base) return { ok: false, error: "还没配置模型服务地址（去 设置 → 连接）" };
    const b64 = String((payload && payload.base64) || "");
    if (!b64) return { ok: false, error: "没有录到音频" };
    const buf = Buffer.from(b64, "base64");
    const mime = (payload && payload.mime) || "audio/webm";
    const ext = /wav/.test(mime) ? "wav" : /mp4|m4a/.test(mime) ? "m4a" : /mpeg|mp3/.test(mime) ? "mp3" : "webm";
    const form = new FormData();
    form.append("file", new Blob([buf], { type: mime }), "audio." + ext);
    form.append("model", store.settings.transcribeModel || "whisper-1");
    const headers = {};
    if (cfg.apiKey) headers.Authorization = "Bearer " + cfg.apiKey;
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 60000);
    let res;
    try { res = await fetch(base + "/audio/transcriptions", { method: "POST", headers, body: form, signal: ctrl.signal }); }
    finally { clearTimeout(to); }
    if (!res.ok) {
      // 转写接口不可用（MiMo 等全模态服务常无此端点）→ 兜底：把录音作为音频消息直接发给当前模型逐字转写。
      const chat = await chatTranscribeFallback(base, headers, cfg.model, mime, b64);
      if (chat.ok) return chat;
      const t = await res.text().catch(() => "");
      const hint = res.status === 404 ? "（当前服务无转写接口，聊天式音频转写也没成功——模型可能不支持音频输入）" : "";
      return { ok: false, error: "转写服务返回 " + res.status + hint + "；兜底失败：" + chat.error + (t ? "；原始：" + t.slice(0, 80) : "") };
    }
    const j = await res.json().catch(() => ({}));
    return { ok: true, text: String(j.text || "").trim() };
  } catch (e) { logErr("transcribe", e); return { ok: false, error: String((e && e.message) || e) }; }
});

// ── 全自动开发（autodev）：模板 / 需求访谈出题 / 一键建项目 ─────
ipcMain.handle("autodev-meta", () => {
  try { return require("./autodev.js").TEMPLATES; } catch (e) { logErr("autodev", e); return []; }
});
ipcMain.handle("autodev-questions", async (_e, payload) => {
  const ad = require("./autodev.js");
  const idea = String((payload && payload.idea) || "").trim();
  const tpl = ad.TEMPLATES.find((t) => t.id === ((payload && payload.type) || "auto"));
  if (!idea) return { ok: false, error: "需求为空", questions: ad.FALLBACK_QUESTIONS };
  const contents = [{ role: "user", parts: [{ text: "【项目类型】" + ((tpl && tpl.label) || "未指定") + "\n【用户的想法】\n" + idea }] }];
  const gen = async (llm) => {
    const resp = await llm.generate(contents, [], ad.INTERVIEW_SYSTEM);
    const text = (resp.candidates?.[0]?.content?.parts || []).map((p) => (typeof p.text === "string" ? p.text : "")).join("");
    const m = text.match(/\[[\s\S]*\]/);
    const arr = JSON.parse(m ? m[0] : text);
    const qs = (Array.isArray(arr) ? arr : [])
      .map((x) => ({ q: String((x && (x.q || x.question)) || "").trim(), hint: String((x && x.hint) || "").trim() }))
      .filter((x) => x.q).slice(0, 10);
    if (!qs.length) throw new Error("出题结果解析失败");
    return qs;
  };
  // 出题优先用审查档案的强模型（token 极少，但问题质量定项目方向）；它挂了退回当前模型；再挂才用通用题兜底。
  if (modelModeFor(currentCwd) === "auto" && store.settings.reviewerProfile) {
    try {
      const r = await buildProfileLLM(store.settings.reviewerProfile);
      if (r) return { ok: true, questions: await gen(r.llm), by: r.name };
    } catch (e) { logErr("autodev", e); }
  }
  try {
    const s = await ensureSession();
    return { ok: true, questions: await gen(s.llm), by: "" };
  } catch (e) {
    logErr("autodev", e);
    return { ok: true, questions: ad.FALLBACK_QUESTIONS, by: "", fallback: true };
  }
});
ipcMain.handle("create-project-dir", async (_e, name) => {
  try {
    const safe = String(name || "新项目").trim().replace(/[\/\\:*?"<>|.]/g, "-").slice(0, 40) || "新项目";
    const base = path.join(app.getPath("documents"), "Agent项目");
    fs.mkdirSync(base, { recursive: true });
    let dir = path.join(base, safe), n = 2;
    while (fs.existsSync(dir)) dir = path.join(base, safe + "-" + n++);
    fs.mkdirSync(dir);
    currentCwd = dir; recordProject(dir); store.settings.lastCwd = dir; saveStore();
    sess = await buildSession(dir);
    return { cwd: dir, model: sess.config.model, projects: store.recentProjects };
  } catch (e) { logErr("autodev", e); return null; }
});

ipcMain.handle("set-model", async (_e, model) => {
  if (!model) return null;
  store.settings.model = model; snapshotProjectConn(currentCwd); saveStore();
  sess = await buildSession(currentCwd);
  return { model: sess.config.model };
});
// 推理级别（reasoning_effort）：按【当前模型】各记一份（不同模型各设各的，不共用一个全局默认）。
// 空=不指定用模型默认；low/medium/high=让模型按需深浅思考。重建会话让新 LLM 生效。
ipcMain.handle("set-reasoning", async (_e, level) => {
  const v = ["minimal", "low", "medium", "high"].includes(String(level)) ? String(level) : "";
  const model = effectiveConfig(sess ? sess.config : { model: store.settings.model }, currentCwd).model;
  store.reasoningByModel = store.reasoningByModel || {};
  if (v) store.reasoningByModel[model] = v; else delete store.reasoningByModel[model];
  saveStore();
  if (!sessInUse(sess)) sess = await buildSession(currentCwd); // 有任务在跑就不动，下次会话自动带上
  return { ok: true, level: v, model };
});

// 若消息以 /<技能名> 开头，或显式带 skill 字段，则注入对应技能的专家指令。
async function applySkill(prompt, explicitSkill) {
  const c = await loadCore();
  const dirs = [SKILLS_DIR, path.join(currentCwd, "skills")];
  let name = explicitSkill, extra = prompt;
  if (!name) {
    const m = /^\/([A-Za-z0-9][\w-]*)\s*([\s\S]*)$/.exec(prompt.trim());
    if (m) { name = m[1]; extra = m[2]; }
  }
  if (!name) return prompt;
  try {
    const skills = await c.skills.loadSkillsFrom(dirs);
    const sk = c.skills.findSkill(skills, name);
    if (sk) return c.skills.buildSkillInput(sk, extra);
  } catch (e2) { logErr("main", e2); }
  return prompt;
}

// ── 定时任务调度器 ───────────────────────────────────────
function computeNextRun(sched, fromMs) {
  const from = fromMs || Date.now();
  if (!sched) return from + 3600000;
  if (sched.type === "interval") return from + Math.max(1, Number(sched.minutes) || 60) * 60000;
  if (sched.type === "once") { const t = new Date(sched.at).getTime(); return Number.isFinite(t) ? t : from + 60000; }
  if (sched.type === "daily") {
    const [h, m] = String(sched.time || "09:00").split(":").map(Number);
    const d = new Date(from); d.setHours(h || 0, m || 0, 0, 0);
    if (d.getTime() <= from) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  return from + 3600000;
}

let schedRunning = false;
async function runScheduledTask(task) {
  if (schedRunning) return;
  schedRunning = true;
  const startedAt = Date.now();
  win?.webContents.send("scheduled-status", { id: task.id, running: true });
  try {
    const c = await loadCore();
    const config = effectiveConfig(c.config.loadConfig());
    const llm = new c.llm.LLM(config);
    const cwd = task.cwd || currentCwd;
    const project = await c.project.loadProjectConfig(cwd);
    const memory = await c.memory.loadMergedMemory(memoryFileFor(cwd));
    const pc = project ? project.content : undefined;
    const ctx = c.runtime.buildToolContext(llm, cwd, pc);
    const registry = new c.registry.ToolRegistry(ctx);
    // 无人值守：自动放行（用户创建定时任务时已知悉）。
    const agent = new c.agent.Agent(llm, registry, { cwd, memory, projectConfig: pc, goal: store.goals[cwd] || "", autoApprove: true, maxLoops: 200, contextBudget: store.settings.contextBudget || 300000, contextWindow: await effectiveContextWindow(config), autoMemory: c.autoMemory.createAutoMemory(llm, true, () => memoryFileFor(cwd), strongLLMForMemory) });
    let finalText = "", sawDelta = false;
    for await (const ev of agent.run(task.prompt, new AbortController().signal)) {
      if (ev.type === "text_delta") { sawDelta = true; finalText += ev.text; }
      else if (ev.type === "text" && !sawDelta) finalText = ev.text;
    }
    const id = c.session.newSessionId();
    await c.session.saveSession(cwd, id, agent.exportHistory(), "⏰ " + task.prompt.slice(0, 28), agent.archivedHistory);
    task.lastRun = startedAt; task.lastResult = (finalText || "已完成").replace(/\s+/g, " ").trim().slice(0, 200); task.lastSessionId = id;
  } catch (err) {
    task.lastRun = startedAt; task.lastResult = "出错：" + String((err && err.message) || err);
  } finally {
    schedRunning = false;
    if (task.schedule && task.schedule.type === "once") task.enabled = false;
    else if (task.enabled) task.nextRun = computeNextRun(task.schedule, Date.now());
    saveStore();
    win?.webContents.send("scheduled-status", { id: task.id, running: false });
    win?.webContents.send("scheduled-ran", { id: task.id, result: task.lastResult });
    try { if (Notification.isSupported()) new Notification({ title: "定时任务已完成", body: task.prompt.slice(0, 60) }).show(); } catch (e2) { logErr("main", e2); }
  }
}

function startScheduler() {
  const now = Date.now();
  for (const t of store.scheduled) {
    if (t.enabled && (!t.nextRun || t.nextRun < now - 60000)) t.nextRun = computeNextRun(t.schedule, now);
  }
  saveStore();
  setInterval(() => {
    const now2 = Date.now();
    if (schedRunning) return;
    const due = store.scheduled.find((t) => t.enabled && t.nextRun && t.nextRun <= now2);
    if (due) runScheduledTask(due);
  }, 20000);
}

ipcMain.handle("list-scheduled", async () => store.scheduled);
ipcMain.handle("save-scheduled", async (_e, task) => {
  const t = Object.assign({}, task);
  if (!t.id) t.id = "sch-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (!t.createdAt) t.createdAt = Date.now();
  if (t.enabled == null) t.enabled = true;
  if (!t.cwd) t.cwd = currentCwd;
  t.nextRun = t.enabled ? computeNextRun(t.schedule, Date.now()) : null;
  const i = store.scheduled.findIndex((x) => x.id === t.id);
  if (i >= 0) store.scheduled[i] = Object.assign(store.scheduled[i], t); else store.scheduled.push(t);
  saveStore();
  return store.scheduled;
});
ipcMain.handle("delete-scheduled", async (_e, id) => { store.scheduled = store.scheduled.filter((t) => t.id !== id); saveStore(); return store.scheduled; });
ipcMain.handle("run-scheduled-now", async (_e, id) => { const t = store.scheduled.find((x) => x.id === id); if (t) runScheduledTask(t); return true; });

// 读图片/视频文件为 base64（拖入窗口时用）。图片 8MB、视频 36MB 上限（对齐请求体限制，防内存爆炸）。
ipcMain.handle("read-image-base64", async (_e, p) => {
  try {
    const abs = String(p || "");
    const ext = path.extname(abs).toLowerCase();
    const imgMime = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" }[ext];
    const vidMime = { ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mkv": "video/x-matroska", ".avi": "video/x-msvideo", ".m4v": "video/mp4" }[ext];
    const mime = imgMime || vidMime;
    if (!mime) return { ok: false, error: "不是支持的图片/视频格式" };
    const st = fs.statSync(abs);
    const cap = vidMime ? 36 * 1024 * 1024 : 8 * 1024 * 1024;
    if (!st.isFile() || st.size > cap) return { ok: false, error: vidMime ? "视频过大（>36MB）——原生视频请先压缩/截取" : "文件过大（>8MB）或不是文件" };
    return { ok: true, mime, data: fs.readFileSync(abs).toString("base64"), name: path.basename(abs), video: !!vidMime };
  } catch (e2) { logErr("main", e2); return { ok: false, error: String((e2 && e2.message) || e2) }; }
});

// 界面核实「到底有没有真在跑的任务」——用后端权威的 runs Map，避免界面残留的假"运行中"标记把用户堵死。
ipcMain.handle("runs-active", () => ({ active: runs.size > 0, convIds: [...runs.keys()] }));
ipcMain.on("run", async (e, payload) => {
  const prompt = payload && typeof payload.prompt === "string" ? payload.prompt : "";
  const mode = (payload && payload.mode) || "chat"; // chat | plan
  if (payload && payload.permMode) { permMode = payload.permMode; store.settings.permMode = permMode; saveStore(); }
  if (prompt.trim() === "") return;
  const wantConv = payload && payload.convId ? String(payload.convId) : "";
  if (runs.has(wantConv || currentSessionId)) return; // 同一对话同时只跑一个（界面侧会排队）；不同对话可并行
  let runSess = null, runConvId = null, strongEph = null;
  const abort = new AbortController();
  try {
    const c = await loadCore();
    // 本次运行明确指定了项目目录（每个运行带自己的项目）→ 后端切到它再跑，
    // 这样用户切去看别的项目、或后台自动开发跑别的项目时，各跑各的、互不串（不靠全局 currentCwd 猜）。
    const wantDir = payload && payload.projectDir ? String(payload.projectDir) : currentCwd;
    if (wantDir && wantDir !== currentCwd && fs.existsSync(wantDir)) {
      currentCwd = wantDir; store.settings.lastCwd = wantDir; saveStore();
      sess = await buildSession(wantDir);
    }
    let s = await ensureSession();
    // 界面指定了对话 ID 且与后端当前不一致（切换竞态等）→ 以界面为准，重新对位再跑，
    // 避免消息串进错误的对话（会造成同名重复对话、停止失灵等连锁问题）。
    if (wantConv && wantConv !== currentSessionId) {
      try {
        const saved = await c.session.loadSession(currentCwd, wantConv);
        if (saved) {
          s = runs.size > 0 || sessInUse(sess) ? (sess = await buildSession(currentCwd)) : sess;
          s.agent.importHistory(saved.history);
          s.checkpoints = [];
          currentSessionId = saved.id;
        }
      } catch (e2) { logErr("main", e2); }
    }
    // 强模型阶段（架构师/PM/拆计划/验收 —— 界面用 engine:"strong" 指定）：本次运行改用强模型会话（满工具、无卡死限制、承接当前对话历史）。
    // 强模型负责「想清楚」，本地模型负责「干活」。
    if (payload && payload.engine === "strong" && store.settings.reviewerProfile && mode !== "plan") {
      try {
        strongEph = await buildEphemeralSession(store.settings.reviewerProfile, currentCwd);
        if (strongEph) {
          try { strongEph.agent.importHistory(s.agent.exportHistory()); } catch (e2) { logErr("main", e2); }
          s = { agent: strongEph.agent, ctx: strongEph.ctx, config: strongEph.config, checkpoints: [], planner: null };
        }
      } catch (e2) { logErr("strong", e2); strongEph = null; }
    }
    runSess = s; runConvId = currentSessionId;
    // 锁定本次运行的工作目录：全程用它，不受用户切别的项目改动全局 currentCwd 的影响（否则会污染到别的项目）。
    const runCwd = (s.ctx && s.ctx.cwd) || currentCwd;
    // 记忆热刷新：每次任务开始前从文件重载合并记忆——自动记忆/remember 上一轮刚写的内容，下一句话就生效
    // （原来只在建会话时读一次，长会话/切对话都看不到新记忆，直到偶然重建才更新）。
    try {
      const freshMem = await c.memory.loadMergedMemory(memoryFileFor(runCwd));
      if (s.agent && typeof s.agent.setMemory === "function") s.agent.setMemory(freshMem);
      if (mode === "plan" && s.planner && typeof s.planner.setMemory === "function") s.planner.setMemory(freshMem);
    } catch (e2) { logErr("memRefresh", e2); }
    // 记录运行开始时的 git 版本 → 收尾时用 runDiff 拿「本轮全部改动」（含运行中已 commit 的部分），审查/精修才不会看到空白。
    let startRef = "";
    try { startRef = require("child_process").execFileSync("git", ["-C", runCwd, "rev-parse", "HEAD"], { timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch (e) { startRef = ""; }
    runs.set(runConvId, { sess: s, abort });
    // 告诉界面这次运行属于哪个对话（切走时事件不串台、侧栏能标运行中）。
    e.sender.send("event", { type: "run_started", convId: runConvId });
    // 强模型接管本阶段 → 明确告诉界面（谁在干、engine=api），并用一条通知让用户看得见「这步是强模型在想清楚」。
    if (strongEph) {
      const sm = (strongEph.config && strongEph.config.model || "强模型").replace(/^.*\//, "");
      e.sender.send("event", { type: "engine", who: "api", label: sm, phase: "架构/规划", convId: runConvId });
      e.sender.send("event", { type: "notice", text: "🧠 本阶段由强模型（" + sm + "）接管——负责「想清楚」（架构/需求/拆计划/验收）。", convId: runConvId });
    }
    // 运行一开始就把会话写盘（带上用户这条消息），让它立刻出现在侧栏——否则新项目/新对话在跑完之前一直显示「暂无对话」。
    if (mode !== "plan") {
      try {
        const hist0 = s.agent.exportHistory();
        const seed = hist0.length ? hist0 : [{ role: "user", parts: [{ text: String(prompt || "").slice(0, 800) }] }];
        await c.session.saveSession(runCwd, runConvId, seed);
      } catch (e2) { logErr("main", e2); }
    }
    // 审批请求带上对话 ID，界面能标出是哪个对话在求确认。
    s.agent.setConfirm((req) => decideApproval(Object.assign({ convId: runConvId }, req)));
    const runner = mode === "plan" ? s.planner : s.agent;
    // 检查点：记录这条用户消息发出前的文件改动栈深度（回溯用；plan 模式只读不记）。
    if (mode !== "plan") {
      try {
        let userCount = 0;
        for (const h of s.agent.exportHistory()) if (h && h.role === "user" && (h.parts || []).some((p) => typeof p.text === "string")) userCount++;
        s.checkpoints.push({ userIndex: userCount, trackerSize: (s.ctx && s.ctx.tracker) ? s.ctx.tracker.size : 0 });
        if (s.checkpoints.length > 200) s.checkpoints.shift();
      } catch (e2) { logErr("main", e2); }
    }
    let input = await applySkill(prompt, payload && payload.skill);
    // 展开 @文件/@目录：把 @路径 换成文件内容/目录结构带进对话（和 CLI 一致）。
    try { const r = await c.mentions.expandMentions(runCwd, input); if (r && typeof r.text === "string") input = r.text; } catch (e2) { logErr("main", e2); }
    const trackerBefore = (s.ctx && s.ctx.tracker) ? s.ctx.tracker.size : 0;
    // 多模态附件（图片 / 视频）：校验 mime/体积/数量后随用户消息传给模型（需当前模型支持视觉/视频，如 MiMo）。
    // 图片单张上限 12MB、视频单个上限 48MB（base64 内联；再大用整段视频会撑爆请求体，应先压缩/截取）。
    const runImages = (Array.isArray(payload && payload.images) ? payload.images : [])
      .filter((i) => {
        if (!i || typeof i.data !== "string" || i.data.length === 0) return false;
        const m = String(i.mimeType || "");
        if (/^image\//.test(m)) return i.data.length < 12 * 1024 * 1024;
        if (/^video\//.test(m)) return i.data.length < 48 * 1024 * 1024; // base64 后约 48MB → 原始约 36MB
        return false;
      })
      .slice(0, 6)
      .map((i) => ({ mimeType: String(i.mimeType), data: String(i.data) }));
    const emit = (o) => e.sender.send("event", Object.assign({ convId: runConvId }, o));
    const localLabel = String((s.config && s.config.model) || "").replace(/^.*\//, "");
    const engineEv = (side, label, phase) => emit({ type: "engine", who: side, label, phase });
    // 自动模式「API 定蓝图 → 本地照做」：强模型定架构+设计系统（每项目只定一次、存盘复用，省调用防限流），本地全程遵循。
    if (mode !== "plan" && modelModeFor(runCwd) === "auto" && store.settings.reviewerProfile && store.settings.autoPlan !== false && !abort.signal.aborted && !strongEph) {
      let blueprint = readBlueprint(runCwd); // 已有蓝图 → 直接复用，不再调 API
      if (!blueprint) {
        const planner = await buildProfileLLM(store.settings.reviewerProfile);
        if (planner) {
          emit({ type: "notice", text: "🧭 " + planner.name + " 正在定项目蓝图（架构 + 设计系统，只定这一次）…" });
          engineEv("api", planner.name, "定蓝图");
          try {
            // 限流会 401(governor)，withRetry 已放行重试；这里再兜一层，失败明确提示而非静默。
            blueprint = await runBlueprint(planner, input, projectSnapshot(runCwd));
            if (blueprint) { saveBlueprint(runCwd, blueprint); emit({ type: "text", text: "\n\n**🧭 " + planner.name + " 定的项目蓝图（架构 + 设计规范，全程遵循）：**\n" + blueprint + "\n\n_本地模型开始按蓝图实现…_\n" }); }
          } catch (e3) {
            logErr("plan", e3);
            const m = String((e3 && e3.message) || e3);
            emit({ type: "notice", text: "⚠ 定蓝图失败：" + (/governor|429|rate/i.test(m) ? "DeepSeek 被限流（稍后会自动重试）" : m) + "。本次先由本地自行实现，质量可能打折。", error: true });
          }
          engineEv("local", localLabel, "写码");
        }
      }
      if (blueprint) {
        input = "以下【项目蓝图】是更强的模型为本项目定好的架构与设计规范，是最高准则，请严格遵循（技术选型、文件划分、以及配色/间距/组件/精致细节等设计规范都要落实到位，做出高级、精致的成品，而不只是能跑）：\n\n" + blueprint + "\n\n【本次任务】\n" + input;
      }
    }
    // 记录本地这轮的结束原因：stuck（卡死循环）/ max_loops（步数耗尽）说明「本地搞不定」，触发 API 接手。
    let finishEv = null;
    let lastSave = Date.now();
    // 单次任务 token 预算（0=不限）：防失控烧钱——80% 提醒一次，用完自动停（需服务器返回 usage，API 模型基本都支持；本地模型不报 usage 则不触发）。
    const tokenBudget = parseInt(store.settings.tokenBudget, 10) || 0;
    const budgetStart = (s.llm && s.llm.totalUsage && s.llm.totalUsage.totalTokens) || 0;
    let budgetWarned = false;
    for await (const ev of runner.run(input, abort.signal, runImages.length ? runImages : undefined)) {
      if (ev && ev.type === "finish") finishEv = ev;
      e.sender.send("event", Object.assign({ convId: runConvId }, ev));
      if (tokenBudget > 0 && ev && ev.type === "loop") { // 每轮开头查一次（上一轮的 usage 此时已累计）
        const used = ((s.llm && s.llm.totalUsage && s.llm.totalUsage.totalTokens) || 0) - budgetStart;
        if (!budgetWarned && used > tokenBudget * 0.8 && used < tokenBudget) {
          budgetWarned = true;
          emit({ type: "text_delta", text: "\n\n⚠️ 本次任务已用约 " + used + " tokens，接近预算 " + tokenBudget + " 的上限。\n\n" });
        }
        if (used >= tokenBudget) {
          emit({ type: "text_delta", text: "\n\n⛔ 已达单次任务 token 预算（" + used + "/" + tokenBudget + "），自动停止以防失控消耗。可在 设置→常规 调高预算，或直接发消息继续。\n\n" });
          abort.abort();
        }
      }
      // 实时存盘：运行过程中每约 8 秒把历史写盘一次——中途切走/意外退出也不丢记录（不只在开头结尾存）。
      if (mode !== "plan" && Date.now() - lastSave > 8000) {
        lastSave = Date.now();
        try { await c.session.saveSession(runCwd, runConvId, s.agent.exportHistory(), undefined, s.agent.archivedHistory); } catch (e2) { logErr("main", e2); }
      }
    }

    // ── 自动模型分工（能者本地干，卡住 API 接）──
    // 路径 A：本地卡死/步数耗尽 → API 接手把任务做完（「本地出错就换人」的核心路径）。
    // 路径 B：本地正常完成且有代码改动 → API 审查 → 本地修（循环）→ 仍不过则 API 接手。
    // 两条路径都用完即弃的隔离会话，主会话始终是本地模型 → 接手结束自动「切回本地」。
    // （emit / localLabel / engineEv 已在本轮开头声明，供定方案与接手共用）
    const changed = ((s.ctx && s.ctx.tracker) ? s.ctx.tracker.size : 0) > trackerBefore;
    const autoOn = mode !== "plan" && modelModeFor(runCwd) === "auto" && store.settings.reviewerProfile && !abort.signal.aborted && !strongEph; // 按本次运行所在项目判自动模式（别的对话开关不串）；强模型阶段本身就是强模型，跳过「本地写→API审/接手/精修」那套收尾
    const localFailed = finishEv && (finishEv.reason === "stuck" || finishEv.reason === "max_loops");
    if (autoOn && localFailed && store.settings.autoEscalate !== false) {
      const reviewer = await buildProfileLLM(store.settings.reviewerProfile);
      const who = (reviewer && reviewer.name) || "API 模型";
      const sr = finishEv.stuckReason;
      const why = finishEv.reason === "max_loops" ? "达到步数上限仍未完成"
        : sr === "no_progress" ? "只查看不产出、原地空转"
        : sr === "thrash" ? "在同一处反复微调却始终修不对（方向可能错了）"
        : "陷入循环（反复执行相同操作）";
      emit({ type: "notice", text: "⚡ 本地模型" + why + "，" + who + " 接手完成任务…" });
      try {
        const diff = await runDiff(runCwd, startRef);
        // 打转往往是根本方向错了（如文件类型/配置/依赖问题），提示 API 换思路、别沿用本地的微调路线。
        const hint = sr === "thrash" ? "\n\n注意：本地模型一直在同一处反复小改却修不对，很可能根本方向就错了（例如文件类型/扩展名、配置、依赖或整体思路问题）。请先判断真正的根因，别沿着它的微调路线继续，必要时推翻重来。" : "";
        const task = "本地模型处理下面的任务时" + why + "，没能完成。请你接手，独立完成这个任务并实际验证。" + hint + "\n\n【原始需求】\n" + prompt + (diff ? "\n\n【本地模型已做的部分改动 diff（可能有错，请甄别，必要时推翻重来）】\n" + diff : "");
        engineEv("api", who, "接手");
        const r = await apiTakeover(store.settings.reviewerProfile, runCwd, task, abort.signal, emit);
        engineEv("local", localLabel, "工作");
        if (r.ok) {
          emit({ type: "notice", text: "⚡ " + who + " 接手完成。主力已自动回到本地模型，下条消息仍由本地处理。" });
        } else if (!abort.signal.aborted) {
          // 接手层挂了（密钥失效/断网等）不能拖垮主流程：如实报告，改由本地换思路重试一次。
          emit({ type: "notice", text: "⚠ " + who + " 接手失败（" + r.error + "）。请到 设置→连接 检查该连接的密钥。先由本地模型换思路重试…", error: true });
          const retry = "你刚才处理这个任务时" + why + "、被中止了。请换一个完全不同的思路重新完成它：先用 1-2 句话写下新思路再动手，避免重复之前反复执行的那些操作。\n\n【任务】\n" + prompt;
          for await (const ev of s.agent.run(retry, abort.signal)) emit(Object.assign({}, ev));
        }
      } catch (e3) { logErr("escalate", e3); emit({ type: "notice", text: "接手失败：" + String((e3 && e3.message) || e3), error: true }); }
    } else if (autoOn && changed) {
      const reviewer = await buildProfileLLM(store.settings.reviewerProfile);
      if (reviewer) {
        const maxCycles = store.settings.reviewCycles || 2;
        let passed = false, lastReview = "", fixStuck = false;
        for (let cyc = 1; cyc <= maxCycles && !abort.signal.aborted; cyc++) {
          emit({ type: "notice", text: "🔍 " + reviewer.name + " 审查中…（第 " + cyc + " 轮）" });
          engineEv("api", reviewer.name, "审查");
          const diff = await runDiff(runCwd, startRef);
          const rev = await runReview(reviewer, prompt, diff, readBlueprint(runCwd));
          engineEv("local", localLabel, "工作");
          lastReview = rev.text;
          if (rev.pass) { emit(rev.skipped ? { type: "notice", text: "⚠ 审查不可用（" + rev.text + "），本轮已跳过。请到 设置→连接 检查审查连接的密钥。", error: true } : { type: "notice", text: "✅ 审查通过（" + reviewer.name + "）" }); passed = true; break; }
          emit({ type: "text", text: "\n\n**🔍 " + reviewer.name + " 审查发现问题：**\n" + rev.text + "\n\n_本地模型开始修复…_\n" });
          if (abort.signal.aborted) break;
          const fixPrompt = "代码审查发现以下问题，请逐一核实并修复，改完自检：\n" + rev.text;
          // 本地修复过程中也可能卡死 → 提前退出循环，直接交给 API 接手，不再空耗轮数。
          engineEv("local", localLabel, "修复");
          for await (const ev of s.agent.run(fixPrompt, abort.signal)) {
            if (ev && ev.type === "finish" && (ev.reason === "stuck" || ev.reason === "max_loops")) fixStuck = true;
            emit(Object.assign({}, ev));
          }
          if (fixStuck) { emit({ type: "notice", text: "本地模型修复时再次卡住，提前交给 " + reviewer.name + " 接手。" }); break; }
        }
        // 本地多轮仍不过（或修复卡死）→ API 接手修一次（低频、隔离会话，只带需求+diff+问题，省 token）
        if (!passed && !abort.signal.aborted && store.settings.autoEscalate) {
          emit({ type: "notice", text: "⚡ 本地未通过审查，" + reviewer.name + " 接手修复…" });
          try {
            const diff = await runDiff(runCwd, startRef);
            const task = "以下是一个未通过审查的改动。请你直接修复列出的问题并确保正确。\n\n【原始需求】\n" + prompt + "\n\n【当前改动 diff】\n" + diff + "\n\n【审查发现的问题】\n" + lastReview;
            engineEv("api", reviewer.name, "接手");
            const r2 = await apiTakeover(store.settings.reviewerProfile, runCwd, task, abort.signal, emit);
            engineEv("local", localLabel, "工作");
            emit(r2.ok ? { type: "notice", text: "⚡ " + reviewer.name + " 接手完成。主力已自动回到本地模型。" }
              : { type: "notice", text: "⚠ " + reviewer.name + " 接手失败（" + r2.error + "）。请到 设置→连接 检查该连接的密钥；本次改动以本地版本为准。", error: true });
          } catch (e3) { logErr("escalate", e3); emit({ type: "notice", text: "接手失败：" + String((e3 && e3.message) || e3), error: true }); }
        }
      }
    }

    // ④ 门面 UI 由 API 精修（可选、费 token）：本轮改动了 UI 文件时，让强模型按蓝图把界面提升到「高级、精致」。
    if (autoOn && store.settings.apiPolishUi && !abort.signal.aborted) {
      const diff = await runDiff(runCwd, startRef);
      // 只在本轮真的改了界面文件时才精修（看 diff 的文件头，不是随便有改动就精修——省 token、也符合「改了界面后」的本意）。
      const touchedUi = /^diff --git .*\.(tsx|jsx|vue|svelte|css|scss|less|html|astro)\b/m.test(diff) || /^\+\+\+ b\/.*\.(tsx|jsx|vue|svelte|css|scss|less|html|astro)\b/m.test(diff);
      if (touchedUi && diff.trim()) {
        const reviewer2 = await buildProfileLLM(store.settings.reviewerProfile);
        const who2 = (reviewer2 && reviewer2.name) || "API 模型";
        emit({ type: "notice", text: "✨ " + who2 + " 正在精修界面到高级水准（按项目蓝图）…" });
        engineEv("api", who2, "精修界面");
        try {
          const bp = readBlueprint(runCwd);
          const task = "本轮改动涉及界面。请你亲自把这些 UI 文件精修到「高级、精致、现代」的水准，直接改文件并实际验证（构建通过、页面正常）。严格遵循项目蓝图的设计规范：配色、字体层级、间距、圆角阴影、组件统一样式，以及 hover/focus/loading/空状态/响应式/过渡等精致细节，不要停留在能跑的默认样式。" + (bp ? "\n\n【项目蓝图（设计规范）】\n" + bp : "") + "\n\n【原始需求】\n" + prompt;
          await apiTakeover(store.settings.reviewerProfile, runCwd, task, abort.signal, emit);
          engineEv("local", localLabel, "工作");
          emit({ type: "notice", text: "✨ " + who2 + " 界面精修完成。" });
        } catch (e5) { logErr("escalate", e5); emit({ type: "notice", text: "界面精修失败：" + String((e5 && e5.message) || e5), error: true }); engineEv("local", localLabel, "工作"); }
      }
    }

    if (mode !== "plan") {
      const c = await loadCore();
      // 存到运行时捕获的对话 ID（期间用户可能已切到别的对话）。
      await c.session.saveSession(runCwd, runConvId, s.agent.exportHistory(), undefined, s.agent.archivedHistory);
      // 强模型阶段用的是独立会话：把它这轮的完整历史同步回主（本地）会话，保证下一阶段（本地）能接着看到、对话记录不被覆盖。
      if (strongEph && sess && sess.agent && sess !== s) { try { sess.agent.importHistory(s.agent.exportHistory()); } catch (e2) { logErr("strong-sync", e2); } }
    }
  } catch (err) {
    e.sender.send("event", { type: "finish", reason: "error", loops: 0, error: String((err && err.message) || err), convId: runConvId });
  } finally {
    runs.delete(runConvId);
    // 强模型阶段用的临时会话：跑完清掉它的 shell / 后台进程（它不进 detachedSessions，需单独收）。
    if (strongEph && strongEph.ctx) { try { strongEph.ctx.shell && strongEph.ctx.shell.kill(); strongEph.ctx.background && strongEph.ctx.background.stopAll(); } catch (e4) { logErr("main", e4); } }
    // 运行期间被切走（会话已退休）且没有别的运行还在用它 → 清理持久 shell / 后台进程。
    if (runSess && detachedSessions.includes(runSess) && !sessInUse(runSess)) {
      disposeSession(runSess);
      detachedSessions = detachedSessions.filter((x) => x !== runSess);
    }
    // 带上上下文用量与对话 ID，界面据此更新指示条、侧栏运行标记与排队派发。
    let ctx = null;
    try { const a = runSess && runSess.agent; if (a) ctx = { tokens: a.contextTokens, window: a.contextWindow, chars: a.contextChars, budget: a.contextBudget }; } catch (e2) { logErr("main", e2); }
    // 用量统计：把本次运行新增的真实 token 累进按日聚合（llm.totalUsage 为会话累计，取差值防重复计数）。
    let runTokens = 0;
    try {
      const tot = runSess && runSess.llm && runSess.llm.totalUsage;
      if (tot && tot.totalTokens > 0) {
        if (!runSess._usageSnap) runSess._usageSnap = { promptTokens: 0, completionTokens: 0 };
        const dp = Math.max(0, tot.promptTokens - runSess._usageSnap.promptTokens);
        const dc = Math.max(0, tot.completionTokens - runSess._usageSnap.completionTokens);
        runSess._usageSnap = { promptTokens: tot.promptTokens, completionTokens: tot.completionTokens };
        runTokens = dp + dc; // 本轮真实 token（供界面每轮页脚显示）
        if (dp > 0 || dc > 0) {
          const st = (store.usageStats = store.usageStats || { totalPrompt: 0, totalCompletion: 0, runs: 0, byDay: {} });
          st.totalPrompt += dp; st.totalCompletion += dc; st.runs += 1;
          const day = new Date().toISOString().slice(0, 10);
          const d = (st.byDay[day] = st.byDay[day] || { p: 0, c: 0, runs: 0 });
          d.p += dp; d.c += dc; d.runs += 1;
          const days = Object.keys(st.byDay).sort();          // 只留最近 30 天
          while (days.length > 30) delete st.byDay[days.shift()];
          saveStore();
        }
      }
    } catch (e3) { logErr("main", e3); }
    e.sender.send("done", Object.assign({ convId: runConvId, runTokens }, ctx || {}));
  }
});
// 中断按对话路由：只停用户指定的那个对话的任务。
// 兜底链：精确 ID → 后端当前会话 → 只有一个在跑就停它（防 ID 分叉导致停止失灵）。
ipcMain.on("interrupt", (_e, convId) => {
  const r = runs.get(convId) || runs.get(currentSessionId) || (runs.size === 1 ? runs.values().next().value : null);
  if (!r) return;
  r.abort.abort();
  // 命令正在执行时 abort 信号要等工具返回才被看见 → 直接中断 shell，让停止立刻生效。
  try { if (r.sess && r.sess.ctx && r.sess.ctx.shell && typeof r.sess.ctx.shell.interrupt === "function") r.sess.ctx.shell.interrupt(); } catch (e2) { logErr("main", e2); }
});

// 后台任务（对标 Claude Code 的 Background tasks）：列出/查看输出/停止长驻进程。
// 工作面板「文件」标签：项目文件树（只读缩进文本）。
ipcMain.handle("list-tree", async () => { const c = await loadCore(); try { return await c.mentions.listProjectTree(currentCwd); } catch { return ""; } });
// 工作面板：读取项目内文件供预览（只读、限制在项目目录内、大小封顶）。
// 在访达中显示项目内文件（文件树右键菜单用）；沿用 read-project-file 的越界防护。
ipcMain.handle("reveal-file", (_e, rel) => {
  try {
    const abs = path.resolve(currentCwd, String(rel || ""));
    if (abs !== currentCwd && !abs.startsWith(currentCwd + path.sep)) return { ok: false };
    shell.showItemInFolder(abs);
    return { ok: true };
  } catch (e2) { logErr("main", e2); return { ok: false }; }
});

ipcMain.handle("read-project-file", async (_e, rel, baseDir) => {
  try {
    // baseDir：可选的项目根（须为已存在目录）。autodev 后台跑在自己的项目时传 ad.dir，避免按用户正在看的项目误读。
    const root = baseDir && fs.existsSync(String(baseDir)) && fs.statSync(String(baseDir)).isDirectory() ? String(baseDir) : currentCwd;
    const abs = path.resolve(root, String(rel || ""));
    if (abs !== root && !abs.startsWith(root + path.sep)) return { ok: false, error: "越出项目目录" };
    const st = fs.statSync(abs);
    if (!st.isFile()) return { ok: false, error: "不是文件" };
    if (st.size > 300 * 1024) return { ok: false, error: "文件过大（>300KB），请在编辑器中打开" };
    const content = fs.readFileSync(abs, "utf8");
    if (content.includes("\x00")) return { ok: false, error: "二进制文件，无法预览" };
    return { ok: true, content };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
});
// Run ▶：按项目记住的命令跑起来（后台进程，输出实时进「终端」标签）。
ipcMain.handle("get-run-cmd", async () => store.runCmds[currentCwd] || "");
ipcMain.handle("run-project", async (_e, cmd) => {
  const c = String(cmd || "").trim();
  if (!c) return { ok: false, error: "命令为空" };
  store.runCmds[currentCwd] = c; saveStore();
  const s2 = await ensureSession();
  if (!s2.ctx || !s2.ctx.background) return { ok: false, error: "后台进程不可用" };
  const id = s2.ctx.background.start(c, currentCwd);
  return { ok: true, id };
});
ipcMain.handle("bg-list", async () => { const s = await ensureSession(); return (s.ctx && s.ctx.background) ? s.ctx.background.list() : []; });
ipcMain.handle("bg-output", async (_e, id) => { const s = await ensureSession(); return (s.ctx && s.ctx.background) ? s.ctx.background.snapshot(id) : { found: false }; });
ipcMain.handle("bg-stop", async (_e, id) => { const s = await ensureSession(); return (s.ctx && s.ctx.background) ? s.ctx.background.stop(id) : false; });

// 撤销文件改动（Claude Code 的 checkpoint/undo）：ChangeTracker 在每次写入前已快照。
ipcMain.handle("undo-count", async () => { const s = await ensureSession(); return s.ctx && s.ctx.tracker ? s.ctx.tracker.size : 0; });
ipcMain.handle("undo-change", async () => {
  const s = await ensureSession();
  if (!s.ctx || !s.ctx.tracker) return null;
  try { const msg = await s.ctx.tracker.undo(); return { msg, remaining: s.ctx.tracker.size }; }
  catch (e) { return { msg: "撤销失败：" + String((e && e.message) || e), remaining: s.ctx.tracker.size }; }
});

// 右上角工具栏：在外部应用打开当前项目。
ipcMain.handle("open-in", async (_e, target) => {
  const dir = currentCwd;
  try {
    if (target === "finder") { await shell.openPath(dir); return true; }
    if (target === "terminal") { execFile("open", ["-a", "Terminal", dir]); return true; }
    if (target === "vscode") { execFile("open", ["-a", "Visual Studio Code", dir], (err) => { if (err) shell.openPath(dir); }); return true; }
  } catch (e2) { logErr("main", e2); }
  return false;
});

// 导出当前对话为 Markdown。
// 分享为网页：界面把带样式的对话 HTML 传来，存成独立文件（本地版"分享链接"）。
ipcMain.handle("save-html", async (_e, html, title) => {
  const safe = String(title || "对话分享").replace(/[/\\:*?"<>|]/g, "_").slice(0, 60);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath("downloads"), safe + ".html"), filters: [{ name: "网页", extensions: ["html"] }] });
  if (r.canceled || !r.filePath) return null;
  try { fs.writeFileSync(r.filePath, String(html || ""), "utf8"); return r.filePath; } catch { return null; }
});
ipcMain.handle("open-logs", async () => { try { fs.mkdirSync(LOG_DIR, { recursive: true }); await shell.openPath(LOG_DIR); return true; } catch (e2) { logErr("openLogs", e2); return false; } });
ipcMain.handle("export-conversation", async () => {
  const s = await ensureSession();
  const hist = s.agent.exportHistory();
  const lines = ["# Agent 对话导出", "", "> 项目：" + currentCwd + "　模型：" + s.config.model, ""];
  for (const c of hist) {
    const text = (c.parts || []).map((p) => (typeof p.text === "string" ? p.text : "")).join("").trim();
    if (!text) continue;
    if (c.role === "user") lines.push("## 🧑 我", "", text, "");
    else if (c.role === "model") lines.push("## ✦ Agent", "", text, "");
  }
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath("downloads"), "agent-对话.md"), filters: [{ name: "Markdown", extensions: ["md"] }] });
  if (r.canceled || !r.filePath) return false;
  try { fs.writeFileSync(r.filePath, lines.join("\n"), "utf8"); return r.filePath; } catch { return false; }
});

// 编辑重发：把历史回退到第 userIndex 条用户消息之前（连同其后所有内容一并丢弃）。
function rewindHistoryTo(s, userIndex) {
  const hist = s.agent.exportHistory();
  let count = -1, cut = hist.length;
  for (let i = 0; i < hist.length; i++) {
    const h = hist[i];
    if (h && h.role === "user" && (h.parts || []).some((p) => typeof p.text === "string")) {
      count++;
      if (count === userIndex) { cut = i; break; }
    }
  }
  s.agent.importHistory(hist.slice(0, cut));
}
ipcMain.handle("rewind-history", async (_e, userIndex) => {
  const s = await ensureSession();
  rewindHistoryTo(s, userIndex);
  try { const c = await loadCore(); await c.session.saveSession(currentCwd, currentSessionId, s.agent.exportHistory(), undefined, s.agent.archivedHistory); } catch (e2) { logErr("main", e2); }
  return true;
});
// 一体化回溯（对标 Claude Code checkpoints）：对话回到第 N 条用户消息之前，
// 并把该消息之后的文件改动全部撤销（仅本进程会话内记录的改动）。
ipcMain.handle("rewind-checkpoint", async (_e, userIndex) => {
  const s = await ensureSession();
  let filesRestored = 0;
  const cp = [...s.checkpoints].reverse().find((c) => c.userIndex === userIndex);
  if (cp && s.ctx && s.ctx.tracker && typeof s.ctx.tracker.undoTo === "function") {
    try { filesRestored = await s.ctx.tracker.undoTo(cp.trackerSize); } catch (e2) { logErr("main", e2); }
  }
  s.checkpoints = s.checkpoints.filter((c) => c.userIndex < userIndex); // 之后的检查点随之失效
  rewindHistoryTo(s, userIndex);
  try { const c = await loadCore(); await c.session.saveSession(currentCwd, currentSessionId, s.agent.exportHistory(), undefined, s.agent.archivedHistory); } catch (e2) { logErr("main", e2); }
  return { filesRestored, hadCheckpoint: !!cp };
});

// @文件补全：列出当前项目里的文件（跳过重目录，可按关键词过滤）。
function listProjectFiles(root, query, limit) {
  const cap = limit || 40, q = (query || "").toLowerCase();
  const skip = new Set([".git", "node_modules", ".venv", "venv", "dist", "build", "out", "__pycache__", ".next", ".cache", "target", ".idea", "release"]);
  const out = []; const stack = [root]; let scanned = 0;
  while (stack.length && scanned < 20000) {
    const dir = stack.shift();
    let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const en of entries) {
      scanned++;
      if (en.name.startsWith(".") && en.name !== ".env") continue;
      const full = path.join(dir, en.name);
      const rel = path.relative(root, full);
      if (en.isDirectory()) {
        if (skip.has(en.name)) continue;
        stack.push(full);
        if (!q || rel.toLowerCase().includes(q)) out.push(rel + "/"); // 目录以 / 结尾
        continue;
      }
      if (!q || rel.toLowerCase().includes(q)) out.push(rel);
    }
    if (!q && out.length >= cap * 3) break;
  }
  out.sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length);
  return out.slice(0, cap);
}
ipcMain.handle("list-files", async (_e, query) => listProjectFiles(currentCwd, query));

// Git 状态（编码设置页）：读当前项目的分支与改动。
ipcMain.handle("git-status", async () => new Promise((resolve) => {
  execFile("git", ["status", "--porcelain=v1", "-b"], { cwd: currentCwd, timeout: 5000 }, (err, stdout) => {
    if (err) return resolve({ ok: false, reason: /ENOENT/.test(String(err)) ? "系统未安装 git" : "当前目录不是 git 仓库" });
    let branch = ""; const files = [];
    for (const l of String(stdout).split("\n")) {
      if (!l) continue;
      if (l.startsWith("## ")) branch = l.slice(3).split("...")[0];
      else files.push({ status: l.slice(0, 2).trim() || "?", path: l.slice(3) });
    }
    resolve({ ok: true, branch, files });
  });
}));

// 读取项目/全局的钩子、MCP、权限配置（编码设置页展示用）。
function readJson(p) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } }
ipcMain.handle("read-config", async () => {
  const proj = path.join(currentCwd, ".agent"), home = path.join(os.homedir(), ".agent");
  const merge = (n) => ({ project: readJson(path.join(proj, n)), global: readJson(path.join(home, n)) });
  return { hooks: merge("hooks.json"), mcp: merge("mcp.json"), permissions: merge("permissions.json") };
});

// 环境信息（连接/环境设置页）。
ipcMain.handle("env-info", async () => {
  const s = await ensureSession();
  const mask = (v) => (v ? v.slice(0, 4) + "••••••" : "");
  return {
    baseUrl: s.config.baseUrl, model: s.config.model, apiKeySet: !!s.config.apiKey,
    env: {
      LLM_BASE_URL: process.env.LLM_BASE_URL || "(默认) " + s.config.baseUrl,
      LLM_MODEL: process.env.LLM_MODEL || "(默认) " + s.config.model,
      LLM_API_KEY: mask(process.env.LLM_API_KEY || ""),
    },
  };
});

// 提示词优化（仿 Trae）：把大白话改写成结构化提示词。
// 用量统计（设置→使用情况页）：真实 token 聚合，全部来自模型返回的 usage 字段。
ipcMain.handle("get-usage-stats", () => ({
  stats: store.usageStats || { totalPrompt: 0, totalCompletion: 0, runs: 0, byDay: {} },
  model: store.settings.model || "",
}));

ipcMain.handle("optimize-prompt", async (_e, text) => {
  const raw = String(text || "").trim();
  if (!raw) return raw;
  try { const c = await loadCore(); const s = await ensureSession(); return await c.optimizer.optimizePrompt(s.llm, raw); }
  catch { return raw; }
});

// 界面入口解析：HUD（ui/ 构建产物，科幻控制台）优先，经典界面兜底。
// 优先级：环境变量 AGENT_UI（hud/classic）→ 设置 store.settings.ui → 存在 hud 就用 hud。
function resolveUiEntry() {
  const pref = process.env.AGENT_UI || store.settings.ui || "hud";
  const hudIndex = path.join(__dirname, "hud", "index.html");
  if (pref !== "classic" && fs.existsSync(hudIndex)) return hudIndex;
  return path.join(__dirname, "index.html");
}

function createWindow() {
  const entry = resolveUiEntry();
  const isHud = entry.includes("hud");
  win = new BrowserWindow({
    width: isHud ? 1440 : 1240, height: isHud ? 900 : 820, minWidth: 940, minHeight: 620,
    title: "Mofan", backgroundColor: isHud ? "#0B0F1A" : ({ iceblue: "#f6fbfd", icedark: "#0d1620", light: "#faf9f5", codex: "#0d0d0d" }[store.settings.theme] || "#262624"), // 经典界面首绘底色跟随主题，避免启动闪色
    titleBarStyle: "hiddenInset", trafficLightPosition: { x: 18, y: 14 }, // y 居中于 40px 顶栏，和右侧图标/文字一条线（原 18 偏低）
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false },
  });
  // 主窗口只放行麦克风（语音输入），摄像头/通知/定位等其余权限一律拒绝；内置浏览器用独立 partition，不受影响。
  try {
    const isMic = (p) => p === "media" || p === "audioCapture";
    win.webContents.session.setPermissionRequestHandler((_wc, perm, cb) => cb(isMic(perm)));
    win.webContents.session.setPermissionCheckHandler((_wc, perm) => isMic(perm));
  } catch (e) { logErr("perm", e); }
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  // AGENT_UI_DEV_URL=http://localhost:5199 时连 Vite dev server（HUD 热更新开发）。
  if (process.env.AGENT_UI_DEV_URL) win.loadURL(process.env.AGENT_UI_DEV_URL);
  // AGENT_VIEW=codex：HUD 构建里直接进 Codex IDE 三栏视图（App.tsx 按 hash 切换）
  else if (entry.includes("hud") && process.env.AGENT_VIEW === "codex") win.loadFile(entry, { hash: "codex" });
  else win.loadFile(entry);
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac ? [{ label: "Agent", submenu: [
      { role: "about", label: "关于 Agent" }, { type: "separator" },
      { label: "偏好设置…", accelerator: "Cmd+,", click: () => win?.webContents.send("open-settings") },
      { type: "separator" },
      { role: "hide", label: "隐藏 Agent" }, { role: "hideOthers", label: "隐藏其他" }, { role: "unhide", label: "全部显示" },
      { type: "separator" }, { role: "quit", label: "退出 Agent" },
    ] }] : []),
    { label: "编辑", submenu: [
      { role: "undo", label: "撤销" }, { role: "redo", label: "重做" }, { type: "separator" },
      { role: "cut", label: "剪切" }, { role: "copy", label: "拷贝" }, { role: "paste", label: "粘贴" },
      { role: "selectAll", label: "全选" },
    ] },
    { label: "视图", submenu: [
      { label: "设置", click: () => win?.webContents.send("open-settings") },
      { label: "切换界面（HUD ⇄ 经典）", click: () => {
        store.settings.ui = resolveUiEntry().includes("hud") ? "classic" : "hud";
        saveStore();
        win?.loadFile(resolveUiEntry());
      } },
      { type: "separator" }, { role: "reload", label: "重新载入" }, { role: "toggleDevTools", label: "开发者工具" },
      { type: "separator" }, { role: "resetZoom", label: "实际大小" }, { role: "zoomIn", label: "放大" }, { role: "zoomOut", label: "缩小" },
      { type: "separator" }, { role: "togglefullscreen", label: "全屏" },
    ] },
    { role: "windowMenu", label: "窗口" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => { migrateApiKey(); buildMenu(); createWindow(); startScheduler(); });
app.on("before-quit", () => { // 退出时杀掉所有会话（前台/运行中/退休）的持久 shell 与后台进程
  disposeSession(sess);
  for (const r of runs.values()) disposeSession(r.sess);
  for (const s of detachedSessions) disposeSession(s);
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });

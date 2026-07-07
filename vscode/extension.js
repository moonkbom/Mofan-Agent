"use strict";
// Agent 的 VS Code 插件宿主：与桌面版同构 —— 直接加载仓库 ../dist 的 Agent 核心（ESM 动态 import），
// 侧边栏 Webview 做聊天界面，工具审批经 postMessage 往返。工作目录 = 当前工作区。
const vscode = require("vscode");
const path = require("node:path");
const os = require("node:os");
const { pathToFileURL } = require("node:url");

const DIST = path.join(__dirname, "..", "dist"); // 仓库内开发运行；打包 .vsix 分发时把 dist 拷进扩展目录
const AGENTS_DIR = path.join(DIST, "..", "agents");
const USER_AGENTS_DIR = path.join(os.homedir(), ".agent", "agents");
const imp = (rel) => import(pathToFileURL(path.join(DIST, rel)).href);

let core = null;
async function loadCore() {
  if (core) return core;
  const [config, llm, agent, registry, runtime, project, memory, hooks, permissions, agents, background, shell, autoMemory, mentions, builtin] = await Promise.all([
    imp("config.js"), imp("llm.js"), imp("agent.js"), imp("tools/registry.js"), imp("runtime.js"),
    imp("project-config.js"), imp("memory.js"), imp("hooks.js"), imp("permissions.js"), imp("agents.js"),
    imp("background.js"), imp("shell.js"), imp("autoMemory.js"), imp("mentions.js"), imp("tools/builtin.js"),
  ]);
  core = { config, llm, agent, registry, runtime, project, memory, hooks, permissions, agents, background, shell, autoMemory, mentions, builtin };
  return core;
}

// ── 编辑器内联 diff：把「改动后」的完整内容放进虚拟文档，用 VS Code 原生 diff 编辑器展示 ──
const PROPOSED_SCHEME = "agent-proposed";
const proposedDocs = new Map(); // token -> 改动后内容
const proposedProvider = { provideTextDocumentContent(uri) { return proposedDocs.get(uri.query) || ""; } };
let proposedSeq = 0;
const EDIT_TOOLS = new Set(["writeFile", "editFile", "multiEdit"]);

// 根据工具原始参数算出「改动后」的完整文件内容（复用核心 applyEdit）。applyPatch 多文件不在此列。
function computeProposed(core, tool, args, cwd) {
  const fs = require("node:fs");
  const rel = String((args && args.path) || "");
  if (!rel) return null;
  const abs = path.isAbsolute(rel) ? rel : path.join(cwd, rel);
  let cur = ""; try { cur = fs.readFileSync(abs, "utf8"); } catch {}
  if (tool === "writeFile") return { abs, rel, proposed: String((args && args.content) || "") };
  if (tool === "editFile") {
    const r = core.builtin.applyEdit(cur, String(args.oldString || ""), String(args.newString || ""), !!args.replaceAll);
    return r.ok ? { abs, rel, proposed: r.content } : null;
  }
  if (tool === "multiEdit") {
    let c = cur;
    for (const e of (args.edits || [])) {
      const r = core.builtin.applyEdit(c, String(e.oldString || ""), String(e.newString || ""), !!e.replaceAll);
      if (!r.ok) return null;
      c = r.content;
    }
    return { abs, rel, proposed: c };
  }
  return null;
}

// 打开「原文 ↔ 改动后」的原生 diff 编辑器；返回可用来关闭它的清理函数。
async function openProposedDiff(core, req, cwd) {
  try {
    const info = computeProposed(core, req.tool, req.args || {}, cwd);
    if (!info) return null;
    const token = "p" + (++proposedSeq);
    proposedDocs.set(token, info.proposed);
    const origUri = vscode.Uri.file(info.abs);
    // 用 Uri.from 显式构造，路径含空格/中文/特殊字符也不会解析出错；query=token 供 provider 取内容。
    const proposedUri = vscode.Uri.from({ scheme: PROPOSED_SCHEME, path: "/" + info.rel.replace(/^\/+/, ""), query: token });
    await vscode.commands.executeCommand("vscode.diff", origUri, proposedUri, "Agent 提议改动：" + info.rel + "（← 原文 / 改动后 →）", { preview: true, preserveFocus: true });
    return () => { proposedDocs.delete(token); };
  } catch { return null; }
}
// 打开文件并跳到指定行（内联跳转）。
async function openAt(rel, line, cwd) {
  try {
    const abs = path.isAbsolute(rel || "") ? rel : path.join(cwd || workspaceCwd(), rel || "");
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(abs));
    const ed = await vscode.window.showTextDocument(doc, { preview: true });
    if (typeof line === "number" && line > 0) {
      const pos = new vscode.Position(Math.max(0, line - 1), 0);
      ed.selection = new vscode.Selection(pos, pos);
      ed.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
    }
  } catch (e) { vscode.window.showWarningMessage("打不开文件：" + String((e && e.message) || e)); }
}

function settings() { return vscode.workspace.getConfiguration("agent"); }
function workspaceCwd() {
  const ws = vscode.workspace.workspaceFolders;
  return ws && ws.length ? ws[0].uri.fsPath : os.homedir();
}

// 自动检测模型上下文窗口（读 /models 的 max_model_len，同桌面版）。
const ctxWinCache = new Map();
async function detectContextWindow(cfg) {
  const key = (cfg.baseUrl || "") + "|" + (cfg.model || "");
  if (ctxWinCache.has(key)) return ctxWinCache.get(key);
  let win = 0;
  try {
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch((cfg.baseUrl || "").replace(/\/$/, "") + "/models", {
      headers: cfg.apiKey ? { authorization: "Bearer " + cfg.apiKey } : {}, signal: ctrl.signal,
    });
    clearTimeout(to);
    if (r.ok) {
      const j = await r.json();
      const m = ((j && (j.data || j.models)) || []).find((x) => x && x.id === cfg.model);
      const len = m && (m.max_model_len || m.context_length || m.context_window);
      if (typeof len === "number" && len > 0) win = len;
    }
  } catch {}
  ctxWinCache.set(key, win);
  return win;
}

let sess = null; // { agent, ctx, cwd }
function disposeSession(s) {
  if (!s || !s.ctx) return;
  try { s.ctx.shell && s.ctx.shell.kill(); } catch {}
  try { s.ctx.background && s.ctx.background.stopAll(); } catch {}
}
async function buildSession(provider) {
  disposeSession(sess);
  const c = await loadCore();
  const cwd = workspaceCwd();
  const st = settings();
  const cfg = Object.assign({}, c.config.loadConfig(), {
    baseUrl: (st.get("baseUrl") || "").trim() || undefined,
    model: (st.get("model") || "").trim() || undefined,
    apiKey: (st.get("apiKey") || "").trim() || undefined,
  });
  cfg.baseUrl = cfg.baseUrl || c.config.loadConfig().baseUrl;
  cfg.model = cfg.model || c.config.loadConfig().model;
  const llm = new c.llm.LLM(cfg);
  const project = await c.project.loadProjectConfig(cwd);
  const memory = await c.memory.loadMemory();
  let agentDefs = [];
  try { agentDefs = await c.agents.loadAgentDefsFrom([AGENTS_DIR, USER_AGENTS_DIR, path.join(cwd, "agents")]); } catch {}
  const ctx = c.runtime.buildToolContext(llm, cwd, project ? project.content : undefined, agentDefs);
  ctx.shell = new c.shell.ShellSession(cwd);
  ctx.background = new c.background.BackgroundManager();
  ctx.confineWrites = true;
  const registry = new c.registry.ToolRegistry(ctx);
  const hooks = await c.hooks.loadHooks(cwd);
  const perms = await c.permissions.loadPermissions(cwd);
  const agent = new c.agent.Agent(llm, registry, {
    cwd, memory, projectConfig: project ? project.content : undefined,
    subAgents: agentDefs.map((d) => ({ name: d.name, description: d.description })),
    hooks, checkPermission: (t, a) => perms.check(t, a),
    maxLoops: 200, contextBudget: 300000,
    contextWindow: await detectContextWindow(cfg),
    autoMemory: c.autoMemory.createAutoMemory(llm),
  });
  agent.setConfirm((req) => provider.askApproval(req));
  try { hooks.lifecycle && hooks.lifecycle("sessionStart", { cwd }).catch(() => {}); } catch {}
  sess = { agent, ctx, cwd, model: cfg.model };
  return sess;
}

class ChatProvider {
  constructor(extUri) { this.extUri = extUri; this.view = null; this.running = false; this.abort = null; this.pending = new Map(); this.seq = 0; }
  post(m) { try { this.view && this.view.webview.postMessage(m); } catch {} }

  askApproval(req) {
    const mode = settings().get("permissionMode") || "default";
    const EDIT = new Set(["writeFile", "editFile", "multiEdit", "applyPatch", "editNotebook"]);
    if (mode === "full") { this.post({ type: "diff_preview", req }); return Promise.resolve(true); }
    if (mode === "autoedit" && EDIT.has(req.tool)) { this.post({ type: "diff_preview", req }); return Promise.resolve(true); }
    return new Promise((resolve) => {
      const id = ++this.seq;
      const cwd = (sess && sess.cwd) || workspaceCwd();
      // 编辑类工具：审批时在编辑器里打开「原文↔改动后」的原生 diff；批/拒后关闭。
      let closeDiff = null;
      if (EDIT_TOOLS.has(req.tool)) {
        loadCore().then((c) => openProposedDiff(c, req, cwd)).then((fn) => { closeDiff = fn; }).catch(() => {});
      }
      this.pending.set(id, (approved) => { try { closeDiff && closeDiff(); } catch {} resolve(approved); });
      this.post({ type: "approval", id, req });
    });
  }

  async onMessage(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === "approval-response") {
      const r = this.pending.get(msg.id);
      if (r) { this.pending.delete(msg.id); r(!!msg.approved); }
      return;
    }
    if (msg.type === "interrupt") {
      if (this.abort) this.abort.abort();
      try { sess && sess.ctx && sess.ctx.shell && sess.ctx.shell.interrupt && sess.ctx.shell.interrupt(); } catch {}
      return;
    }
    if (msg.type === "openAt") { openAt(msg.path, msg.line, (sess && sess.cwd) || workspaceCwd()); return; }
    if (msg.type === "run") return this.run(String(msg.prompt || ""));
  }

  async run(prompt) {
    if (this.running || !prompt.trim()) return;
    this.running = true;
    this.abort = new AbortController();
    try {
      const c = await loadCore();
      if (!sess || sess.cwd !== workspaceCwd()) await buildSession(this);
      let input = prompt;
      try { const r = await c.mentions.expandMentions(sess.cwd, input); if (r && typeof r.text === "string") input = r.text; } catch {}
      this.post({ type: "started", model: sess.model, cwd: sess.cwd });
      let lastEditPath = null;
      for await (const ev of sess.agent.run(input, this.abort.signal)) {
        // 记住编辑类工具的目标路径；成功后自动在编辑器里打开该文件，让改动“可见”（带 Git 行内标记）。
        if (ev.type === "tool_call" && EDIT_TOOLS.has(ev.name) && ev.args && ev.args.path) lastEditPath = String(ev.args.path);
        if (ev.type === "tool_result" && EDIT_TOOLS.has(ev.name) && ev.ok && lastEditPath) { openAt(lastEditPath, 0, sess.cwd); lastEditPath = null; }
        this.post({ type: "event", ev });
      }
    } catch (e) {
      this.post({ type: "event", ev: { type: "finish", reason: "error", error: String((e && e.message) || e) } });
    } finally {
      this.running = false; this.abort = null;
      this.post({ type: "done" });
    }
  }

  resolveWebviewView(view) {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [this.extUri] };
    view.webview.html = getHtml(view.webview);
    view.webview.onDidReceiveMessage((m) => this.onMessage(m));
  }

  prefill(text, autorun) {
    this.post({ type: "prefill", text, autorun: !!autorun });
  }
}

function getHtml(_webview) {
  const nonce = Math.random().toString(36).slice(2);
  return `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
  html,body{height:100%;margin:0;font-family:var(--vscode-font-family);font-size:13px;color:var(--vscode-foreground);background:var(--vscode-sideBar-background);}
  #wrap{display:flex;flex-direction:column;height:100%;}
  #msgs{flex:1;overflow-y:auto;padding:10px 12px;}
  .u{background:var(--vscode-input-background);border:1px solid var(--vscode-widget-border,transparent);border-radius:10px;padding:7px 11px;margin:10px 0 10px 24px;white-space:pre-wrap;word-break:break-word;}
  .b{margin:10px 0;line-height:1.6;word-break:break-word;}
  .b pre{background:var(--vscode-textCodeBlock-background);border-radius:6px;padding:8px 10px;overflow-x:auto;font-family:var(--vscode-editor-font-family);font-size:12px;}
  .b code{font-family:var(--vscode-editor-font-family);background:var(--vscode-textCodeBlock-background);border-radius:4px;padding:1px 4px;}
  .tool{font-family:var(--vscode-editor-font-family);font-size:11.5px;color:var(--vscode-descriptionForeground);margin:2px 0;}
  .tool.clk{cursor:pointer;} .tool.clk:hover{color:var(--vscode-textLink-foreground);text-decoration:underline;}
  .tool .ok{color:var(--vscode-testing-iconPassed,#6cc082);} .tool .err{color:var(--vscode-errorForeground);}
  .notice{text-align:center;font-size:11.5px;color:var(--vscode-descriptionForeground);margin:8px 0;}
  .appr{border:1px solid var(--vscode-widget-border,#555);border-radius:8px;margin:10px 0;padding:9px 11px;}
  .appr .t{font-weight:600;font-size:12.5px;margin-bottom:6px;}
  .appr pre{max-height:160px;overflow:auto;background:var(--vscode-textCodeBlock-background);padding:6px 8px;border-radius:6px;font-size:11.5px;}
  .appr .btns{display:flex;gap:8px;justify-content:flex-end;margin-top:8px;}
  button{font-family:inherit;font-size:12px;border:none;border-radius:5px;padding:4px 12px;cursor:pointer;background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);}
  button.pri{background:var(--vscode-button-background);color:var(--vscode-button-foreground);}
  #bar{flex-shrink:0;padding:8px;border-top:1px solid var(--vscode-widget-border,#3333);display:flex;gap:6px;align-items:flex-end;}
  #in{flex:1;resize:none;min-height:34px;max-height:140px;background:var(--vscode-input-background);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,transparent);border-radius:6px;padding:7px 9px;font-family:inherit;font-size:13px;outline:none;}
  #in:focus{border-color:var(--vscode-focusBorder);}
  #meta{flex-shrink:0;padding:0 12px 6px;font-size:11px;color:var(--vscode-descriptionForeground);}
  .hint{padding:18px 14px;color:var(--vscode-descriptionForeground);line-height:1.8;font-size:12.5px;}
</style></head><body><div id="wrap">
<div id="msgs"><div class="hint">让 Agent 在这个工作区里干活：解释代码、改文件、跑命令。<br>右键选中代码 →「Agent：处理选中代码」，或直接在下面输入。<br>改动前会在<b>编辑器里打开原文↔改动后的 diff</b> 请你确认；点工具行里的文件名可<b>跳到编辑器对应位置</b>。</div></div>
<div id="meta"></div>
<div id="bar"><textarea id="in" placeholder="想让 Agent 做什么…（Enter 发送）"></textarea><button class="pri" id="send">发送</button></div>
</div>
<script nonce="${nonce}">
const vs = acquireVsCodeApi();
const msgs = document.getElementById("msgs"), input = document.getElementById("in"), sendBtn = document.getElementById("send"), meta = document.getElementById("meta");
let running = false, curBot = null;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function md(s) {
  let h = esc(s);
  h = h.replace(/\\u0060\\u0060\\u0060([\\s\\S]*?)\\u0060\\u0060\\u0060/g, (m, code) => "<pre>" + code.replace(/^[a-zA-Z0-9_-]*\\n/, "") + "</pre>");
  h = h.replace(/\\u0060([^\\u0060\\n]+)\\u0060/g, "<code>$1</code>");
  h = h.replace(/\\*\\*([^*]+)\\*\\*/g, "<b>$1</b>");
  return h.replace(/\\n/g, "<br>");
}
const scroll = () => { msgs.scrollTop = msgs.scrollHeight; };
function addUser(t) { const d = document.createElement("div"); d.className = "u"; d.textContent = t; msgs.appendChild(d); scroll(); }
function botEl() { if (!curBot) { curBot = document.createElement("div"); curBot.className = "b"; curBot.dataset.raw = ""; msgs.appendChild(curBot); } return curBot; }
function addTool(name, args) {
  const d = document.createElement("div"); d.className = "tool"; d.dataset.name = name;
  const p = args && args.path;
  d.textContent = "⚙ " + name + " " + (p || (args && args.command) || "").slice(0, 80);
  if (p) { d.dataset.path = p; d.classList.add("clk"); d.title = "点击在编辑器中打开"; d.addEventListener("click", () => vs.postMessage({ type: "openAt", path: d.dataset.path, line: 0 })); }
  msgs.appendChild(d); curBot = null; scroll(); return d;
}
function notice(t) { const d = document.createElement("div"); d.className = "notice"; d.textContent = t; msgs.appendChild(d); scroll(); }
function setRunning(r) { running = r; sendBtn.textContent = r ? "停止" : "发送"; sendBtn.classList.toggle("pri", !r); }
function send() {
  const t = input.value.trim();
  if (running) { vs.postMessage({ type: "interrupt" }); return; }
  if (!t) return;
  addUser(t); input.value = ""; curBot = null; setRunning(true);
  vs.postMessage({ type: "run", prompt: t });
}
sendBtn.addEventListener("click", send);
input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });
window.addEventListener("message", (e) => {
  const m = e.data;
  if (m.type === "started") { meta.textContent = (m.model || "") + " · " + (m.cwd || ""); return; }
  if (m.type === "prefill") { input.value = m.text || ""; input.focus(); if (m.autorun) send(); return; }
  if (m.type === "done") { setRunning(false); return; }
  if (m.type === "approval") {
    const d = document.createElement("div"); d.className = "appr";
    d.innerHTML = '<div class="t">' + esc(m.req && m.req.title || "需要确认") + '</div><pre>' + esc((m.req && m.req.detail || "").slice(0, 2000)) + '</pre><div class="btns"><button data-a="0">拒绝</button><button class="pri" data-a="1">允许</button></div>';
    d.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      vs.postMessage({ type: "approval-response", id: m.id, approved: b.dataset.a === "1" });
      d.querySelector(".btns").remove(); notice(b.dataset.a === "1" ? "✓ 已允许" : "✕ 已拒绝");
    }));
    msgs.appendChild(d); curBot = null; scroll(); return;
  }
  if (m.type !== "event") return;
  const ev = m.ev;
  if (ev.type === "text_delta") { const b = botEl(); b.dataset.raw += ev.text; b.innerHTML = md(b.dataset.raw); scroll(); }
  else if (ev.type === "text" && !curBot) { const b = botEl(); b.dataset.raw = ev.text; b.innerHTML = md(ev.text); scroll(); }
  else if (ev.type === "tool_call") addTool(ev.name, ev.args);
  else if (ev.type === "tool_result") { const rows = msgs.querySelectorAll('.tool[data-name="' + ev.name + '"]'); const r = rows[rows.length - 1]; if (r && !r.dataset.done) { r.dataset.done = 1; r.innerHTML += ev.ok ? ' <span class="ok">✓</span>' : ' <span class="err">✕</span>'; } }
  else if (ev.type === "notice") notice(ev.text);
  else if (ev.type === "compacted") notice("✨ 已自动整理记忆，无缝继续");
  else if (ev.type === "finish" && ev.reason === "error") notice("出错：" + (ev.error || "未知"));
  else if (ev.type === "finish" && ev.reason === "aborted") notice("已中断");
});
</script></body></html>`;
}

function activate(context) {
  const provider = new ChatProvider(context.extensionUri);
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(PROPOSED_SCHEME, proposedProvider), // 编辑器内联 diff 的“改动后”虚拟文档
    vscode.window.registerWebviewViewProvider("agentChat", provider, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand("agent.open", () => vscode.commands.executeCommand("agentChat.focus")),
    vscode.commands.registerCommand("agent.openAt", (p, line) => openAt(p, line, workspaceCwd())), // 跳转到文件某行
    vscode.commands.registerCommand("agent.askSelection", async () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed || ed.selection.isEmpty) return;
      const rel = vscode.workspace.asRelativePath(ed.document.uri);
      const text = ed.document.getText(ed.selection);
      await vscode.commands.executeCommand("agentChat.focus");
      provider.prefill("关于 " + rel + " 里选中的这段代码：\n```\n" + text.slice(0, 4000) + "\n```\n请解释它的作用，并指出可以改进的地方。", false);
    }),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("agent")) { disposeSession(sess); sess = null; ctxWinCache.clear(); } }),
  );
}
function deactivate() { disposeSession(sess); sess = null; }
module.exports = { activate, deactivate };

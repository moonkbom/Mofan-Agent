// Agent 桌面渲染层主脚本（自 index.html 外置，配合 CSP script-src 'self'）。
"use strict";

  const $ = (s, r = document) => r.getElementById ? r.getElementById(s) : r.querySelector(s);
  const el = (s, r = document) => r.querySelector(s);
  const V = window.Vendor || {};
  const api = window.agentAPI || {
    getInfo: async () => ({ model: "预览模式", cwd: "", settings: {}, projects: [] }),
    selectFolder: async () => null, openProject: async () => null, enterGeneral: async () => ({ cwd: "~/Mofan", general: true, model: "预览模型" }), transcribeAudio: async () => ({ ok: false, error: "预览模式不支持语音转写" }), setReasoning: async (l) => ({ ok: true, level: l }),
    discoverSearch: async (p) => ({ ok: true, items: [{ full_name: "anthropics/skills", name: "skills", owner: "anthropics", desc: "示例：热门技能仓库", stars: 1234, language: "Markdown", updated: "2026-07-01T00:00:00Z", url: "https://github.com/anthropics/skills" }, { full_name: "modelcontextprotocol/servers", name: "servers", owner: "modelcontextprotocol", desc: "示例：MCP 服务器合集", stars: 9876, language: "TypeScript", updated: "2026-07-05T00:00:00Z", url: "https://github.com/modelcontextprotocol/servers" }] }),
    discoverSkillFiles: async () => ({ ok: true, files: [{ name: "code-review.md", path: "skills/code-review.md" }] }),
    discoverInstallSkill: async () => ({ ok: true, name: "code-review" }),
    discoverInstallTool: async () => ({ ok: true, name: "demo", pkg: "demo-mcp" }),
    adVisualReview: async () => ({ ok: false, skipped: true, reason: "预览模式" }),
    listProjects: async () => [],
    listSessions: async () => [], searchSessions: async () => [], resumeSession: async () => null, newSession: async () => ({ id: null }), forkSession: async () => ({ id: "fork" }),
    getSettings: async () => ({}), setSettings: async (p) => p, listSkills: async () => [],
    listModels: async () => ({ current: "预览模型", models: ["预览模型"] }), setModel: async () => null,
    setConnection: async () => ({ connected: true, modelCount: 1, baseUrl: "http://127.0.0.1:8888/v1" }),
    optimizePrompt: async (t) => t, gitStatus: async () => ({ ok: false, reason: "预览模式（未连接后端）" }),
    readConfig: async () => ({ hooks: {}, mcp: {}, permissions: {} }), envInfo: async () => ({ env: {} }),
    listFiles: async (q) => ["src/", "src/tools/", "src/agent.ts", "src/llm.ts", "README.md", "package.json"].filter((f) => !q || f.includes(q)),
    getGoal: async () => "", setGoal: async (g) => g,
    getMemory: async () => "- 用户偏好用简体中文\n- 喜欢简洁的解释", setMemory: async () => true,
    compactContext: async () => ({ before: 20, after: 8, contextChars: 4200, contextBudget: 24000 }),
    getStatus: async () => ({ model: "预览模型", baseUrl: "http://127.0.0.1:8888/v1", cwd: "/Users/moon/bt", version: "0.1.0", contextChars: 4200, contextBudget: 24000, connected: true, modelCount: 1 }),
    listScheduled: async () => [], saveScheduled: async () => [], deleteScheduled: async () => [], runScheduledNow: async () => true,
    onScheduledRan() {}, onScheduledStatus() {},
    listMcp: async () => [], saveMcp: async () => true, deleteMcp: async () => true, reconnectMcp: async () => true,
    listMcpPrompts: async () => ([{ server: "notes", name: "review", description: "代码审查模板（来自 MCP）", args: [] }]),
    getMcpPrompt: async () => ({ ok: true, text: "请审查以下代码改动，重点关注安全与性能：\n\n<在此粘贴 diff>" }), onMcpUpdated() {},
    listAgents: async () => [], saveAgent: async () => true, deleteAgent: async () => true,
    getHooks: async () => ({ preToolUse: [], postToolUse: [] }), saveHooks: async () => true,
    getPermissions: async () => ({ allow: [], deny: [] }), savePermissions: async () => true,
    onOpenSettings() {}, onFilesDropped() {}, onDragState() {},
    rewindHistory: async () => true,
    browserLoad: async () => ({ ok: true }), browserBounds() {}, browserVisible() {}, browserNav() {}, onBrowserOpen() {}, onBrowserTitle() {},
    openIn: async () => true, exportConversation: async () => "/预览/对话.md",
    undoCount: async () => 0, undoChange: async () => ({ msg: "已撤销", remaining: 0 }),
    rewindCheckpoint: async () => ({ filesRestored: 2, hadCheckpoint: true }),
    saveHtml: async () => "/预览/分享.html",
    openLogs: async () => true,
    getRunCmd: async () => "npm test", runProject: async () => ({ ok: true, id: "bg9" }),
    addMemory: async () => true,
    listTree: async () => "src/\n  agent.ts\n  llm.ts\n  tools/\n    registry.ts\n    builtin.ts\ndesktop/\n  main.js\n  index.html\npackage.json\nREADME.md",
    readProjectFile: async (rel) => ({ ok: true, content: "// " + rel + "\nexport function demo(n) {\n  return n * 2;\n}\n" }),
    bgList: async () => ([{ id: "bg1", command: "npm run dev", done: false, code: null }, { id: "bg2", command: "python3 -m http.server 8000", done: true, code: 0 }]),
    bgOutput: async (id) => ({ found: true, command: id === "bg1" ? "npm run dev" : "python3 -m http.server 8000", output: "> dev server\nLocal:  http://localhost:5173/\nready in 412 ms", done: id !== "bg1", code: id === "bg1" ? null : 0 }),
    bgStop: async () => true,
    run() {}, interrupt() {}, onEvent() {}, onDone() {}, onApprovalRequest() {}, sendApproval() {},
    autodevMeta: async () => [], autodevQuestions: async () => ({ ok: false, questions: [] }), createProjectDir: async () => null,
    readImageBase64: async () => ({ ok: false }),
    listWorktrees: async () => [], createWorktree: async () => ({ ok: false }), mergeWorktree: async () => ({ ok: false }), discardWorktree: async () => ({ ok: false }), reviewNow: async () => ({ ok: false }),
    listTools: async () => [{ name: "readFile", description: "" }, { name: "webSearch", description: "" }, { name: "custom_mcp_tool", description: "来自 MCP 的演示工具" }],
    setGithubToken: async () => ({ ok: true }), getGithubStatus: async () => ({ connected: false, saved: false }),
    ghListRepos: async () => ({ ok: true, repos: [] }), ghCreateRepo: async () => ({ ok: true, url: "" }), ghSetVisibility: async () => ({ ok: true }), ghPushCurrent: async () => ({ ok: true, url: "" }),
    listProviderPresets: async () => [], addProviderPreset: async () => ({ ok: true, presets: [] }), deleteProviderPreset: async () => ({ ok: true, presets: [] }),
    amDivisions: async () => ({ ok: true, divisions: ["engineering", "design"] }), amList: async () => ({ ok: true, items: [{ file: "engineering-frontend-developer.md", stem: "engineering-frontend-developer", label: "Frontend Developer", installed: false }] }), amPreview: async () => ({ ok: true, text: "预览示例" }), amTranslate: async () => ({ ok: true, text: "中文预览示例" }), amInstall: async () => ({ ok: true }), amInstallCombo: async () => ({ ok: true, installed: ["a", "b"] }), amUninstall: async () => ({ ok: true }),
  };

  const state = {
    permMode: "default", model: "", models: [], cwd: "", projectName: "",
    projects: [], convs: [], activeConv: null, sawDelta: false, curMd: null, thinkingEl: null, filter: "", skills: [], pendingDiff: {}, attachments: [], renamingId: null, planOnce: false, goal: "",
    queue: [], qPaused: false, runningConvs: new Set(), viewDirty: false, hiddenUserTurns: 0,
    sideMode: "convs", // 左栏内容：convs=对话列表 | files=文件树（Codex 左栏 File Explorer）
    mcpPrompts: [],
    drafts: {}, // 每个对话/主页的输入框草稿（切走再切回来不丢）
    general: true, // 「普通对话」模式：没选任何项目，无项目的普通聊天（对齐 Codex）
  };
  // 草稿键：按当前视图（对话/主页）分开存，切对话互不覆盖。
  const draftKey = () => state.activeConv || "__home__";
  // 多任务并行：按对话判断运行状态（一个对话至多一个任务，不同对话可同时跑）。
  const isConvRunning = (id) => !!id && state.runningConvs.has(id);
  const anyRunning = () => state.runningConvs.size > 0;
  const activeRunning = () => isConvRunning(state.activeConv);
  // 全自动开发「就在你当前看的这个对话里」跑（未暂停）→ 发送键显示运行中。
  // 只按「对话」判，不按项目——否则同项目下所有对话(含新对话)都被标成运行中，导致跑着时开不了第二个对话。
  const adBusy = () => !!(state.autodev && !state.autodev.paused && state.autodev.convId && state.autodev.convId === state.activeConv);
  let attSeq = 0;
  const PERM = {
    default: { label: "默认", desc: "改动前征求你同意", warn: false },
    autoedit: { label: "自动审核", desc: "自动放行文件编辑，命令仍确认", warn: false },
    full: { label: "完全访问", desc: "不询问，直接编辑并联网执行", warn: true },
  };

  /* ── Markdown 管线 ── */
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  if (V.marked) V.marked.use({ breaks: true, gfm: true, renderer: { code(a, b) {
    const text = typeof a === "object" ? (a.text || "") : String(a || "");
    let lang = ((typeof a === "object" ? a.lang : b) || "").trim().split(/\s+/)[0];
    let body;
    try {
      if (lang && V.hljs.getLanguage(lang)) body = V.hljs.highlight(text, { language: lang }).value;
      else if (text.length < 20000) { const r = V.hljs.highlightAuto(text); body = r.value; if (!lang) lang = r.language || ""; }
      else body = escapeHtml(text);
    } catch { body = escapeHtml(text); }
    // ```diff 代码块：额外给「应用此补丁」按钮（对标 Codex/Cursor 的 Apply）——点了让 Agent 用编辑工具落盘并验证
    const applyBtn = (lang === "diff" || lang === "patch") ? '<button class="cb-apply">应用此补丁</button>' : "";
    return '<div class="codeblock"><div class="cb-h"><span>' + escapeHtml(lang || "code") + '</span>' + applyBtn + '<button class="cb-copy">复制</button></div><pre><code class="hljs">' + body + "</code></pre></div>";
  } } });
  const renderMd = (src) => { if (!V.marked) return "<p>" + escapeHtml(src) + "</p>"; let h = V.marked.parse(String(src)); if (V.DOMPurify) h = V.DOMPurify.sanitize(h); return h; };
  const colorizeDiff = (s) => escapeHtml(s).split("\n").map((l) => l.startsWith("+") ? '<span class="diff-add">' + l + "</span>" : l.startsWith("-") ? '<span class="diff-del">' + l + "</span>" : l).join("\n");
  // 看起来像 diff：有 +/- 行，或有 @@ hunk 头。
  function looksLikeDiff(s) { const t = String(s); return /(^|\n)@@ /.test(t) || (/(^|\n)[+\-]/.test(t) && /(^|\n)[+\-].*(^|\n)[+\-]/s.test(t)); }
  function diffStats(s) { let a = 0, d = 0; for (const l of String(s).split("\n")) { if (/^\+(?!\+\+)/.test(l)) a++; else if (/^-(?!--)/.test(l)) d++; } return { a, d }; }
  function renderDiff(s, filename) {
    const rows = String(s).split("\n").map((l) => {
      let cls = "ctx";
      if (l.startsWith("+++") || l.startsWith("---") || l.startsWith("diff ") || l.startsWith("index ")) cls = "meta";
      else if (l.startsWith("@@")) cls = "hunk";
      else if (l.startsWith("+")) cls = "add";
      else if (l.startsWith("-")) cls = "del";
      return '<span class="dl ' + cls + '">' + (escapeHtml(l) || " ") + "</span>";
    }).join("");
    const { a, d } = diffStats(s);
    const hd = '<div class="diff-hd"><span class="fn">' + escapeHtml(filename || "改动") + '</span><span class="adds">+' + a + '</span><span class="dels">−' + d + "</span></div>";
    return '<div class="diffblock">' + hd + '<div class="diff-body">' + rows + "</div></div>";
  }

  /* ── composer 实例（欢迎态 + 停靠态各一份，逻辑共享）── */
  const composers = [];
  let homeInst = null;
  function buildComposer(host) {
    host.appendChild($("composerTpl").content.cloneNode(true));
    const ta = el(".ta", host), send = el(".send", host), perm = el(".perm", host), model = el(".c-model", host);
    const add = el(".add", host), ctxRow = el(".ctx-row", host), attRow = el(".att-row", host);
    const inst = { host, ta, send, perm, model, ctxRow, attRow };
    ta.addEventListener("input", () => {
      ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 220) + "px"; syncSend(); updateAutocomplete(inst);
      state.drafts[draftKey()] = ta.value; // 存草稿（切走再切回来不丢）
      // # 开头 = 记忆模式提示（对标 Claude Code）
      const mem = /^#\s*/.test(ta.value) && ta.value.trim() !== "";
      const hn = el(".hint-normal", host), hm = el(".hint-mem", host);
      if (hn && hm) { hn.style.display = mem ? "none" : ""; hm.style.display = mem ? "" : "none"; }
    });
    // 建好输入框时恢复本视图的草稿（切走再切回来不丢）
    { const d = state.drafts[draftKey()]; if (d) { ta.value = d; setTimeout(() => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 220) + "px"; syncSend(); }, 0); } }
    // 粘贴：图片 → 图片附件（多模态）；长文本/日志 → 折叠成附件卡（避免刷屏，仿 Codex/ChatGPT）。
    ta.addEventListener("paste", (e) => {
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (const it of items) {
        if (it.kind === "file" && /^image\//.test(it.type)) {
          e.preventDefault();
          const f = it.getAsFile(); if (!f) return;
          const fr = new FileReader();
          fr.onload = () => { const m = String(fr.result).match(/^data:([^;]+);base64,(.*)$/); if (m) addImageAttachment(m[1], m[2], "粘贴的截图"); };
          fr.readAsDataURL(f);
          return;
        }
      }
      const t = (e.clipboardData && e.clipboardData.getData("text")) || "";
      if (t && (t.length > 1500 || t.split("\n").length > 20)) {
        e.preventDefault();
        addAttachment(t, "粘贴的文本");
      }
    });
    ta.addEventListener("keydown", (e) => {
      if (vimKey(inst, e)) return;
      if (acActive()) {
        if (e.key === "Escape") { e.preventDefault(); closeAc(); return; }
        if (e.key === "ArrowDown") { e.preventDefault(); moveHot(1); return; }
        if (e.key === "ArrowUp") { e.preventDefault(); moveHot(-1); return; }
        if (e.key === "Enter" && !e.shiftKey) { const hot = menu.querySelector(".ac-it.hot") || menu.querySelector(".ac-it"); if (hot) { e.preventDefault(); pickAc(hot); return; } }
      }
      if (e.key === "Enter" && !e.shiftKey) {
        // 发送快捷键（设置→常规→编辑器）：enter=回车发送/⌘回车换行；cmdenter=⌘回车发送/回车换行
        const cmdMode = state.settings.sendKey === "cmdenter";
        const withCmd = e.metaKey || e.ctrlKey;
        const isSend = cmdMode ? withCmd : !withCmd;
        if (!isSend) {
          if (!cmdMode && withCmd) { // Enter 模式下 ⌘Enter = 手动插入换行（textarea 默认不处理）
            e.preventDefault();
            const p = ta.selectionStart; ta.value = ta.value.slice(0, p) + "\n" + ta.value.slice(ta.selectionEnd);
            ta.selectionStart = ta.selectionEnd = p + 1; ta.dispatchEvent(new Event("input"));
          }
          return; // cmdenter 模式下普通回车走默认换行
        }
        e.preventDefault();
        if (trySaveMemory(inst)) return;
        if (activeRunning() || adBusy()) queueMessage(ta.value);
        else doSend(ta.value);
      }
    });
    send.addEventListener("click", () => {
      if (activeRunning()) { api.interrupt(state.activeConv); return; }
      if (adBusy()) { if (state.autodev.convId) api.interrupt(state.autodev.convId); return; } // 全自动开发在跑：停止键中断它当前那一步
      if (trySaveMemory(inst)) return;
      doSend(ta.value);
    });
    perm.addEventListener("click", (e) => openPermMenu(e.currentTarget));
    model.addEventListener("click", (e) => openModelMenu(e.currentTarget));
    add.addEventListener("click", (e) => { e.stopPropagation(); openAddMenu(e.currentTarget, inst); });
    el(".opt", host).addEventListener("click", () => optimizeText(inst));
    { const mb = el(".mic", host); if (mb) mb.addEventListener("click", () => toggleMic(inst)); }
    return inst;
  }
  async function optimizeText(inst) {
    const label = el(".opt-label", inst.host);
    // 二态：优化后按钮变「还原」，点一下换回原文（用户手动改过输入则自动退出还原态）
    if (inst.optOriginal != null) {
      inst.ta.value = inst.optOriginal; inst.optOriginal = null;
      label.textContent = "优化"; inst.ta.dispatchEvent(new Event("input")); inst.ta.focus(); return;
    }
    const text = inst.ta.value.trim();
    if (!text || activeRunning() || inst.optimizing) return;
    inst.optimizing = true;
    const btn = el(".opt", inst.host);
    label.textContent = "优化中…"; btn.classList.add("busy");
    try {
      const better = await api.optimizePrompt(text);
      if (better && better.trim() && better.trim() !== text) {
        inst.optOriginal = text;                       // 记住原文以便还原
        inst.ta.value = better.trim(); inst.ta.dispatchEvent(new Event("input"));
        label.textContent = "还原";
        const clear = () => { if (inst.optOriginal != null && inst.ta.value.trim() !== "" ) { inst.optOriginal = null; label.textContent = "优化"; } inst.ta.removeEventListener("input", clear); };
        setTimeout(() => inst.ta.addEventListener("input", clear), 0); // 用户再编辑即退出还原态
      } else { label.textContent = "优化"; }
    } catch (e) { console.warn("agent-ui", e); label.textContent = "优化"; } finally { inst.optimizing = false; btn.classList.remove("busy"); inst.ta.focus(); }
  }
  /* ── 语音输入：录音 → 发到当前连接的 /audio/transcriptions 转文字 → 插入输入框 ── */
  let micRec = null, micChunks = [], micStream = null, micInst = null, micBusy = false;
  function setMicUI(st) {
    for (const c of composers) { const b = el(".mic", c.host); if (!b) continue;
      b.classList.toggle("rec", st === "rec"); b.classList.toggle("busy", st === "busy");
      b.title = st === "rec" ? "点击停止并转写" : st === "busy" ? "转写中…" : "语音输入（说话转文字）";
    }
  }
  async function toggleMic(inst) {
    if (micBusy) return;
    if (micRec && micRec.state === "recording") { micRec.stop(); return; } // 再点一次 = 停止并转写
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { addNotice("此环境不支持麦克风录音", true); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { addNotice("拿不到麦克风：" + (e && e.message || e) + "（macOS 需在 系统设置 → 隐私与安全性 → 麦克风 里允许 Mofan）", true); return; }
    micStream = stream; micInst = inst; micChunks = [];
    let mime = "audio/webm";
    try { if (window.MediaRecorder && !MediaRecorder.isTypeSupported(mime)) mime = MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : ""; } catch (e) { mime = ""; }
    try { micRec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); }
    catch (e) { addNotice("录音初始化失败：" + (e && e.message || e), true); try { stream.getTracks().forEach((t) => t.stop()); } catch (e2) {} return; }
    micRec.ondataavailable = (ev) => { if (ev.data && ev.data.size) micChunks.push(ev.data); };
    micRec.onstop = async () => {
      try { micStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      const type = (micRec && micRec.mimeType) || mime || "audio/webm";
      const blob = new Blob(micChunks, { type }); micRec = null;
      if (!blob.size) { setMicUI("idle"); return; }
      micBusy = true; setMicUI("busy");
      try {
        const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).replace(/^data:[^,]+,/, "")); fr.onerror = rej; fr.readAsDataURL(blob); });
        const r = await api.transcribeAudio({ base64: b64, mime: type });
        if (r && r.ok && r.text) insertAtCursor(micInst || composers[composers.length - 1], r.text);
        else addNotice("语音转写失败：" + ((r && r.error) || "未知错误"), true);
      } catch (e) { addNotice("语音转写出错：" + (e && e.message || e), true); }
      finally { micBusy = false; setMicUI("idle"); }
    };
    micRec.start(); setMicUI("rec");
  }
  /* ── Vim 模式（子集）：Esc 进普通模式，h j k l 移动、i a o 插入、x dd 删除、0 $ w b G 跳转 ── */
  function vimSet(inst, normal) { inst.vimNormal = normal; const c = el(".composer", inst.host); if (c) c.classList.toggle("vim-normal", normal); }
  function vimKey(inst, e) {
    if (!state.settings.vimMode) return false;
    const ta = inst.ta;
    if (!inst.vimNormal) {
      if (e.key === "Escape" && !acActive()) { e.preventDefault(); e.stopPropagation(); vimSet(inst, true); return true; }
      return false;
    }
    if (e.key === "Enter" && !e.shiftKey) { vimSet(inst, false); return false; } // 普通模式回车 = 发送并回插入
    if (e.key === "Escape") return false; // 普通模式下放行 Esc（关面板等）
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    const v = ta.value, pos = ta.selectionStart;
    const lineStart = v.lastIndexOf("\n", pos - 1) + 1;
    let lineEnd = v.indexOf("\n", pos); if (lineEnd < 0) lineEnd = v.length;
    const set = (p) => { ta.selectionStart = ta.selectionEnd = Math.max(0, Math.min(v.length, p)); };
    const setVal = (nv, p) => { ta.value = nv; ta.dispatchEvent(new Event("input")); ta.selectionStart = ta.selectionEnd = Math.max(0, Math.min(nv.length, p)); };
    let handled = true;
    const pending = inst.vimPending || ""; inst.vimPending = "";
    if (pending === "d" && e.key === "d") { const cut = lineEnd < v.length ? lineEnd + 1 : lineEnd; setVal(v.slice(0, lineStart) + v.slice(cut), Math.min(lineStart, v.length)); }
    else if (pending === "g" && e.key === "g") { set(0); }
    else switch (e.key) {
      case "h": set(pos - 1); break;
      case "l": set(pos + 1); break;
      case "j": { const col = pos - lineStart; const ns = lineEnd < v.length ? lineEnd + 1 : lineStart; let ne = v.indexOf("\n", ns); if (ne < 0) ne = v.length; set(Math.min(ns + col, ne)); break; }
      case "k": { const col = pos - lineStart; const pe = lineStart - 1; if (pe >= 0) { const ps = v.lastIndexOf("\n", pe - 1) + 1; set(Math.min(ps + col, pe)); } break; }
      case "0": set(lineStart); break;
      case "$": set(lineEnd); break;
      case "w": { const m = v.slice(pos).match(/^\S*\s+/); set(m ? pos + m[0].length : v.length); break; }
      case "b": { const before = v.slice(0, pos).replace(/\s+$/, ""); const idx = Math.max(before.lastIndexOf(" "), before.lastIndexOf("\n")); set(idx + 1); break; }
      case "i": vimSet(inst, false); break;
      case "a": set(pos + 1); vimSet(inst, false); break;
      case "A": set(lineEnd); vimSet(inst, false); break;
      case "I": set(lineStart); vimSet(inst, false); break;
      case "o": setVal(v.slice(0, lineEnd) + "\n" + v.slice(lineEnd), lineEnd + 1); vimSet(inst, false); break;
      case "O": setVal(v.slice(0, lineStart) + "\n" + v.slice(lineStart), lineStart); vimSet(inst, false); break;
      case "x": if (pos < lineEnd) setVal(v.slice(0, pos) + v.slice(pos + 1), pos); break;
      case "D": setVal(v.slice(0, pos) + v.slice(lineEnd), pos); break;
      case "G": set(v.length); break;
      case "d": case "g": inst.vimPending = e.key; break;
      case "u": try { document.execCommand("undo"); } catch (e) { console.warn("agent-ui", e); } break;
      default: handled = e.key.length === 1; // 吞掉其它可打印键，避免普通模式误输入
    }
    if (handled) { e.preventDefault(); e.stopPropagation(); }
    return handled;
  }
  function mountHome() { homeInst = buildComposer($("homeComposer")); composers.splice(0, composers.length, homeInst); }
  function mountDock() { $("dockComposer").innerHTML = ""; const dock = buildComposer($("dockComposer")); composers.splice(0, composers.length, homeInst, dock); paintComposerMeta(); }
  function syncSend() {
    const hasAtt = state.attachments.length > 0;
    // 正看着运行中的对话，或本项目全自动开发正在跑 → 显示停止键（呼吸圈）；否则正常显示发送。
    const stopMode = activeRunning() || adBusy();
    for (const c of composers) {
      c.send.disabled = stopMode ? false : (c.ta.value.trim() === "" && !hasAtt);
      el(".i-send", c.host).style.display = stopMode ? "none" : "block";
      el(".i-stop", c.host).style.display = stopMode ? "block" : "none";
      c.send.title = stopMode ? "停止" : "发送";
      c.ta.placeholder = stopMode ? "Agent 正在干活…输入消息，回车加入队列" : "随心输入，或输入 / 调用技能";
    }
  }
  /* ── 附件（粘贴长文本 / 拖大文件 / 图片截图）── */
  function addAttachment(content, kind) {
    const lines = content.split("\n").length;
    state.attachments.push({ id: ++attSeq, kind: kind || "文本", content, lines, chars: content.length });
    renderAttachments();
  }
  // 图片附件：随消息走多模态通道（需当前模型支持视觉，如 oMLX 上的 VL 模型）。
  function addImageAttachment(mime, data, name) {
    const isVideo = /^video\//.test(String(mime || ""));
    state.attachments.push({ id: ++attSeq, kind: name || (isVideo ? "视频" : "图片"), image: true, video: isVideo, mime, data, kb: Math.max(1, Math.round((data.length * 3) / 4 / 1024)) });
    renderAttachments();
  }
  function removeAttachment(id) { state.attachments = state.attachments.filter((a) => a.id !== id); renderAttachments(); }
  function renderAttachments() {
    const atts = state.attachments;
    const html = atts.map((a) =>
      '<div class="att-chip"><span class="ai">' + (a.video ? "🎬" : a.image ? "🖼️" : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M13 2v6h6M6 2h8l6 6v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/></svg>') + '</span>' +
      '<div class="am"><div class="at">' + escapeHtml(a.kind) + '</div><div class="ad">' + (a.image ? (a.video ? "视频 · " : "图片 · ") + a.kb + " KB" : a.lines + " 行 · " + a.chars + " 字符") + '</div></div>' +
      '<button class="ax" data-att="' + a.id + '" title="移除"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>').join("");
    for (const c of composers) {
      c.attRow.innerHTML = html; c.attRow.style.display = atts.length ? "flex" : "none";
      c.attRow.querySelectorAll("[data-att]").forEach((b) => b.addEventListener("click", () => removeAttachment(+b.dataset.att)));
    }
    syncSend();
  }
  function paintComposerMeta() {
    for (const c of composers) {
      const p = PERM[state.permMode];
      c.perm.className = "c-pill perm" + (p.warn ? " warn" : "");
      c.perm.innerHTML = (p.warn ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L1 21h22L12 2zm0 6l7.5 13h-15L12 8zm-1 4v4h2v-4h-2zm0 5v2h2v-2h-2z"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V6z"/></svg>') +
        "<span>" + p.label + '</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:11px;height:11px"><path d="M6 9l6 6 6-6"/></svg>';
      const short = (state.model || "").replace(/^.*\//, "").slice(0, 22);
      const autoTag = state.modelMode === "auto" ? '<span class="mtag auto" title="自动模式：本地写代码，API 审查找问题、本地修">⚡自动</span>' : "";
      // 实时引擎指示：API 接管期间整个芯片切换成一行琥珀脉动显示（不叠标签、不换行），结束自动切回。
      c.model.innerHTML = state.engine
        ? '<span class="apirun-live" title="现在正由 API 模型干活，结束后自动回到本地模型">⚡' + escapeHtml((state.engine.label || "API") + " · " + (state.engine.phase || "工作") + "中") + "</span>"
        : '<span class="mtag">模型</span><span>' + escapeHtml(short || "模型") + '</span>' + autoTag + '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>';
      // 工作区切换已挪到顶栏芯片（点顶栏「普通对话/项目名」即可切）；输入框只在开了「计划模式」时才出现这一行，
      // 平时不占高度 —— 让输入框像 Claude Code 一样默认紧凑，仅在有内容（计划/附件）时才伸展。
      const planChip = state.planOnce ? '<span class="ctx-chip plan-chip"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 11l3 3 8-8M4 7h6M4 12h4M4 17h8"/></svg>计划模式<button class="chip-x" title="取消">✕</button></span>' : "";
      c.ctxRow.style.display = planChip ? "flex" : "none"; c.ctxRow.innerHTML = planChip;
      const x = el(".plan-chip .chip-x", c.ctxRow); if (x) x.addEventListener("click", () => { state.planOnce = false; paintComposerMeta(); });
    }
    // 输入框下方提示：随连接真实变化（本地=数据不出机；API=会发到远端）
    const local = !state.baseUrl || /127\.0\.0\.1|localhost|0\.0\.0\.0/.test(state.baseUrl);
    const modeTail = state.modelMode === "auto" ? " · ⚡自动审查" : "";
    document.querySelectorAll(".hint-normal").forEach((hn) => {
      hn.textContent = (local ? "本地模型 · 数据不出机" : "API 模型 · 数据发往远端服务") + modeTail + " · Enter 发送，Shift+Enter 换行";
    });
    syncSend();
  }

  /* ── 弹出菜单 ── */
  const menu = $("menu");
  function openMenu(anchor, html, above) {
    menu.innerHTML = html; menu.classList.add("show");
    const r = anchor.getBoundingClientRect(), m = menu.getBoundingClientRect();
    let top = above ? r.top - m.height - 8 : r.bottom + 8;
    let left = Math.min(r.left, window.innerWidth - m.width - 12);
    menu.style.top = Math.max(12, top) + "px"; menu.style.left = Math.max(12, left) + "px";
  }
  const closeMenu = () => menu.classList.remove("show");
  document.addEventListener("click", (e) => { if (!menu.contains(e.target) && !e.target.closest(".perm,.c-model,.selectbox,.cwd-chip")) closeMenu(); });
  function openPermMenu(anchor) {
    const html = Object.entries(PERM).map(([k, v]) =>
      '<div class="menu-item ' + (state.permMode === k ? "sel" : "") + '" data-perm="' + k + '"><span class="mi-check">✓</span><div class="mi-main"><div class="mi-t">' +
      (v.warn ? '<svg class="wi" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L1 21h22L12 2zm-1 6h2v6h-2zm0 8h2v2h-2z"/></svg>' : "") + v.label + '</div><div class="mi-d">' + v.desc + "</div></div></div>").join("");
    openMenu(anchor, html, true);
    menu.querySelectorAll("[data-perm]").forEach((it) => it.addEventListener("click", () => {
      state.permMode = it.dataset.perm; api.setSettings({ permMode: state.permMode }); paintComposerMeta(); closeMenu();
    }));
  }
  async function openModelMenu(anchor) {
    // 列出「设置→连接」里加的所有连接（每个=一个可直接切换的模型）+ 当前连接下可选的其他模型。
    let profs = [], mm = null;
    try { const r = await api.listConnProfiles(); profs = (r && r.profiles) || []; } catch (e) { console.warn("agent-ui", e); }
    try { mm = await (api.getModelMode ? api.getModelMode() : null); } catch (e) { console.warn("agent-ui", e); }
    const isActive = (p) => p.baseUrl === state.baseUrl && (!p.model || p.model === state.model);
    // 顶部：自动模式开关（本地写 · API 审查 · 本地修）。和「全自动开发」无关——这只是让当前普通对话多一道 API 审查。
    const autoOn = (mm ? mm.mode : state.modelMode) === "auto";
    const hasReviewer = !!(mm && mm.reviewerProfile);
    const rv = (mm && mm.reasoningEffort) || ""; // 当前模型自己的推理级别（按模型各记一份）
    const rvModel = ((mm && mm.reasoningModel) || state.model || "").replace(/^.*\//, "").slice(0, 20);
    let html = '<div class="ac-hd">对话模式</div>' +
      '<div class="menu-item" data-auto="1"><span class="mi-ic">⚡</span><div class="mi-main"><div class="mi-t">自动模式</div><div class="mi-d">' + (autoOn && !hasReviewer ? "⚠ 已开但未设审查模型，去设置指定" : "本地写代码 · API 审查找问题 · 本地修") + '</div></div><span class="mi-switch ' + (autoOn ? "on" : "off") + '">' + (autoOn ? "开" : "关") + '</span></div>' +
      // 推理级别：按【当前这个模型】单独记；让模型想深一点（high）还是快一点（low）。服务器需支持 reasoning_effort，不支持会自动忽略。
      '<div class="ac-hd">推理级别 · 仅「' + escapeHtml(rvModel || "当前模型") + '」（高=最深，服务器需支持）</div>' +
      '<div class="rseg" data-rseg>' + [["", "默认"], ["low", "低"], ["medium", "中"], ["high", "高"]].map(([v, l]) =>
        '<button data-rv="' + v + '" class="' + (rv === v ? "on" : "") + '">' + l + '</button>').join("") + '</div>' +
      '<div class="menu-sep"></div>';
    if (profs.length) {
      html += '<div class="ac-hd">连接 / 模型（设置→连接 添加）</div>';
      html += profs.map((p) => '<div class="menu-item ' + (isActive(p) ? "sel" : "") + '" data-prof="' + p.id + '"><span class="mi-check">✓</span><div class="mi-main"><div class="mi-t">' + escapeHtml(p.name) + '</div><div class="mi-d">' + escapeHtml((p.model || "未指定模型").replace(/^.*\//, "")) + (isLocalUrl(p.baseUrl) ? " · 本地" : (p.hasKey ? " · 🔑" : "")) + '</div></div></div>').join("");
    }
    const models = (state.models || []).filter(Boolean);
    if (models.length > 1) {
      html += '<div class="ac-hd">当前连接下的其他模型</div>';
      html += models.map((m) => '<div class="menu-item ' + (m === state.model ? "sel" : "") + '" data-model="' + escapeHtml(m) + '"><span class="mi-check">✓</span><div class="mi-main"><div class="mi-t">' + escapeHtml(m.replace(/^.*\//, "")) + '</div></div></div>').join("");
    }
    if (!html) html = '<div class="mi-d" style="padding:8px 10px">还没有可选模型 —— 去「设置→连接」添加</div>';
    openMenu(anchor, html, true);
    // 自动模式开关：直接在对话里开/关，不必去设置。关掉后就是普通单模型对话。
    const at = el('[data-auto]', menu);
    if (at) at.addEventListener("click", async () => {
      const next = autoOn ? "single" : "auto"; closeMenu();
      try { await api.setModelMode({ mode: next }); } catch (e) { console.warn("agent-ui", e); }
      state.modelMode = next; paintComposerMeta();
      if (next === "auto" && !hasReviewer) toast("已开自动模式（仅当前项目），但未指定审查模型 —— 去「设置 → 模型模式」选一个", true);
      else toast(next === "auto" ? "⚡ 已开启自动模式（仅当前项目）" : "已切回普通模式（仅当前项目，别的项目不受影响）");
    });
    // 推理级别：点分档即生效（菜单不关，便于对比），设错也无妨——服务器不支持会自动忽略。
    menu.querySelectorAll("[data-rseg] button").forEach((b) => b.addEventListener("click", async (e) => {
      e.stopPropagation();
      menu.querySelectorAll("[data-rseg] button").forEach((x) => x.classList.toggle("on", x === b));
      const v = b.dataset.rv || "";
      let r = null; try { r = await api.setReasoning(v); } catch (err) { console.warn("agent-ui", err); }
      const mname = ((r && r.model) || state.model || "").replace(/^.*\//, "").slice(0, 20);
      toast(v ? "🧠 「" + mname + "」推理级别：" + b.textContent + "（仅此模型）" : "「" + mname + "」推理级别：默认", false);
    }));
    // 点连接档案 → 切换整套连接（地址+模型+密钥），并记成本项目专属模型
    menu.querySelectorAll("[data-prof]").forEach((it) => it.addEventListener("click", async () => {
      closeMenu(); const id = it.dataset.prof, name = (el(".mi-t", it) || {}).textContent || "";
      const r = await api.switchConnProfile(id);
      if (r && r.ok !== false) {
        state.model = r.model || state.model; state.baseUrl = r.baseUrl || state.baseUrl;
        try { const mm = await api.listModels(); state.models = mm.models || []; if (mm.current) state.model = mm.current; } catch (e) { console.warn("agent-ui", e); }
        paintComposerMeta(); const am = document.getElementById("acctModel"); if (am) am.textContent = state.model;
        toast("已切到「" + name + "」" + (r.connected ? "" : " ⚠ 没测通，检查密钥/地址"), !r.connected);
      } else toast("切换失败", true);
    }));
    // 点当前连接下的模型 → 只换模型
    menu.querySelectorAll("[data-model]").forEach((it) => it.addEventListener("click", async () => {
      closeMenu(); const m = it.dataset.model; if (m === state.model) return;
      const r = await api.setModel(m); if (r) { state.model = r.model; paintComposerMeta(); const am = document.getElementById("acctModel"); if (am) am.textContent = state.model; }
    }));
  }
  // 点输入框下方的项目芯片：换文件夹 / 新建项目 / 切到最近项目。
  function openCwdMenu(anchor, above) {
    const recents = (state.projects || []).filter((p) => p.path !== state.cwd).slice(0, 6);
    let html = '<div class="ac-hd">工作区</div>' +
      '<div class="menu-item add-it' + (state.general ? " sel" : "") + '" data-cwd="general"><span class="mi-ic">💬</span><div class="mi-main"><div class="mi-t">普通对话</div><div class="mi-d">无项目的普通聊天（写文件落在 ~/Mofan）</div></div></div>' +
      '<div class="menu-item add-it" data-cwd="switch"><span class="mi-ic">📁</span><div class="mi-main"><div class="mi-t">打开已有文件夹</div><div class="mi-d">选一个文件夹作当前项目（可在对话框里「新建文件夹」）</div></div></div>' +
      '<div class="menu-item add-it" data-cwd="new"><span class="mi-ic">🚀</span><div class="mi-main"><div class="mi-t">新建项目</div><div class="mi-d">建一个新项目（可全自动开发 / 二次开发）</div></div></div>';
    if (recents.length) html += '<div class="ac-hd">最近项目</div>' + recents.map((p) => '<div class="menu-item" data-recent="' + escapeHtml(p.path) + '"><span class="mi-ic">📂</span><div class="mi-main"><div class="mi-t">' + escapeHtml(p.name || p.path.split("/").pop()) + '</div></div></div>').join("");
    openMenu(anchor, html, above !== false); // 顶栏在最上面，传 above=false 让菜单往下弹
    const gn = el('[data-cwd="general"]', menu); if (gn) gn.addEventListener("click", () => { closeMenu(); enterGeneral(); });
    const sw = el('[data-cwd="switch"]', menu); if (sw) sw.addEventListener("click", async () => { closeMenu(); const r = await api.selectFolder(); if (r) onProjectSwitched(r); });
    const nw = el('[data-cwd="new"]', menu); if (nw) nw.addEventListener("click", () => { closeMenu(); openAutodevWizard(); });
    menu.querySelectorAll("[data-recent]").forEach((it) => it.addEventListener("click", async () => { closeMenu(); const r = await api.openProject(it.dataset.recent); if (r) onProjectSwitched(r); }));
  }
  // 切到「普通对话」通用桶：无项目的普通聊天，显示通用桶自己的会话。
  async function enterGeneral() {
    const r = await api.enterGeneral(); if (!r) return;
    state.general = true; state.cwd = r.cwd; state.projectName = ""; state.activeConv = null;
    if (r.model) state.model = r.model;
    state.goal = (await api.getGoal()) || "";
    try { const mm = await api.listModels(); state.models = mm.models || []; if (mm.current) state.model = mm.current; } catch (e) { console.warn("agent-ui", e); }
    try { const m = await (api.getModelMode ? api.getModelMode() : null); if (m) state.modelMode = m.mode || "single"; } catch (e) { console.warn("agent-ui", e); } // 自动模式按项目各记，切工作区要刷新 ⚡ 标签
    updateHero(); renderProjects(); paintComposerMeta(); goHome(); refreshConvs(); renderTopbar(); adBar();
  }

  /* ── 输入框自动补全：/ 技能 与 @ 文件（仿 Claude Code / Codex）── */
  let acMode = null, acInst = null, acToken = null; // acToken: {start,len} @提及的位置
  const acActive = () => acMode && menu.classList.contains("show");
  function moveHot(dir) {
    const items = [...menu.querySelectorAll(".ac-it")]; if (!items.length) return;
    let i = items.findIndex((x) => x.classList.contains("hot")); i = (i + dir + items.length) % items.length;
    items.forEach((x, k) => x.classList.toggle("hot", k === i));
    items[i].scrollIntoView({ block: "nearest" });
  }
  async function updateAutocomplete(inst) {
    const ta = inst.ta;
    const sm = /^\/([A-Za-z0-9-]*)$/.exec(ta.value);
    if (sm) { showSlashMenu(inst, sm[1]); return; }
    const before = ta.value.slice(0, ta.selectionStart == null ? ta.value.length : ta.selectionStart);
    const mm = /(^|\s)@([^\s@]*)$/.exec(before);
    if (mm) { await showMentionMenu(inst, mm[2], ta.selectionStart - mm[2].length - 1, mm[2].length + 1); return; }
    closeAc();
  }
  function slashCommands() {
    return [
      { name: "compact", desc: "压缩当前对话，可指定重点保留什么", run: () => openCompactModal() },
      { name: "undo", desc: "撤销 Agent 上次的文件改动", run: async () => { const r = await api.undoChange(); if (r && r.msg) addNotice("↩ " + r.msg); refreshUndo(); } },
      { name: "new", desc: "开一个新对话", run: async () => { await api.newSession(); state.activeConv = null; goHome(); refreshConvs(); } },
      { name: "export", desc: "导出当前对话为 Markdown", run: async () => { const p = await api.exportConversation(); if (p) addNotice("已导出对话到：" + p); } },
      { name: "browser", desc: "打开内置浏览器", run: () => openBrowser() },
      { name: "plan", desc: "计划模式：下一条只研究、不改动", run: () => { state.planOnce = true; paintComposerMeta(); } },
      { name: "goal", desc: "设置 Agent 的长期目标", run: () => openGoalModal() },
      { name: "schedule", desc: "定时任务", run: () => openScheduledPanel() },
      { name: "settings", desc: "打开设置", run: () => openSettings() },
    ];
  }
  function showSlashMenu(inst, query) {
    const q = (query || "").toLowerCase();
    const cmds = slashCommands().filter((c) => c.name.toLowerCase().includes(q) || (q && c.desc.toLowerCase().includes(q)));
    const skills = state.skills.filter((s) => s.name.toLowerCase().includes(q));
    if (!cmds.length && !skills.length && !(state.mcpPrompts || []).length) { closeAc(); return; }
    acMode = "slash"; acInst = inst;
    let html = "";
    if (cmds.length) html += '<div class="ac-hd">命令 · ↑↓ 选择 · 回车执行</div>' + cmds.map((c, i) =>
      '<div class="menu-item ac-it' + (i === 0 ? " hot" : "") + '" data-cmd="' + c.name + '"><span class="mi-check">/</span><div class="mi-main"><div class="mi-t">' + c.name + '</div><div class="mi-d">' + escapeHtml(c.desc) + "</div></div></div>").join("");
    if (skills.length) html += '<div class="ac-hd">技能</div>' + skills.map((s, i) =>
      '<div class="menu-item ac-it' + (!cmds.length && i === 0 ? " hot" : "") + '" data-val="' + escapeHtml(s.name) + '"><span class="mi-check">/</span><div class="mi-main"><div class="mi-t">' + escapeHtml(s.name) + '</div><div class="mi-d">' + escapeHtml(s.description || "") + "</div></div></div>").join("");
    const mcpPrompts = (state.mcpPrompts || []).filter((p) => (p.server + ":" + p.name).toLowerCase().includes(q) || (q && (p.description || "").toLowerCase().includes(q)));
    if (mcpPrompts.length) html += '<div class="ac-hd">MCP 提示词</div>' + mcpPrompts.map((p) =>
      '<div class="menu-item ac-it" data-mcp-prompt="' + escapeHtml(p.server) + '::' + escapeHtml(p.name) + '"><span class="mi-check">⌘</span><div class="mi-main"><div class="mi-t">' + escapeHtml(p.server + ":" + p.name) + '</div><div class="mi-d">' + escapeHtml(p.description || "MCP 提示词模板") + "</div></div></div>").join("");
    openMenu(inst.perm, html, true);
    menu.querySelectorAll(".ac-it").forEach((it) => it.addEventListener("click", () => pickAc(it)));
  }
  async function showMentionMenu(inst, query, start, len) {
    let files = [];
    try { files = await api.listFiles(query); } catch (e) { console.warn("agent-ui", e); }
    if (!files || !files.length) { closeAc(); return; }
    acMode = "mention"; acInst = inst; acToken = { start, len };
    const fileIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="width:14px;height:14px"><path d="M13 2v6h6M6 2h8l6 6v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/></svg>';
    const dirIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" style="width:14px;height:14px"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
    const html = '<div class="ac-hd">引用文件/目录 · ↑↓ 选择 · 回车确认</div>' + files.slice(0, 30).map((f, i) => {
      const isDir = f.endsWith("/"); const clean = isDir ? f.slice(0, -1) : f;
      const name = clean.split("/").pop() + (isDir ? "/" : ""); const dir = clean.slice(0, clean.length - clean.split("/").pop().length);
      return '<div class="menu-item ac-it' + (i === 0 ? " hot" : "") + '" data-val="' + escapeHtml(f) + '"><span class="mi-check">' + (isDir ? dirIcon : fileIcon) + '</span><div class="mi-main"><div class="mi-t">' + escapeHtml(name) + '</div><div class="mi-d">' + escapeHtml(dir || "根目录") + "</div></div></div>";
    }).join("");
    openMenu(inst.perm, html, true);
    menu.querySelectorAll(".ac-it").forEach((it) => it.addEventListener("click", () => pickAc(it)));
  }
  function pickAc(itemEl) {
    if (!acInst) return;
    const ta = acInst.ta;
    if (itemEl.dataset.mcpPrompt) { // MCP 提示词：取正文插入输入框（可编辑后再发）
      const [srv, pname] = itemEl.dataset.mcpPrompt.split("::");
      closeAc();
      api.getMcpPrompt(srv, pname).then((r) => {
        if (r && r.ok && r.text) { ta.value = r.text; ta.focus(); ta.dispatchEvent(new Event("input")); ta.setSelectionRange(ta.value.length, ta.value.length); }
        else addNotice("取 MCP 提示词失败：" + ((r && r.error) || "未知错误"), true);
      });
      return;
    }
    if (itemEl.dataset.cmd) { // 内置命令：清空输入并直接执行
      const cmd = slashCommands().find((c) => c.name === itemEl.dataset.cmd);
      ta.value = ""; ta.dispatchEvent(new Event("input")); closeAc();
      if (cmd) cmd.run(); ta.focus(); return;
    }
    const val = itemEl.dataset.val;
    if (acMode === "slash") { ta.value = "/" + val + " "; }
    else if (acMode === "mention" && acToken) {
      const v = ta.value; ta.value = v.slice(0, acToken.start) + "@" + val + " " + v.slice(acToken.start + acToken.len);
    }
    ta.focus(); ta.dispatchEvent(new Event("input")); closeAc();
  }
  function closeAc() { acMode = null; acInst = null; acToken = null; closeMenu(); }
  function insertMention(path) {
    const inst = composers[composers.length - 1]; if (!inst) return;
    const ta = inst.ta; const cur = ta.value; const pad = cur && !/\s$/.test(cur) ? " " : "";
    ta.value = cur + pad + "@" + path + " "; ta.focus(); ta.dispatchEvent(new Event("input"));
  }
  function insertAtCursor(inst, str) {
    const ta = inst.ta; const s = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
    const pre = ta.value.slice(0, s), post = ta.value.slice(s);
    const pad = pre && !/\s$/.test(pre) ? " " : "";
    ta.value = pre + pad + str + post; ta.focus();
    const pos = (pre + pad + str).length; ta.setSelectionRange(pos, pos);
    ta.dispatchEvent(new Event("input"));
  }
  // ＋ 添加菜单（仿 Codex）：引用文件 / 切换文件夹 / 计划模式 / 技能。
  function openAddMenu(anchor, inst) {
    const ic = {
      file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M13 2v6h6M6 2h8l6 6v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/></svg>',
      folder: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 6.5C3 5.7 3.7 5 4.5 5h4l2 2h9c.8 0 1.5.7 1.5 1.5v9c0 .8-.7 1.5-1.5 1.5h-15C3.7 19 3 18.3 3 17.5v-11z"/></svg>',
      plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 11l3 3 8-8M4 7h6M4 12h4M4 17h8"/></svg>',
      skill: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6 4.5 2.3 7.1L12 16.7 5.7 21l2.3-7.1-6-4.5h7.6z"/></svg>',
    };
    ic.goal = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>';
    ic.compact = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 9l4-4M4 9h4M4 9V5M20 15l-4 4M20 15h-4M20 15v4M15 4l-3 3M9 20l3-3"/></svg>';
    ic.review = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>';
    ic.media = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>';
    ic.autodev = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 2c2.5 2.5 4 5.5 4 9a4 4 0 0 1-8 0c0-3.5 1.5-6.5 4-9z"/><path d="M9 19h6M10 22h4"/></svg>';
    ic.chat = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.38 8.38 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.38 8.38 0 0 1 21 11.5z"/></svg>';
    // 工作区/自动化入口统一收在这：普通对话 / 切换文件夹 / 全自动开发，都在 ＋ 里，界面别处不再重复。
    const items = [
      ["general", ic.chat, "普通对话", "无项目的普通聊天（切回通用工作区，写文件落 ~/Mofan）"],
      ["folder", ic.folder, "切换项目文件夹", "选择 Agent 的工作目录（也可新建）"],
      ["autodev", ic.autodev, "全自动开发（继续 / 开始）", "接上本项目没跑完的自动开发；没有进度就开一个新的"],
      ["media", ic.media, "附加图片 / 视频", "让模型直接看图、或读整段视频（需模型支持，如 MiMo）"],
      ["mention", ic.file, "引用文件 / 文件夹", "把内容直接带进对话"],
      ["goal", ic.goal, "目标", "设置 Agent 将持续努力实现的目标"],
      ["plan", ic.plan, "计划模式", "只读研究并给出计划，不改动"],
      ["review", ic.review, "审查当前改动", "让审查模型读工作区 diff、列出必须修的问题"],
      ["compact", ic.compact, "压缩上下文", "把当前对话摘要化，腾出上下文空间"],
      ["skill", ic.skill, "调用技能", "用一套专家指令完成任务"],
    ];
    const html = '<div class="ac-hd">添加</div>' + items.map(([act, icon, t, d]) =>
      '<div class="menu-item add-it" data-act="' + act + '"><span class="mi-ic">' + icon + '</span><div class="mi-main"><div class="mi-t">' + t + '</div><div class="mi-d">' + d + "</div></div></div>").join("");
    openMenu(anchor, html, true);
    el('[data-act="media"]', menu).addEventListener("click", () => {
      closeMenu();
      const fi = document.createElement("input");
      fi.type = "file"; fi.accept = "image/*,video/*"; fi.multiple = true; fi.style.display = "none";
      fi.addEventListener("change", () => {
        for (const f of fi.files || []) {
          const isVid = /^video\//.test(f.type);
          if (f.size > (isVid ? 36 : 8) * 1024 * 1024) { addNotice((f.name || "文件") + " 过大（图片≤8MB / 视频≤36MB）——" + (isVid ? "视频请先压缩或截取片段" : "请压缩后再试"), true); continue; }
          const fr = new FileReader();
          fr.onload = () => { const m = String(fr.result).match(/^data:([^;]+);base64,(.*)$/); if (m) addImageAttachment(m[1], m[2], f.name || (isVid ? "视频" : "图片")); };
          fr.readAsDataURL(f);
        }
        fi.remove();
      });
      document.body.appendChild(fi); fi.click();
    });
    el('[data-act="general"]', menu).addEventListener("click", () => { closeMenu(); enterGeneral(); });
    el('[data-act="autodev"]', menu).addEventListener("click", () => { closeMenu(); adResumeOrStart(); });
    el('[data-act="mention"]', menu).addEventListener("click", () => { closeMenu(); insertAtCursor(inst, "@"); });
    el('[data-act="folder"]', menu).addEventListener("click", () => { closeMenu(); api.selectFolder().then(onProjectSwitched); });
    el('[data-act="skill"]', menu).addEventListener("click", () => { closeMenu(); insertAtCursor(inst, "/"); });
    el('[data-act="plan"]', menu).addEventListener("click", () => { closeMenu(); state.planOnce = true; paintComposerMeta(); inst.ta.focus(); });
    el('[data-act="goal"]', menu).addEventListener("click", () => { closeMenu(); openGoalModal(); });
    el('[data-act="compact"]', menu).addEventListener("click", () => { closeMenu(); openCompactModal(); });
    el('[data-act="review"]', menu).addEventListener("click", async () => {
      closeMenu(); goChat(); addNotice("🔍 正在审查当前工作区改动…");
      const r = await (api.reviewNow ? api.reviewNow() : null);
      if (!r || !r.ok) { addNotice("审查失败：" + ((r && r.error) || "此版本不支持"), true); return; }
      if (r.pass) addNotice("✅ " + r.by + " 审查通过：当前改动没有发现必须修的问题");
      else botStatic("**🔍 " + r.by + " 审查发现的问题**\n\n" + r.text + "\n\n_直接回复「修复这些问题」即可让我处理。_");
    });
  }
  function openCompactModal() {
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    ov.innerHTML = '<div class="modal"><div class="modal-h">压缩当前对话</div>' +
      '<div class="modal-b"><p class="modal-desc">把较早的对话整理成摘要，腾出上下文空间。可以告诉它压缩时要重点保留什么（留空则按默认规则）。</p>' +
      '<input class="modal-in" type="text" placeholder="例如：保留所有改过的文件路径和报错信息（可留空）"></div>' +
      '<div class="modal-f"><button class="btn ghost" data-x>取消</button><button class="btn primary" data-go>压缩</button></div></div>';
    document.body.appendChild(ov);
    const inp = el(".modal-in", ov); setTimeout(() => inp.focus(), 0);
    const close = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    document.addEventListener("keydown", function esc(e) { if (!document.body.contains(ov)) { document.removeEventListener("keydown", esc); return; } if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
    const go = async () => { const t = inp.value.trim(); close(); const r = await api.compactContext(t || undefined); addNotice("已压缩当前对话：" + r.before + " 条 → " + r.after + " 条" + (t ? "（已按你的要求重点保留）" : "")); };
    el("[data-x]", ov).addEventListener("click", close);
    el("[data-go]", ov).addEventListener("click", go);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  }
  // 应用内单行输入弹窗（替代 Electron 里被禁用的 window.prompt）。返回 Promise<string|null>。
  function promptModal(title, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const ov = document.createElement("div"); ov.className = "modal-overlay";
      ov.innerHTML = '<div class="modal"><div class="modal-h">' + escapeHtml(title) + '</div>' +
        '<div class="modal-b">' + (opts.desc ? '<p class="modal-desc">' + escapeHtml(opts.desc) + '</p>' : "") +
        '<input class="mcp-in modal-input" placeholder="' + escapeHtml(opts.placeholder || "") + '" value="' + escapeHtml(opts.value || "") + '"></div>' +
        '<div class="modal-f"><button class="btn ghost" data-x>取消</button><button class="btn primary" data-ok>' + escapeHtml(opts.ok || "确定") + '</button></div></div>';
      document.body.appendChild(ov);
      const inp = el(".modal-input", ov); setTimeout(() => { inp.focus(); inp.select(); }, 0);
      let done = false;
      const finish = (v) => { if (done) return; done = true; ov.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
      function onKey(e) { if (e.key === "Escape") finish(null); else if (e.key === "Enter") { e.preventDefault(); finish(inp.value.trim() || null); } }
      document.addEventListener("keydown", onKey);
      ov.addEventListener("click", (e) => { if (e.target === ov) finish(null); });
      el("[data-x]", ov).addEventListener("click", () => finish(null));
      el("[data-ok]", ov).addEventListener("click", () => finish(inp.value.trim() || null));
    });
  }

  /* ── 全自动开发流水线（人只管开头输需求，之后全自动直到人工验收）──
     阶段：0 写需求书 → 1 定方案搭骨架 → 2 拆解开发计划 → 3 逐项实现（循环）→ 4 整体验收。
     每个阶段是一次普通 run，天然享受验证闭环 / 卡死探测 / 自动模式的 API 审查与接手。 */
  const AD_STAGES = ["写需求书", "定方案搭骨架", "拆解开发计划", "逐项开发实现", "整体验收"];
  const AD_STAGES_X = ["梳理需求", "摸清现有代码", "拆解开发计划", "逐项开发实现", "整体验收"]; // 二次开发模式
  const adStageLabel = (ad) => (ad && ad.existing ? AD_STAGES_X : AD_STAGES)[ad.stage];
  const AD_CAP = 60; // 里程碑循环上限，防失控
  const AD_RULES = "\n\n【全自动模式规则】你在全自动开发流水线中，没有人会回答你的问题：拿不准的决定自己拿主意并在文档里记下理由；缺资料就用 webSearch / webFetch 自己上网调研；每一步都要实际运行验证；绝不以提问收尾。";
  function adPrompt(ad) {
    if (ad.existing) {
      // 二次开发：在【现有项目】上新增/改进功能，先摸清现状，不新建骨架、不破坏原有功能。
      if (ad.stage === 0) return "这是在【现有项目】上做二次开发，以下是需求访谈结果：\n\n" + ad.spec + "\n\n请把要新增/改进的功能整理成一份《新增需求》写入 docs/新增需求.md，包含：要做什么、为什么、涉及现有项目的哪些部分、验收标准。本阶段只写文档，不改代码。" + AD_RULES;
      if (ad.stage === 1) return "通读当前这个【现有项目】的代码：技术栈与依赖、目录结构与核心模块职责、命名与架构约定、代码风格。把这些梳理成《现状梳理》写入 docs/现状梳理.md，并指出新增功能应接入到哪里。本阶段只调研 + 写文档，不改代码、不搭新骨架（项目已存在）。" + AD_RULES;
      if (ad.stage === 2) return "读 docs/新增需求.md 和 docs/现状梳理.md，把新增开发工作拆成有序里程碑清单写入 docs/开发计划.md：每行一项，格式「- [ ] 编号 标题：做什么，怎么验证」；按依赖顺序排列；每项小到一轮能完成并验证；务必复用现有模块、遵循现有约定，不重复造轮子；若新增功能含界面，必须包含体验完整性项（空状态/加载态/错误态/响应式，与现有风格一致）；最后一项固定为「- [ ] 整体联调自测（含回归：不破坏原有功能）」。本阶段只写计划。" + AD_RULES;
      if (ad.stage === 3) return "打开 docs/开发计划.md，找到最靠前的未勾选项（- [ ]），只完成这一项：严格遵循现有代码的结构、风格与约定，复用已有模块，不破坏现有功能；项目若配了 lint/类型检查/测试，必须全部通过；实际运行验证通过后把该项勾成 - [x]，再 git commit 本项改动。只做这一项，做完即收尾。" + AD_RULES;
      return "里程碑已全部完成，做整体验收：1) 跑完整构建和全部测试（含原有测试，确认没破坏原有功能）；2) 实际启动应用，把《新增需求》逐条实测；3) 结果写入 docs/验收报告.md；4) 若发现【必须修】的问题（功能坏了/回归/明显缺陷），把每个问题作为新的未勾选项追加到 docs/开发计划.md 末尾（格式「- [ ] 验收修复：问题描述，怎么验证」），本阶段不修，只登记；5) git commit 收尾。" + AD_RULES;
    }
    if (ad.stage === 0) return "这是一个全自动开发项目，以下是需求访谈结果：\n\n" + ad.spec + "\n\n请整理成一份完整的《需求书》写入 docs/需求书.md，包含：一句话定位、目标用户、功能清单（P0/P1/P2 分级）、页面或模块划分、数据与存储方案、验收标准。本阶段只写文档，不写代码。" + AD_RULES;
    if (ad.stage === 1) return "读 docs/需求书.md，确定技术方案并搭好可运行的项目骨架。" + (ad.hint ? "\n" + ad.hint : "") + "\n要求：git init 并完成首次提交；安装依赖；建好目录结构和最小可运行入口；配好工程化底座——代码检查(lint)、格式化、类型检查（用 TS 则 strict）、测试脚手架 + 至少 1 个冒烟测试，并把这些写成 package.json scripts（或等价物）；把「怎么安装/运行/构建/检查」写进 README.md；最后实际跑一次构建或启动命令 + 一次 lint/测试，确认骨架和质量门都真的能跑。" + AD_RULES;
    if (ad.stage === 2) return "读 docs/需求书.md、docs/项目蓝图.md 和当前项目结构，把剩余全部开发工作拆成有序的里程碑清单写入 docs/开发计划.md：每行一项，格式「- [ ] 编号 标题：做什么，怎么验证」；按依赖顺序排列、P0 靠前；每项要小到一轮就能完成并验证；必须包含蓝图【体验完整性清单】里的每一条（空状态/加载态/错误态/移动端响应式/键盘可达/交互反馈——各自成项或并入相关功能项，不许漏）；最后两项固定为「- [ ] 体验完整性自查（对照蓝图清单逐条过）」和「- [ ] 整体联调自测」。本阶段只写计划，不开始实现。" + AD_RULES;
    if (ad.stage === 3) return "打开 docs/开发计划.md，找到最靠前的未勾选项（- [ ]），只完成这一项：对照需求书和 docs/项目蓝图.md 的设计系统实现它（配色/字号/间距/组件样式必须用蓝图的设计令牌，不许随手写样式）；lint/类型检查/测试必须全绿；实际运行验证通过后把该项勾成 - [x]，然后 git commit 本项改动。只做这一项，做完即收尾。" + AD_RULES;
    return "开发计划的里程碑已全部完成，现在做整体验收：1) 跑完整构建、全部测试、lint 和类型检查（必须全绿）；2) 实际启动应用，把需求书里的 P0 功能逐条实测，并对照蓝图【体验完整性清单】逐条检查（空态/加载态/错误态/响应式/键盘/反馈）；3) 把结果写入 docs/验收报告.md（完成了什么、每项怎么验证的、已知限制、后续建议）；4) 若发现【必须修】的问题（功能坏了/清单缺项/明显缺陷），把每个问题作为新的未勾选项追加到 docs/开发计划.md 末尾（格式「- [ ] 验收修复：问题描述，怎么验证」），本阶段不修，只登记；5) 确保 README.md 有零基础也能照做的运行步骤；6) git commit 收尾。" + AD_RULES;
  }
  function adSave() { try { if (state.autodev) localStorage.setItem("autodev", JSON.stringify(Object.assign({}, state.autodev, { cwd: state.cwd }))); else localStorage.removeItem("autodev"); } catch (e) { console.warn("agent-ui", e); } }
  function adBar() {
    const bar = $("autodevBar"); if (!bar) return;
    const ad = state.autodev;
    // 没有自动开发，或它属于「别的项目」→ 当前项目视图不显示横幅（流水线仍在它自己项目后台跑，切回去才显示）。
    if (!ad || ad.dir !== state.cwd) { bar.className = ""; bar.innerHTML = ""; syncSend(); return; }
    bar.className = "show";
    const stage3 = ad.stage === 3 ? "（" + (ad.curItem ? escapeHtml(ad.curItem) + (typeof ad.leftN === "number" ? " · 剩 " + ad.leftN + " 项" : "") : "第 " + (ad.iter + 1) + " 项") + "）" : "";
    bar.innerHTML = '<div class="ad-strip' + (ad.paused ? " paused" : "") + '"><span>🤖</span><span class="ad-t">' + (ad.existing ? "二次开发" : "全自动开发") + " · " + escapeHtml(ad.name) + '</span><span class="ad-s">阶段 ' + (ad.stage + 1) + "/5 " + adStageLabel(ad) + stage3 + (ad.paused ? " · ⏸ 已暂停" : "") + '</span>' + (ad.paused ? '<button class="pill-mini" data-ad="go">继续</button>' : "") + '<button class="pill-mini" data-ad="stop">停止</button></div>';
    const go = bar.querySelector('[data-ad="go"]');
    if (go) go.addEventListener("click", () => { const a = state.autodev; if (!a || activeRunning()) return; a.paused = false; a.retry = 0; adSave(); adKick(); });
    bar.querySelector('[data-ad="stop"]').addEventListener("click", () => {
      if (activeRunning()) api.interrupt(state.activeConv || undefined);
      else if (ad.convId) api.interrupt(ad.convId); // 后台续跑时也能真正中断当前那一步
      adFinish("已停止全自动开发。项目文件都在 " + state.cwd + "，随时可以在对话里继续。");
    });
    syncSend(); // 横幅每次刷新都让发送键跟着同步「运行中」状态
  }
  // 从开发计划里取「最靠前的未勾选项」的短名（去掉冒号后的实现细节），显示在横幅上——让用户看清正在做计划的哪一项、还剩几项。
  function adItemName(content) {
    const m = content.match(/^\s*[-*] \[ \]\s*(.+)$/m);
    if (!m) return "";
    let t = m[1].trim().replace(/[*_`]/g, "");
    const c = t.search(/[:：]/); if (c > 0) t = t.slice(0, c).trim();
    return t.length > 28 ? t.slice(0, 28) + "…" : t;
  }
  async function adRefreshCurItem() {
    const ad = state.autodev; if (!ad || ad.stage !== 3) return;
    try {
      const r = await api.readProjectFile("docs/开发计划.md", ad.dir || undefined);
      if (r && r.ok && r.content) {
        ad.curItem = adItemName(r.content);
        ad.leftN = (r.content.match(/^\s*[-*] \[ \]/gm) || []).length;
        ad.doneN = (r.content.match(/^\s*[-*] \[[xX]\]/gm) || []).length;
        adBar();
      }
    } catch (e) { /* 读不到就维持原样 */ }
  }
  // 结束（完成/停止共用）：清状态并恢复启动前的权限档位。
  function adFinish(msg) {
    const ad = state.autodev; state.autodev = null; adSave(); adBar();
    if (ad && ad.prevPerm && ad.prevPerm !== "full") { state.permMode = ad.prevPerm; api.setSettings({ permMode: ad.prevPerm }); paintComposerMeta(); }
    if (msg) addNotice(msg);
  }
  function adKick(customPrompt) {
    const ad = state.autodev; if (!ad || ad.paused) return;
    adBar();
    if (ad.stage === 3) adRefreshCurItem(); // 阶段3：把横幅刷成真实的「当前计划项 · 剩 N 项」
    const dir = ad.dir || state.cwd; // 全自动开发始终跑在它自己的项目，哪怕用户切去看别的项目
    const prompt = customPrompt || adPrompt(ad); // customPrompt：视觉走查修复等插入任务，不改阶段
    // 自动开发绑定到「第一次运行时那个对话」（run_started 里绑 ad.convId），之后所有阶段一直复用同一个对话，
    // 不再每步新建对话；切走了就在那个对话里后台续跑（事件按 convId 过滤，绝不串进你当前看的对话）。
    if (!ad.convId || ad.convId === state.activeConv) { doSend._dir = dir; try { doSend(prompt); } finally { doSend._dir = null; } }
    else {
      state.runningConvs.add(ad.convId); renderConvs();
      api.run(prompt, "chat", "full", ad.convId, undefined, dir);
    }
  }
  async function adAdvance(reason) {
    const ad = state.autodev; if (!ad || ad.paused) return;
    if (reason === "error" || reason === "aborted") {
      // 出错先自动重试（最多 2 次）再暂停 —— 临时性故障（断网/服务抖动）不需要人来点；手动中断才立即暂停。
      if (reason === "error" && (ad.retry || 0) < 2) {
        ad.retry = (ad.retry || 0) + 1; adSave();
        addNotice("⚠ 本阶段出错，自动重试（第 " + ad.retry + "/2 次）…", true);
        adKick(); return;
      }
      ad.paused = true; adSave(); adBar();
      addNotice(reason === "error" ? "自动开发连续出错，已暂停。修好问题后点横幅上的「继续」重试当前阶段。" : "已手动中断，自动开发暂停。点横幅上的「继续」恢复。", true);
      return;
    }
    ad.retry = 0;
    if (ad.stage < 3) { ad.stage++; ad.iter = 0; adSave(); adKick(); return; }
    if (ad.stage === 3) {
      ad.iter++;
      const r = await api.readProjectFile("docs/开发计划.md", ad.dir || undefined);
      if (!r || !r.ok) { ad.paused = true; adSave(); adBar(); addNotice("读不到 docs/开发计划.md，自动开发已暂停（点「继续」重试）。", true); return; }
      const left = (r.content.match(/^\s*[-*] \[ \]/gm) || []).length;
      if (left > 0 && ad.iter >= AD_CAP) { ad.paused = true; adSave(); adBar(); addNotice("里程碑循环已达 " + AD_CAP + " 次上限，先暂停。点「继续」接着跑。", true); return; }
      if (left > 0) { adSave(); adKick(); return; }
      // 里程碑全勾完 → 视觉走查（审查模型看截图挑质感问题，最多 2 轮），过了才进验收。
      if (api.adVisualReview && (ad.vr || 0) < 2) {
        addNotice("👁 里程碑完成，视觉走查中（截图给审查模型看质感）…");
        let vr = null; try { vr = await api.adVisualReview(ad.dir || state.cwd); } catch (e) { console.warn("agent-ui", e); }
        if (vr && vr.ok && !vr.pass && vr.text) {
          ad.vr = (ad.vr || 0) + 1; adSave();
          addNotice("🎨 视觉走查（" + (vr.by || "审查模型") + "）发现质感问题，自动修复（第 " + ad.vr + "/2 轮）…");
          adKick("视觉走查（设计评审看了页面截图）发现以下必须修的问题，逐条修复：\n\n" + vr.text + "\n\n要求：修复时严格用 docs/项目蓝图.md 的设计令牌；改完实际打开页面确认效果，然后 git commit。只修这些问题，修完即收尾。" + AD_RULES);
          return;
        }
        if (vr && vr.ok && vr.pass) addNotice("✅ 视觉走查通过（" + (vr.by || "审查模型") + "）：质感达标。");
        else if (vr && vr.skipped && !ad.vrNoted) { ad.vrNoted = 1; addNotice("视觉走查跳过：" + (vr.reason || "不适用") + "。"); }
      }
      ad.stage = 4; adSave(); adKick(); return;
    }
    // 阶段4（验收）完成：验收若登记了「验收修复」未勾选项 → 自动返工回阶段3（最多 2 轮），修完再验。
    {
      const r4 = await api.readProjectFile("docs/开发计划.md", ad.dir || undefined);
      const left4 = r4 && r4.ok ? (r4.content.match(/^\s*[-*] \[ \]/gm) || []).length : 0;
      if (left4 > 0 && (ad.acceptRounds || 0) < 2) {
        ad.acceptRounds = (ad.acceptRounds || 0) + 1;
        ad.stage = 3; adSave();
        addNotice("🔁 验收发现 " + left4 + " 个必须修的问题，自动返工（第 " + ad.acceptRounds + "/2 轮）…");
        adKick(); return;
      }
      if (left4 > 0) addNotice("⚠ 验收仍有 " + left4 + " 个未修项（已达返工上限），详见 docs/开发计划.md 和验收报告。", true);
    }
    adFinish("🎉 全自动开发完成！请做最终人工验收：docs/验收报告.md 写了做了什么、每项怎么验证；README.md 有运行步骤。打开项目试用吧。");
  }
  // 断点续跑：真实进度写在 docs/开发计划.md 的勾选里。哪怕内存状态/横幅丢了（重启、切项目、链路中断），
  // 只要当前项目的计划里还有未勾选项，就重建自动开发状态（阶段3）挂成「已暂停」，让用户点「继续」接着跑。
  // 断点续跑：以项目文件为准判断做到哪一步（最可靠），localStorage 存档只作最早期兜底。任何阶段停了都能点「继续」接着跑。
  async function adDetectResumable() {
    if (state.autodev) return; // 已有活动/暂停的自动开发，不重复挂
    const readDoc = async (p) => { try { const r = await api.readProjectFile(p); return (r && r.ok && r.content) ? r.content : null; } catch (e) { return null; } };
    // 竞态防护：检测过程里有 await，期间可能刚启动了一个自动开发（wizard 设了 state.autodev+adSave）。
    // 若已存在活动的自动开发，绝不覆盖它（否则会把「正在跑」错标成「已暂停」）。
    const hang = (stage, extra, notice) => { if (state.autodev) return; state.autodev = Object.assign({ stage, iter: 0, spec: "", name: state.projectName, dir: state.cwd, convId: null, paused: true, retry: 0, resumed: true }, extra); adSave(); adBar(); addNotice(notice, true); };
    // ① 逐项实现：docs/开发计划.md 还有未勾选项 → 从阶段4恢复（全勾完 = 完工，不提示）。
    const planC = await readDoc("docs/开发计划.md");
    if (planC) {
      const left = (planC.match(/^\s*[-*] \[ \]/gm) || []).length;
      const done = (planC.match(/^\s*[-*] \[[xX]\]/gm) || []).length;
      if (left <= 0) return; // 全部完工
      const existing = !!(await readDoc("docs/新增需求.md"));
      hang(3, { existing, curItem: adItemName(planC), leftN: left, doneN: done }, "检测到「" + state.projectName + "」有未完成的自动开发计划（已完成 " + done + " 项，剩 " + left + " 项，下一项：" + (adItemName(planC) || "?") + "）。点上方横幅的「继续」即可接着自动跑完。");
      return;
    }
    // ② 需求书已有：骨架搭了没？有 package.json/骨架 → 阶段2 拆计划；没搭 → 回阶段1 定方案搭骨架（别跳过骨架）。
    const newReq = await readDoc("docs/新增需求.md");
    if (newReq || await readDoc("docs/需求书.md")) {
      const hasSkeleton = !!(await readDoc("package.json")) || !!(await readDoc("index.html")) || !!(await readDoc("README.md"));
      if (hasSkeleton) hang(2, { existing: !!newReq }, "检测到「" + state.projectName + "」已写好需求、搭好骨架，还差「拆计划 → 逐项实现」。点上方横幅的「继续」接着跑。");
      else hang(1, { existing: !!newReq }, "检测到「" + state.projectName + "」已写好需求书，还没搭项目骨架。点上方横幅的「继续」从「定方案搭骨架」接着跑。");
      return;
    }
    // ③ 更早期（需求书都还没写好）：靠 localStorage 存档恢复。
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem("autodev") || "null"); } catch (e) {}
    if (state.autodev) return; // 竞态防护：await 期间刚启动了自动开发就别覆盖成「已暂停」
    if (saved && saved.cwd === state.cwd && typeof saved.stage === "number" && saved.stage < 2) {
      state.autodev = Object.assign(saved, { paused: true, convId: null, retry: 0 }); // convId 置空 → 点「继续」是前台跑、看得见输出
      adBar(); addNotice("检测到「" + state.projectName + "」有未完成的全自动开发（阶段 " + (saved.stage + 1) + "/5 " + adStageLabel(saved) + "），已暂停待命。点上方横幅的「继续」接着跑。", true);
    }
  }
  // 「+」菜单入口：随时随地把本项目接入全自动开发。先向后端核实真有没有在跑（清掉界面残留的假"运行中"），
  // 真在跑就打开它的对话看进度；没在跑就以「项目文件」为准判断，有未完成就接着跑、没有（完工）就开向导。
  async function adResumeOrStart() {
    if (!state.projectName || !state.cwd) { openAutodevWizard(); return; } // 还没打开项目 → 让向导引导（新建）
    goChat();
    // 后端权威：到底有没有真在跑的任务。界面里残留的"运行中"标记（幽灵）会把用户堵死，这里据实清掉。
    let activeConvIds = [];
    try { const st = await api.runsActive(); activeConvIds = (st && st.convIds) || []; } catch (e) { console.warn("agent-ui", e); }
    for (const id of [...state.runningConvs]) { if (!activeConvIds.includes(id)) state.runningConvs.delete(id); } // 删掉后端已不在跑的假标记
    const adConv = state.autodev && state.autodev.convId;
    if (adConv && activeConvIds.includes(adConv)) {
      // 真在跑 → 打开它那个对话，让用户看见进度（而不是干说一句）
      if (adConv !== state.activeConv) { try { await openConv(adConv); } catch (e) { console.warn("agent-ui", e); } }
      addNotice("这个项目的全自动开发正在跑，已切到它的对话，往下看进度。"); return;
    }
    // 没在真跑 → 清掉残留状态，回到干净可启动
    state.autodev = null; setPhase(null); hideThinking(); adBar(); syncSend();
    await adDetectResumable();
    if (state.autodev) {
      state.autodev.paused = false; state.autodev.retry = 0;
      state.autodev.prevPerm = state.autodev.prevPerm || state.permMode;
      state.permMode = "full"; api.setSettings({ permMode: "full" }); paintComposerMeta();
      adSave(); adKick(); addNotice("▶️ 已接上「" + state.projectName + "」的自动开发，继续往下跑。");
      return;
    }
    // 没有未完成进度（很可能已完工）→ 开向导，引导「二次开发」在现有代码上加新功能。
    addNotice("「" + state.projectName + "」没有未完成的自动开发进度（可能已完工）。要在现有代码上加新功能，请在弹窗里选「二次开发」。", true);
    openAutodevWizard();
  }
  async function openAutodevWizard() {
    const metas = (await api.autodevMeta()) || [];
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    const modal = document.createElement("div"); modal.className = "modal ad-modal"; ov.appendChild(modal); document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    // 是否有一个真实项目已打开（二次开发用当前项目）；有项目名即视为已打开
    const curProjOpen = !!(state.projectName && state.cwd);
    let idea = "", typeId = "auto", name = "", questions = [], existing = false;
    function step1() {
      modal.innerHTML = '<div class="modal-h">🚀 全自动开发 · 第 1 步｜说想法</div><div class="modal-b">' +
        '<div class="mode-seg" id="adMode" style="margin-bottom:12px"><button data-x2="0" class="' + (!existing ? "on" : "") + '"><div class="mm-t">新建项目</div><div class="mm-d">从零建一个全新项目</div></button>' +
        '<button data-x2="1" class="' + (existing ? "on" : "") + '"' + (curProjOpen ? "" : " disabled title=\"先在左侧打开一个项目\"") + '><div class="mm-t">二次开发</div><div class="mm-d">' + (curProjOpen ? "在当前项目「" + escapeHtml(state.projectName) + "」上加功能" : "（先打开一个项目）") + '</div></button></div>' +
        '<p class="modal-desc">' + (existing ? "用你的话说要给<b>当前项目</b>新增/改进什么。之后<b>全程自动</b>：梳理需求 → 摸清现有代码 → 拆计划 → 逐项实现 → 验收（不破坏原有功能）。" : "用你自己的话说想做什么，越具体越好。之后<b>全程自动</b>：需求书 → 搭骨架 → 拆计划 → 逐项实现 → 验收。") + '</p>' +
        '<textarea class="modal-ta" id="adIdea" rows="4" placeholder="' + (existing ? "例如：给这个项目加一个用户评论功能，支持点赞和回复" : "例如：我想要一个记账网站，能记每天的收支，月底看分类统计图") + '"></textarea>' +
        '<div class="ad-row"><label>项目类型</label><select class="mm-select" id="adType">' + metas.map((t) => '<option value="' + t.id + '"' + (t.id === typeId ? " selected" : "") + ">" + escapeHtml(t.label) + "</option>").join("") + '</select></div>' +
        (existing ? "" : '<div class="ad-row"><label>项目名字</label><input class="mcp-in" id="adName" placeholder="给项目起个名（用来建文件夹），如：记账本" value="' + escapeHtml(name) + '"></div>') +
        '</div><div class="modal-f"><button class="btn ghost" data-x>取消</button><button class="btn primary" data-next>下一步：生成访谈问题</button></div>';
      el("#adIdea", modal).value = idea;
      modal.querySelectorAll("#adMode button").forEach((b) => b.addEventListener("click", () => { if (b.hasAttribute("disabled")) return; idea = (el("#adIdea", modal) || {}).value || idea; existing = b.dataset.x2 === "1"; step1(); }));
      el("[data-x]", modal).addEventListener("click", close);
      el("[data-next]", modal).addEventListener("click", async () => {
        idea = el("#adIdea", modal).value.trim(); typeId = el("#adType", modal).value; const nEl = el("#adName", modal); name = nEl ? nEl.value.trim() : "";
        if (!idea) { el("#adIdea", modal).focus(); return; }
        const btn = el("[data-next]", modal); btn.disabled = true; btn.textContent = "正在出题…";
        const qIdea = existing ? "（这是在一个现有项目上做二次开发，只针对要新增/改进的功能出澄清问题，别问从零建项目的问题）\n" + idea : idea;
        const r = await api.autodevQuestions({ idea: qIdea, type: typeId });
        questions = (r && r.questions) || [];
        if (!questions.length) { btn.disabled = false; btn.textContent = "下一步：生成访谈问题"; addNotice("出题失败，请重试", true); return; }
        step2();
      });
      setTimeout(() => el("#adIdea", modal).focus(), 0);
    }
    function step2() {
      modal.innerHTML = '<div class="modal-h">🚀 全自动开发 · 第 2 步｜答问题</div><div class="modal-b">' +
        '<p class="modal-desc">回答下面几个问题（<b>不想答的留空</b>，Agent 会自己拿主意）。点「开始」之后就不需要你了，做完叫你验收。</p>' +
        questions.map((x, i) => '<div class="ad-q"><div class="ad-qt">' + (i + 1) + ". " + escapeHtml(x.q) + '</div><textarea class="modal-ta ad-a" rows="2" placeholder="' + escapeHtml(x.hint || "留空 = Agent 自行决定") + '"></textarea></div>').join("") +
        '<p class="modal-desc ad-warn">⚠️ 全自动模式会' + (existing ? "在<b>当前项目「" + escapeHtml(state.projectName || "") + "」</b>里" : "在新建的项目文件夹里") + '自动写文件、执行命令（权限=完全访问，只限该项目）。' + (existing ? "会遵循现有代码、尽量不破坏原有功能，但仍建议先 git 提交/备份。" : "") + '过程随时可点「停止」。</p>' +
        '</div><div class="modal-f"><button class="btn ghost" data-back>上一步</button><button class="btn primary" data-go>🚀 开始' + (existing ? "二次开发" : "全自动开发") + '</button></div>';
      el("[data-back]", modal).addEventListener("click", step1);
      el("[data-go]", modal).addEventListener("click", async () => {
        const answers = [...modal.querySelectorAll(".ad-a")].map((t) => t.value.trim());
        const btn = el("[data-go]", modal); btn.disabled = true;
        const meta = metas.find((t) => t.id === typeId) || { label: "自动判断", hint: "" };
        const qa = questions.map((x, i) => "Q" + (i + 1) + "：" + x.q + "\nA：" + (answers[i] || "（未回答——由你决定，并在文档里记下选择理由）")).join("\n");
        let pname, spec;
        if (existing) {
          // 二次开发：用当前已打开的项目，不新建文件夹
          pname = state.projectName || (state.cwd || "").split("/").pop() || "当前项目";
          spec = "【在现有项目上二次开发】" + pname + "\n【核心想法】\n" + idea + "\n\n【需求访谈】\n" + qa;
        } else {
          btn.textContent = "正在创建项目…";
          pname = name || idea.slice(0, 12);
          const r = await api.createProjectDir(pname);
          if (!r) { btn.disabled = false; btn.textContent = "🚀 开始全自动开发"; addNotice("创建项目文件夹失败", true); return; }
          spec = "【项目名】" + pname + "\n【项目类型】" + meta.label + "\n【核心想法】\n" + idea + "\n\n【需求访谈】\n" + qa;
          await onProjectSwitched(r);
        }
        close();
        state.autodev = { stage: 0, iter: 0, spec, name: pname, hint: meta.hint || "", existing, dir: state.cwd, convId: null, prevPerm: state.permMode, paused: false };
        state.permMode = "full"; api.setSettings({ permMode: "full" }); paintComposerMeta();
        adSave(); adKick();
        addNotice((existing ? "🔧 二次开发已启动：" : "🤖 全自动开发已启动：") + pname + "。可以去干别的，做完这里会出验收报告。");
      });
    }
    step1();
  }

  // 连接档案的模型选择器：先弹窗再窗内加载该服务的模型列表，成功点选即存，失败在窗内明示原因。
  async function openProfileModelPicker(profileId) {
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    ov.innerHTML = '<div class="modal"><div class="modal-h">选择这个连接使用的模型</div>' +
      '<div class="modal-b" style="max-height:50vh;overflow:auto"><p class="modal-desc" id="mdlStatus">正在获取该服务的模型列表…</p><div class="mdl-list" id="mdlList"></div></div>' +
      '<div class="modal-f"><button class="btn ghost" data-x>关闭</button></div></div>';
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    el("[data-x]", ov).addEventListener("click", close);
    const r = await (api.listProfileModels ? api.listProfileModels(profileId) : null);
    if (!document.body.contains(ov)) return;
    const stEl = el("#mdlStatus", ov);
    if (!r || !r.ok) {
      if (stEl) { stEl.style.color = "var(--red)"; stEl.textContent = "✕ 拿不到模型列表：" + ((r && r.error) || "此版本不支持") + "。若是 401（密钥无效），请在下方重新填 API Key 后点「保存为连接」用同名覆盖。"; }
      return;
    }
    if (stEl) stEl.textContent = "审查 / 接手会用选中的模型（推荐推理最强的档，如 pro / reasoner，别选 flash）。";
    el("#mdlList", ov).innerHTML = r.models.map((m) => '<button class="mdl-item" data-m="' + escapeHtml(m) + '">' + escapeHtml(m) + "</button>").join("");
    ov.querySelectorAll(".mdl-item").forEach((b) => b.addEventListener("click", async () => {
      await api.setProfileModel({ id: profileId, model: b.dataset.m });
      close(); renderSetBody();
    }));
  }

  function openGoalModal() {
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    ov.innerHTML = '<div class="modal"><div class="modal-h">设置长期目标</div>' +
      '<div class="modal-b"><p class="modal-desc">告诉 Agent 你希望它持续朝哪个方向努力，它会在每一步都记得这个目标。留空则清除。</p>' +
      '<textarea class="modal-ta" placeholder="例如：把这个项目重构成 TypeScript 并补齐单元测试"></textarea></div>' +
      '<div class="modal-f"><button class="btn ghost" data-x>取消</button><button class="btn primary" data-save>保存</button></div></div>';
    document.body.appendChild(ov);
    const ta = el(".modal-ta", ov); ta.value = state.goal || ""; setTimeout(() => { ta.focus(); }, 0);
    const close = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    document.addEventListener("keydown", function esc(e) { if (!document.body.contains(ov)) { document.removeEventListener("keydown", esc); return; } if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
    el("[data-x]", ov).addEventListener("click", close);
    el("[data-save]", ov).addEventListener("click", async () => { state.goal = ta.value.trim(); await api.setGoal(state.goal); close(); renderTopbar(); });
  }

  /* ── 定时任务面板 ── */
  const schedDesc = (s) => !s ? "" : s.type === "daily" ? ("每天 " + s.time) : s.type === "interval" ? ("每隔 " + s.minutes + " 分钟") : ("一次 " + fmtTs(new Date(s.at).getTime()));
  const fmtTs = (ms) => { try { return new Date(ms).toLocaleString([], { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }); } catch { return "—"; } };
  async function openScheduledPanel() {
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    const modal = document.createElement("div"); modal.className = "modal sched-modal"; ov.appendChild(modal);
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    let tasks = (await api.listScheduled()) || [];
    let mode = tasks.length ? "list" : "create";
    let draft = { prompt: "", type: "daily", time: "09:00", minutes: 60, at: "" };
    async function reload() { tasks = (await api.listScheduled()) || []; render(); }
    function listHtml() {
      if (!tasks.length) return '<div class="sched-empty">还没有定时任务。<br>新建一个，让 Agent 到点自动帮你干活。</div>';
      return tasks.map((t) => '<div class="sched-row"><div class="sched-main"><div class="sched-p">' + escapeHtml(t.prompt) + '</div><div class="sched-meta">' + escapeHtml(schedDesc(t.schedule)) + " · " + (t.enabled ? ("下次 " + (t.nextRun ? fmtTs(t.nextRun) : "—")) : "已停用") + (t.lastResult ? " · 上次：" + escapeHtml(t.lastResult.slice(0, 40)) : "") + '</div></div><label class="sched-tog"><input type="checkbox" data-tog="' + t.id + '" ' + (t.enabled ? "checked" : "") + "></label>" +
        '<button class="sched-ic" data-run="' + t.id + '" title="立即运行"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>' +
        '<button class="sched-ic" data-del="' + t.id + '" title="删除"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>').join("");
    }
    function formHtml() {
      const t = draft;
      const when = t.type === "daily" ? '<label>时间 <input type="time" id="schTime" value="' + t.time + '"></label>'
        : t.type === "interval" ? '<label>每隔 <input type="number" id="schMin" min="1" value="' + t.minutes + '" style="width:78px"> 分钟</label>'
        : '<label>时刻 <input type="datetime-local" id="schAt" value="' + t.at + '"></label>';
      return '<textarea class="modal-ta" id="schPrompt" placeholder="让 Agent 定时做什么，例如：跑一遍测试并总结失败项">' + escapeHtml(t.prompt) + "</textarea>" +
        '<div class="sched-seg" id="schType"><button data-t="daily" class="' + (t.type === "daily" ? "on" : "") + '">每天</button><button data-t="interval" class="' + (t.type === "interval" ? "on" : "") + '">每隔</button><button data-t="once" class="' + (t.type === "once" ? "on" : "") + '">一次</button></div>' +
        '<div class="sched-when">' + when + "</div>" +
        '<div class="sched-note">将在当前项目 <b>' + escapeHtml(state.projectName || "（未选择）") + "</b> 中自动运行（无人值守，自动放行）。</div>";
    }
    function readForm() {
      const p = el("#schPrompt", modal); if (p) draft.prompt = p.value;
      const tm = el("#schTime", modal); if (tm) draft.time = tm.value;
      const mn = el("#schMin", modal); if (mn) draft.minutes = mn.value;
      const at = el("#schAt", modal); if (at) draft.at = at.value;
    }
    function render() {
      modal.innerHTML = '<div class="modal-h sched-head"><span>定时任务</span>' + (mode === "list" ? '<button class="sched-add" id="schNew">＋ 新建</button>' : "") + "</div>" +
        '<div class="modal-b sched-body">' + (mode === "list" ? listHtml() : formHtml()) + "</div>" +
        '<div class="modal-f">' + (mode === "create" ? '<button class="btn ghost" id="schCancel">' + (tasks.length ? "返回" : "取消") + '</button><button class="btn primary" id="schSave">保存</button>' : '<button class="btn ghost" id="schClose">关闭</button>') + "</div>";
      wire();
    }
    function wire() {
      if (mode === "list") {
        const nb = el("#schNew", modal); if (nb) nb.addEventListener("click", () => { mode = "create"; draft = { prompt: "", type: "daily", time: "09:00", minutes: 60, at: "" }; render(); });
        el("#schClose", modal).addEventListener("click", close);
        modal.querySelectorAll("[data-tog]").forEach((c) => c.addEventListener("change", async () => { const t = tasks.find((x) => x.id === c.dataset.tog); if (t) { await api.saveScheduled(Object.assign({}, t, { enabled: c.checked })); reload(); } }));
        modal.querySelectorAll("[data-run]").forEach((b) => b.addEventListener("click", async () => { await api.runScheduledNow(b.dataset.run); b.disabled = true; addNotice("定时任务已开始运行，完成后会出现在对话列表。"); }));
        modal.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => { await api.deleteScheduled(b.dataset.del); reload(); }));
      } else {
        el("#schCancel", modal).addEventListener("click", () => { if (tasks.length) { mode = "list"; render(); } else close(); });
        modal.querySelectorAll("#schType button").forEach((b) => b.addEventListener("click", () => { readForm(); draft.type = b.dataset.t; render(); }));
        el("#schSave", modal).addEventListener("click", async () => {
          readForm();
          if (!draft.prompt.trim()) { const ta = el("#schPrompt", modal); ta.style.borderColor = "var(--red)"; ta.focus(); return; }
          const schedule = draft.type === "daily" ? { type: "daily", time: draft.time || "09:00" } : draft.type === "interval" ? { type: "interval", minutes: Number(draft.minutes) || 60 } : { type: "once", at: draft.at || new Date(Date.now() + 3600000).toISOString() };
          await api.saveScheduled({ prompt: draft.prompt.trim(), schedule, cwd: state.cwd, enabled: true });
          mode = "list"; reload();
        });
      }
    }
    render();
  }

  /* ── 线程渲染 ── */
  const main = $("main"), scroller = $("scroll"), thread = $("thread");
  let stick = true;
  scroller.addEventListener("scroll", () => { stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 90; });
  const scrollDown = (f) => { if (stick || f) scroller.scrollTop = scroller.scrollHeight; };
  function goChat() { if (main.classList.contains("home")) { main.classList.remove("home"); mountDock(); } renderTopbar(); }
  function ensureHomeSkeleton() {
    // home 骨架（hero/输入框/快捷卡）被移除时原地重建——自愈旧状态，杜绝「空白只能刷新」
    if (document.getElementById("homeComposer") && document.body.contains(homeInst && homeInst.ta)) return;
    const frag = document.createElement("div");
    frag.innerHTML = '<h1 class="hero" id="hero">有什么可以帮你？</h1><div class="composer-wrap" id="homeComposer"></div>' +
      '<div class="sugs" id="homeSugs">' +
      '<button class="sug" data-p="看看这个项目的结构，简单讲讲每个部分是干什么的"><span class="sug-i">📂</span><span>看看项目结构</span></button>' +
      '<button class="sug" data-p="帮我找出并修复代码里的一个 bug"><span class="sug-i">🐞</span><span>帮我修一个 bug</span></button>' +
      '<button class="sug" data-p="帮我写一个小工具脚本"><span class="sug-i">🛠️</span><span>写一个小工具</span></button>' +
      '<button class="sug" data-p="解释一段我给你的代码是怎么工作的"><span class="sug-i">💡</span><span>解释一段代码</span></button></div>';
    ["homeSugs", "homeComposer", "hero"].forEach((id) => { const n = document.getElementById(id); if (n) n.remove(); });
    while (frag.firstChild) thread.insertBefore(frag.firstChild, thread.firstChild ? thread.children[0] : null);
    // insertBefore 逐个会反序，改为按序插到最前
    const hero = document.getElementById("hero"), hc = document.getElementById("homeComposer"), hs = document.getElementById("homeSugs");
    thread.insertBefore(hero, thread.firstChild); thread.insertBefore(hc, hero.nextSibling); thread.insertBefore(hs, hc.nextSibling);
    mountHome(); bindHomeSugs(); updateHero();
  }
  function goHome() { main.classList.add("home"); state.curMd = null; ensureHomeSkeleton(); clearThread(); $("dockComposer").innerHTML = ""; composers.splice(0, composers.length, homeInst); homeInst.ta.value = state.drafts[draftKey()] || ""; homeInst.ta.style.height = "auto"; if (homeInst.ta.value) setTimeout(() => { homeInst.ta.style.height = "auto"; homeInst.ta.style.height = Math.min(homeInst.ta.scrollHeight, 220) + "px"; }, 0); state.queue = []; state.qPaused = false; state.hiddenUserTurns = 0; renderQueue(); syncSend(); renderTopbar(); }
  function clearThread() { [...thread.children].forEach((c) => { if (!c.classList.contains("hero") && c.id !== "homeComposer" && c.id !== "homeSugs") c.remove(); }); }

  function buildUserTurn(text, atts, ts) {
    const t = document.createElement("div"); t.className = "turn user"; t.dataset.text = text || "";
    if (text) { const b = document.createElement("div"); b.className = "u-bubble"; b.textContent = text; t.appendChild(b); }
    if (ts) { const tm = document.createElement("div"); tm.className = "u-time"; tm.textContent = fmtClock(ts); t.appendChild(tm); }
    if (atts && atts.length) {
      const row = document.createElement("div"); row.className = "u-atts";
      row.innerHTML = atts.map((a) => a.image
        ? '<span class="u-att">' + (a.video ? "🎬 " : "🖼️ ") + escapeHtml(a.kind) + " · " + a.kb + " KB</span>"
        : '<span class="u-att"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M13 2v6h6M6 2h8l6 6v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/></svg>' + escapeHtml(a.kind) + " · " + a.lines + " 行</span>").join("");
      t.appendChild(row);
    }
    if (text) {
      const act = document.createElement("div"); act.className = "u-act";
      act.innerHTML = '<button class="u-copy" title="复制"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg></button><button class="u-edit" title="编辑并重发"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h4L18 10l-4-4L4 16z"/></svg></button><button class="u-rewind" title="回溯到这里（对话与文件改动一起回退）"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 14l-4-4 4-4M5 10h10a5 5 0 0 1 0 10h-3"/></svg></button>';
      t.appendChild(act);
    }
    return t;
  }
  function addUser(text, atts) { goChat(); thread.appendChild(buildUserTurn(text, atts, Date.now())); scrollDown(true); }
  function buildBotTurn(text) {
    const t = document.createElement("div"); t.className = "turn bot";
    const md = document.createElement("div"); md.className = "md"; md.dataset.raw = text || "";
    const act = document.createElement("div"); act.className = "t-act";
    act.innerHTML = '<button class="t-copy" title="复制"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg></button><button class="t-regen" title="重新生成"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 11a8 8 0 1 0-.6 4M20 5v6h-6"/></svg></button>';
    t.appendChild(md); t.appendChild(act);
    md.innerHTML = renderWithThink(md.dataset.raw);
    md.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noreferrer"; });
    return t;
  }
  function ensureBot() { if (state.curMd) return state.curMd; const t = document.createElement("div"); t.className = "turn bot"; const md = document.createElement("div"); md.className = "md"; md.dataset.raw = ""; const act = document.createElement("div"); act.className = "t-act"; act.innerHTML = '<button class="t-copy" title="复制"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg></button><button class="t-regen" title="重新生成"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 11a8 8 0 1 0-.6 4M20 5v6h-6"/></svg></button>'; t.appendChild(md); t.appendChild(act); const meta = document.createElement("div"); meta.className = "run-meta"; meta.textContent = "✳ " + fmtClock(Date.now()); t.appendChild(meta); thread.appendChild(t); state.curMd = md; return md; }
  // 模型输出的 <think>…</think> 推理段折叠为可展开的"思考过程"块（对标 Claude Code 思考展示）。
  function renderWithThink(raw) {
    const t = String(raw);
    if (!t.includes("<think>")) return renderMd(t);
    const parts = t.split(/<think>|<\/think>/);
    let html = "";
    for (let i = 0; i < parts.length; i++) {
      if (!parts[i] || !parts[i].trim()) continue;
      if (i % 2 === 0) html += renderMd(parts[i]);
      else html += '<details class="think"><summary>💭 思考过程</summary><div class="think-b">' + renderMd(parts[i]) + "</div></details>";
    }
    return html;
  }
  function paint(md) { md.innerHTML = renderWithThink(md.dataset.raw); md.querySelectorAll("a").forEach((a) => { a.target = "_blank"; a.rel = "noreferrer"; }); scrollDown(); }
  // 流式节流：每 33ms 最多整体渲染一次（原来每个字符块都全量跑 markdown，长回复 O(n²) 卡顿）。
  let paintTimer = 0, paintTarget = null;
  function schedulePaint(md) {
    paintTarget = md;
    if (paintTimer) return;
    paintTimer = setTimeout(() => { paintTimer = 0; const m = paintTarget; paintTarget = null; if (m) paint(m); }, 33);
  }
  function flushPaint() {
    if (paintTimer) { clearTimeout(paintTimer); paintTimer = 0; }
    if (paintTarget) { const m = paintTarget; paintTarget = null; paint(m); }
  }
  function appendBot(t) { const md = ensureBot(); md.dataset.raw += t; schedulePaint(md); }
  function setBot(t) { const md = ensureBot(); md.dataset.raw = t; paint(md); }
  function botStatic(t) { state.curMd = null; thread.appendChild(buildBotTurn(t)); }
  function addNotice(t, err) { const n = document.createElement("div"); n.className = "notice" + (err ? " err" : ""); n.textContent = t; thread.appendChild(n); scrollDown(); }
  // 轻量吐司：一次性确认（切模型/推理级别等）用它，浮层显示后自动消失、不进对话流——避免在主页把居中的输入框往上顶。
  let toastEl = null, toastTimer = null;
  function toast(t, err) {
    if (!toastEl) { toastEl = document.createElement("div"); document.body.appendChild(toastEl); }
    toastEl.className = "toast show" + (err ? " err" : ""); toastEl.textContent = t;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (toastEl) toastEl.className = "toast"; }, 2600);
  }
  // 每轮回复完成后的页脚：时间点 · 耗时 · 本轮 tokens（对标参考图「9m 53s · 2.9k令牌」）。
  const fmtDur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); if (s < 60) return s + "s"; return Math.floor(s / 60) + "m " + (s % 60) + "s"; };
  const fmtTok = (n) => { n = n || 0; return n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n); };
  // 字符→token 粗略换算（中英+代码混合的经验值）。服务器不返回真实 usage 时用它估算，估算值前面带「~」。
  const CHARS_PER_TOK = 3.3;
  const estTok = (chars) => Math.round((chars || 0) / CHARS_PER_TOK);
  function addRunFooter(ctx) {
    // 完成时把 bot 气泡已有的时间页脚补上「耗时 · 本轮令牌」；气泡是 ensureBot 建的一定有 .run-meta，找不到就取最后一条 bot。
    let turn = state.curMd && state.curMd.closest ? state.curMd.closest(".turn.bot") : null;
    if (!turn) { const bots = thread.querySelectorAll(".turn.bot"); turn = bots.length ? bots[bots.length - 1] : null; }
    const now = Date.now();
    const parts = [fmtClock(now)];
    if (state.runStartTs) parts.push(fmtDur(now - state.runStartTs));
    const tk = ctx && ctx.runTokens;
    if (tk) parts.push(fmtTok(tk) + "令牌");
    else if (ctx && ctx.chars > 0) parts.push("~" + fmtTok(estTok(ctx.chars)) + "令牌"); // 服务器没报 usage：按上下文字符估算本轮令牌
    const txt = "✳ " + parts.join(" · ");
    if (turn) { let f = turn.querySelector(".run-meta"); if (!f) { f = document.createElement("div"); f.className = "run-meta"; turn.appendChild(f); } f.textContent = txt; }
    else { const f = document.createElement("div"); f.className = "run-meta"; f.textContent = txt; thread.appendChild(f); }
  }
  function addContinueNotice(loops) {
    const n = document.createElement("div"); n.className = "notice continue-notice";
    n.innerHTML = '<span>任务较长，已思考 ' + loops + ' 轮还没结束。</span><button class="continue-btn">继续</button>';
    el(".continue-btn", n).addEventListener("click", () => { n.remove(); doSend("继续"); });
    thread.appendChild(n); scrollDown();
  }

  const TOOL_LABEL = { readFile: "读取", writeFile: "写入", editFile: "编辑", multiEdit: "批量编辑", applyPatch: "补丁", editNotebook: "笔记本", listFiles: "列目录", grep: "搜索", glob: "匹配文件", gitInfo: "Git", gitCommit: "提交", gitBranch: "分支", createPR: "提 PR", webSearch: "联网搜索", webFetch: "抓取网页", executeCommand: "执行", bgStart: "后台启动", bgOutput: "后台输出", bgStop: "后台停止", bgList: "后台列表", updatePlan: "计划", delegate: "子任务", delegateMany: "并行子任务", remember: "记忆", searchTools: "查找工具", browserNavigate: "打开网页", browserReadText: "读网页", browserClick: "点击", browserFill: "填写", browserScreenshot: "网页截图" };
  const _ico = {
    file: '<path d="M13 2v6h6M6 2h8l6 6v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/>',
    edit: '<path d="M4 20h4L18 10l-4-4L4 16z"/>',
    term: '<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="M6 9l3 3-3 3M12.5 15h4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.5 6 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-6-3.5-9s1-6.5 3.5-9z"/>',
    git: '<circle cx="6" cy="6" r="2.4"/><circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="8" r="2.4"/><path d="M6 8.4v7.2M18 10.4c0 3.4-4 3-6 5.2"/>',
    plan: '<path d="M9 6l2 2 4-4M4 12h5M4 18h5M13 11h7M13 17h7"/>',
    agent: '<circle cx="8" cy="9" r="3"/><circle cx="17" cy="14" r="2.5"/><path d="M2 20c0-3 3-5 6-5M13 20c0-2 2-3.5 4-3.5"/>',
    mem: '<path d="M6 3h9l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM9 12h6M9 16h4"/>',
    dir: '<path d="M3 6.5C3 5.7 3.7 5 4.5 5h4l2 2h9c.8 0 1.5.7 1.5 1.5v9c0 .8-.7 1.5-1.5 1.5h-15C3.7 19 3 18.3 3 17.5v-11z"/>',
    tool: '<path d="M14 7a4 4 0 0 1-5 5L5 16l3 3 4-4a4 4 0 0 0 5-5z"/>',
  };
  function toolIconKey(n) {
    if (n === "readFile") return "file"; if (n === "listFiles" || n === "glob") return "dir";
    if (["writeFile", "editFile", "multiEdit", "applyPatch", "editNotebook"].includes(n)) return "edit";
    if (n === "grep") return "search"; if (["gitInfo", "gitCommit", "gitBranch", "createPR"].includes(n)) return "git";
    if (n === "updatePlan") return "plan"; if (["delegate", "delegateMany"].includes(n)) return "agent";
    if (n === "remember") return "mem"; if (n === "webSearch") return "search";
    if (n === "webFetch" || n.startsWith("browser")) return "web";
    if (n === "executeCommand" || n.startsWith("bg")) return "term";
    return "tool";
  }
  const toolIcon = (n) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">' + _ico[toolIconKey(n)] + "</svg>";
  const toolLabel = (n) => n.startsWith("mcp__") ? "MCP · " + n.split("__").slice(2).join("") : (TOOL_LABEL[n] || n);
  const argSummary = (a) => { if (!a || typeof a !== "object") return ""; const v = a.path || a.file || a.filePath || a.command || a.pattern || a.query || a.url || a.task || a.selector || a.message; if (typeof v === "string") return v; for (const k of Object.keys(a)) if (typeof a[k] === "string" && a[k]) return a[k]; return ""; };
  function addToolRow(name, args) {
    state.curMd = null;
    const d = document.createElement("div"); d.className = "tool running"; d.dataset.name = name; d.dataset.arg = argSummary(args) || "";
    d.innerHTML = '<div class="tool-h"><span class="ti">' + toolIcon(name) + '</span><span class="tn">' + escapeHtml(toolLabel(name)) + '</span><span class="ta">' + escapeHtml(argSummary(args)).slice(0, 200) + '</span><span class="spin"></span><svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg></div>';
    el(".tool-h", d).addEventListener("click", () => d.classList.toggle("open"));
    thread.appendChild(d); scrollDown(); return d;
  }
  /* 任务清单卡：updatePlan 每次传全量清单，卡片原位刷新（对标 Claude Code 待办）。 */
  let planCardEl = null;
  function renderPlanCard(args) {
    const todos = args && Array.isArray(args.todos) ? args.todos : [];
    if (!todos.length) return;
    state.curMd = null;
    if (!planCardEl || !thread.contains(planCardEl)) { planCardEl = document.createElement("div"); planCardEl.className = "plan-card"; thread.appendChild(planCardEl); }
    const done = todos.filter((t) => t && t.status === "completed").length;
    planCardEl.innerHTML = '<div class="plan-h"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/></svg><span>任务清单</span><span class="plan-n">' + done + " / " + todos.length + '</span></div>' +
      todos.map((t) => {
        const st = t.status === "completed" ? "done" : t.status === "in_progress" ? "doing" : "todo";
        const ic = st === "done" ? "✓" : st === "doing" ? '<span class="pi-spin"></span>' : "○";
        return '<div class="plan-it ' + st + '"><span class="pi-ic">' + ic + '</span><span class="pi-t">' + escapeHtml((t && t.content) || "") + "</span></div>";
      }).join("");
    scrollDown();
  }
  const EDIT_TOOLS = new Set(["writeFile", "editFile", "multiEdit", "applyPatch", "editNotebook"]);
  function finishToolRow(name, ok, output) {
    const rows = thread.querySelectorAll('.tool[data-name="' + CSS.escape(name) + '"]');
    let row = null; for (let i = rows.length - 1; i >= 0; i--) if (!rows[i].dataset.done) { row = rows[i]; break; }
    if (!row) row = addToolRow(name, null);
    row.dataset.done = "1"; row.classList.remove("running");
    const sp = el(".spin", row); if (sp) sp.remove();
    const head = el(".tool-h", row);
    let out = (output || "").trim();
    // 自动模式下工具结果往往只是"已写入 N 字节"，若有改动预览就用它显示 diff。
    const stashed = state.pendingDiff[name]; if (stashed) delete state.pendingDiff[name];
    if (stashed && looksLikeDiff(stashed) && (!out || !looksLikeDiff(out))) out = stashed;
    const isDiff = out && looksLikeDiff(out);
    // 头部结果摘要：diff 显示 +N −N，其它显示行数
    if (out) {
      const sum = document.createElement("span"); sum.className = "sum";
      if (isDiff) { const { a, d } = diffStats(out); sum.innerHTML = '<span class="adds">+' + a + '</span> <span class="dels">−' + d + "</span>"; }
      else { const n = out.split("\n").length; sum.textContent = n > 1 ? n + " 行" : ""; }
      head.appendChild(sum);
    }
    const st = document.createElement("span"); st.className = "st " + (ok ? "ok" : "err"); st.textContent = ok ? "✓" : "✕"; head.appendChild(st);
    if (out) {
      const b = document.createElement("div"); b.className = "tool-b";
      if (isDiff) { b.style.padding = "0"; b.style.background = "transparent"; b.style.border = "0"; b.style.whiteSpace = "normal"; b.innerHTML = renderDiff(out, row.dataset.arg); }
      else b.innerHTML = colorizeDiff(out);
      row.appendChild(b);
      if (isDiff || EDIT_TOOLS.has(name)) row.classList.add("open"); // 文件改动默认展开，像 Codex 一样直接看到
    }
    if (ok && out && isDiff) wpAddChange(row.dataset.arg || toolLabel(name), out); // 同步进工作面板「代码」标签
    scrollDown();
  }
  // 重载对话时从历史重建「已完成的工具行」（写文件/命令等），让关掉重开也能看到完整记录，而不只剩文字。
  function buildToolRowStatic(it) {
    const d = document.createElement("div"); d.className = "tool"; d.dataset.name = it.tool || ""; d.dataset.done = "1"; d.dataset.arg = argSummary(it.args) || "";
    const out = (it.result || "").trim();
    const isDiff = out && looksLikeDiff(out);
    let sumHtml = "";
    if (out) { if (isDiff) { const { a, d: dd } = diffStats(out); sumHtml = '<span class="sum"><span class="adds">+' + a + '</span> <span class="dels">−' + dd + "</span></span>"; } else { const n = out.split("\n").length; sumHtml = n > 1 ? '<span class="sum">' + n + " 行</span>" : ""; } }
    const stHtml = '<span class="st ' + (it.ok === false ? "err" : "ok") + '">' + (it.ok === false ? "✕" : "✓") + "</span>";
    d.innerHTML = '<div class="tool-h"><span class="ti">' + toolIcon(it.tool) + '</span><span class="tn">' + escapeHtml(toolLabel(it.tool || "")) + '</span><span class="ta">' + escapeHtml(argSummary(it.args) || "").slice(0, 200) + "</span>" + sumHtml + stHtml + '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg></div>';
    el(".tool-h", d).addEventListener("click", () => d.classList.toggle("open"));
    if (out) {
      const b = document.createElement("div"); b.className = "tool-b";
      if (isDiff) { b.style.padding = "0"; b.style.background = "transparent"; b.style.border = "0"; b.style.whiteSpace = "normal"; b.innerHTML = renderDiff(out, d.dataset.arg); }
      else b.innerHTML = colorizeDiff(out);
      d.appendChild(b);
      if (isDiff || EDIT_TOOLS.has(it.tool)) d.classList.add("open");
    }
    return d;
  }

  function showThinking(t) { hideThinking(); state.thinkingEl = document.createElement("div"); state.thinkingEl.className = "thinking"; state.thinkingEl.textContent = t || "思考中…"; thread.appendChild(state.thinkingEl); scrollDown(); }
  function hideThinking() { if (state.thinkingEl) { state.thinkingEl.remove(); state.thinkingEl = null; } }

  // 「始终允许」的建议规则：命令类按首个词生成前缀规则（如 executeCommand:git *），其余按工具级。
  function alwaysRuleFor(req) {
    const t = req.tool || "";
    const sub = (req.subject || "").trim();
    if ((t === "executeCommand" || t === "bgStart") && sub) {
      const first = sub.split(/\s+/)[0];
      if (!first || /[*?:]/.test(first)) return null;
      return { rule: t + ":" + first + " *", label: "始终允许 " + first + " 命令" };
    }
    if (t === "executeCommand" || t === "bgStart") return null; // 命令为空时不给整级放行（太宽）
    if (!t) return null;
    return { rule: t, label: "始终允许「" + toolLabel(t) + "」" };
  }
  function addApprovalCard(id, req) {
    hideThinking(); const d = document.createElement("div"); d.className = "appr";
    const detail = req.detail || "（无详情）";
    const bodyHtml = looksLikeDiff(detail) ? renderDiff(detail, req.title || "改动") : '<div class="appr-b">' + colorizeDiff(detail) + "</div>";
    const bodyWrap = looksLikeDiff(detail) ? '<div style="margin:0 16px">' + bodyHtml + "</div>" : bodyHtml;
    const ar = alwaysRuleFor(req);
    const bgTag = (req.convId && state.activeConv && req.convId !== state.activeConv) ? "【后台对话】" : "";
    d.innerHTML = '<div class="appr-h"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L1 21h22L12 2zm0 6l7.5 13h-15L12 8zm-1 4v4h2v-4h-2zm0 5v2h2v-2h-2z"/></svg>' + escapeHtml(bgTag + (req.title || "需要你的确认")) + "</div>" + bodyWrap +
      '<div class="appr-f"><button class="btn ghost" data-a="deny">拒绝</button>' +
      (ar ? '<button class="btn ghost always" data-a="always" title="本次允许，并写入白名单（设置 → 电脑操控 → 权限规则 可撤销）：' + escapeHtml(ar.rule) + '">' + escapeHtml(ar.label) + "</button>" : "") +
      '<button class="btn primary" data-a="allow">允许</button></div>';
    const respond = (ok, always) => {
      api.sendApproval(id, ok, always || undefined);
      el(".appr-f", d).remove();
      const s = document.createElement("div"); s.className = "appr-done";
      s.textContent = ok ? (always ? "✓ 已允许，之后同类不再询问（" + always + "）" : "✓ 已允许") : "✕ 已拒绝";
      d.appendChild(s); showThinking("继续中…");
    };
    el('[data-a="deny"]', d).addEventListener("click", () => respond(false));
    el('[data-a="allow"]', d).addEventListener("click", () => respond(true));
    const ab = el('[data-a="always"]', d); if (ab) ab.addEventListener("click", () => respond(true, ar.rule));
    thread.appendChild(d); scrollDown(true);
  }

  /* ── 发送 ── */
  function doSend(text, attsOverride) {
    text = (text || "").trim();
    const atts = attsOverride ? attsOverride : state.attachments.slice();
    if (activeRunning()) return; // 本对话在跑：Enter 路径已入队，其余入口静默忽略
    if (!text && !atts.length) return;
    state.qPaused = false; renderQueue();
    addUser(text, atts);
    // 实际发给模型：文本附件作为代码块附在文字后面；图片附件走多模态通道（用户气泡里只显示小标签）。
    const imgAtts = atts.filter((a) => a.image);
    const textAtts = atts.filter((a) => !a.image);
    let sent = text;
    if (textAtts.length) {
      const blocks = textAtts.map((a) => "## " + a.kind + "\n```\n" + a.content + "\n```").join("\n\n");
      sent = (text ? text + "\n\n" : "") + "# 附带的内容\n" + blocks;
    }
    if (!sent.trim() && imgAtts.length) sent = imgAtts.some((a) => a.video) ? "请分析附带的视频。" : "请分析附带的图片。";
    if (!attsOverride) { state.attachments = []; renderAttachments(); }
    for (const c of composers) { c.ta.value = ""; c.ta.style.height = "auto"; }
    delete state.drafts[draftKey()]; // 已发送 → 清掉本视图草稿
    const mode = state.planOnce ? "plan" : "chat";
    state.planOnce = false; paintComposerMeta();
    if (state.activeConv) state.runningConvs.add(state.activeConv); // 乐观标记，run_started 会校准
    state.startingConv = true; // 标记：这是用户主动发起的前台运行，只有它能在 run_started 时认领当前视图（后台/别项目的运行不抢）
    state.sawDelta = false; state.curMd = null; state.runStartTs = Date.now(); syncSend();
    showThinking(mode === "plan" ? "规划中…" : "思考中…");
    api.run(sent, mode, state.permMode, state.activeConv || undefined, imgAtts.length ? imgAtts.map((a) => ({ mimeType: a.mime, data: a.data })) : undefined, doSend._dir || state.cwd, doSend._engine || undefined);
  }
  /* 发送或排队：当前对话空闲直接发，运行中则入队（Run/Fix/Apply 按钮共用） */
  function sendOrQueue(text) {
    if (activeRunning()) queueMessage(text);
    else doSend(text);
  }

  /* ── 快捷记忆：# 开头的消息存入长期记忆，不发给模型（对标 Claude Code）── */
  function trySaveMemory(inst) {
    const text = inst.ta.value.trim();
    if (!/^#\s*\S/.test(text)) return false;
    const fact = text.replace(/^#\s*/, "");
    goChat();
    api.addMemory(fact).then((ok) => addNotice(ok ? "🧠 已记住：" + fact + "（记忆可在 设置 → 记忆 里查看和修改）" : "记忆保存失败", !ok));
    inst.ta.value = ""; inst.ta.dispatchEvent(new Event("input")); inst.ta.focus();
    return true;
  }

  /* ── 运行中排队发消息（对标 Claude Code 的消息队列）── */
  let queueSeq = 0;
  function queueMessage(text) {
    text = (text || "").trim();
    const atts = state.attachments.slice();
    if (!text && !atts.length) return;
    state.attachments = []; renderAttachments();
    state.queue.push({ id: ++queueSeq, text, atts });
    for (const c of composers) { c.ta.value = ""; c.ta.style.height = "auto"; }
    renderQueue();
  }
  function renderQueue() {
    const bar = $("queueBar"); if (!bar) return;
    if (!state.queue.length) { bar.className = ""; bar.innerHTML = ""; return; }
    bar.className = "show";
    bar.innerHTML = state.queue.map((q) => {
      const label = q.text || "（附件 ×" + q.atts.length + "）";
      return '<div class="q-item" data-q="' + q.id + '" title="空闲时点击可立即发送"><span class="qt">' + escapeHtml(label) + '</span><span class="qn">排队中</span><button class="qx" title="移除">✕</button></div>';
    }).join("") + (state.qPaused ? '<div class="q-hint">已中断：排队的消息不会自动发送。点击某条立即发送，或 ✕ 移除。</div>' : "");
    bar.querySelectorAll(".q-item").forEach((it) => {
      el(".qx", it).addEventListener("click", (e) => { e.stopPropagation(); state.queue = state.queue.filter((x) => x.id !== +it.dataset.q); if (!state.queue.length) state.qPaused = false; renderQueue(); });
      it.addEventListener("click", () => {
        if (activeRunning()) return;
        const idx = state.queue.findIndex((x) => x.id === +it.dataset.q); if (idx < 0) return;
        const q = state.queue.splice(idx, 1)[0];
        state.qPaused = false; renderQueue();
        doSend(q.text, q.atts);
      });
    });
  }
  /* ── Agent 状态机可视化（对标 Codex）：事件流驱动顶栏状态芯片 ── */
  const PHASE_LABEL = { thinking: "思考中", planning: "规划中", writing: "写代码", applying: "应用补丁", running: "运行中", fixing: "修复中", done: "已完成" };
  let lastToolFailed = false; // 上一个工具结果失败 → 下一次编辑/执行显示为"修复中"
  function setPhase(phase) {
    const chip = $("phaseChip"); if (!chip) return;
    if (!phase) { chip.className = "phase-chip"; return; }
    chip.className = "phase-chip show " + phase;
    el(".pt", chip).textContent = (state.engine ? "API·" : "") + (PHASE_LABEL[phase] || phase);
  }
  const EDITING_TOOLS = new Set(["writeFile", "editFile", "multiEdit", "editNotebook"]);
  function phaseForTool(name) {
    if (name === "updatePlan") return "planning";
    if (name === "applyPatch") return lastToolFailed ? "fixing" : "applying";
    if (EDITING_TOOLS.has(name)) return lastToolFailed ? "fixing" : "writing";
    if (name === "executeCommand" || name === "bgStart") return lastToolFailed ? "fixing" : "running";
    return "thinking";
  }
  api.onEvent((ev) => {
    // 后台继续跑：记录本次运行属于哪个对话；切走后它的事件不画进当前视图。
    if (ev.type === "run_started") {
      if (state.engine) { state.engine = null; paintComposerMeta(); }
      if (ev.convId) {
        state.runningConvs.add(ev.convId);
        // 只有用户刚主动发起的前台运行才认领当前视图/控制权；后台运行（切走的项目、自动开发后台续跑、别的对话）不抢当前视图。
        if (state.startingConv) {
          if (state.activeConv && state.activeConv !== ev.convId && state.runningConvs.has(state.activeConv)) state.runningConvs.delete(state.activeConv); // 撤掉乐观误标
          state.activeConv = ev.convId;
          state.startingConv = false;
        }
        // 全自动开发：把流水线绑到它实际运行的对话上（后续阶段据此续跑/过滤）。
        if (state.autodev && !state.autodev.convId) { state.autodev.convId = ev.convId; adSave(); }
      }
      if (!ev.convId || ev.convId === state.activeConv) { lastToolFailed = false; setPhase("thinking"); }
      refreshConvs(); syncSend(); return; // 重新拉一遍会话列表：新开的对话立刻出现在侧栏
    }
    // 全自动开发：记录本阶段的结束原因（必须在对话过滤之前——用户切去别的对话也要记）。
    if (ev.type === "finish" && state.autodev && ev.convId && state.autodev.convId === ev.convId) state.adReason = ev.reason;
    if (ev.convId && ev.convId !== state.activeConv) return; // 只画「正在看的对话」的事件；activeConv 为空（主页）时任何带 convId 的运行都不画进来
    switch (ev.type) {
      case "loop": state.sawDelta = false; state.curMd = null; setPhase(lastToolFailed ? "fixing" : "thinking"); break;
      case "text_delta": hideThinking(); state.sawDelta = true; appendBot(ev.text); break;
      case "text": hideThinking(); flushPaint(); if (!state.sawDelta) setBot(ev.text); break;
      case "tool_call": hideThinking(); flushPaint(); setPhase(phaseForTool(ev.name)); if (ev.name === "updatePlan") renderPlanCard(ev.args); else addToolRow(ev.name, ev.args); showThinking("执行工具…"); break;
      case "compacted": addNotice("✨ 对话变长了，已自动整理成记忆、无缝继续（保留最近细节，早期内容已摘要）"); break;
      case "diff_preview": state.pendingDiff[ev.tool] = ev.detail || ""; break;
      case "tool_result": hideThinking(); lastToolFailed = ev.ok === false; if (ev.name !== "updatePlan") finishToolRow(ev.name, ev.ok, ev.output); showThinking("思考中…"); setPhase(lastToolFailed ? "fixing" : "thinking"); break;
      case "engine": state.engine = ev.who === "api" ? ev : null; paintComposerMeta(); break;
      case "notice": hideThinking(); if (!/^（已达最大思考循环数/.test(ev.text || "")) addNotice(ev.text); break;
      case "finish": { hideThinking(); flushPaint(); syncSend(); setPhase(ev.reason === "final" ? "done" : null); setTimeout(() => { const c = $("phaseChip"); if (c && c.classList.contains("done")) setPhase(null); }, 2600);
        // 兜底：个别路径把用户中断包装成 error（如 "This operation was aborted"）——按中断显示，别吓用户。
        const isAbortErr = ev.reason === "error" && /abort|中断/i.test(String(ev.error || ""));
        if (ev.reason === "error" && !isAbortErr) addNotice("出错：" + (ev.error || "未知错误"), true);
        else if (ev.reason === "aborted" || isAbortErr) { addNotice("⏸ 已停止（你点了停止/暂停）"); if (state.queue.length) { state.qPaused = true; renderQueue(); } }
        else if (ev.reason === "max_loops") addContinueNotice(ev.loops || 50); break; }
    }
  });
  api.onDone((ctx) => {
    const doneConv = (ctx && ctx.convId) || null;
    flushPaint();
    if (state.engine) { state.engine = null; paintComposerMeta(); }
    if (doneConv) state.runningConvs.delete(doneConv); else state.runningConvs.clear();
    state.startingConv = false; // 本次运行已结束，清掉前台认领标记
    refreshConvs(); renderTopbar(); refreshUndo(); syncSend();
    // 全自动开发：本阶段跑完 → 推进流水线（优先于消息队列；切到别的对话也照常推进）。
    if (state.autodev && doneConv && state.autodev.convId === doneConv) {
      const r = state.adReason; state.adReason = null;
      if (state.activeConv === doneConv) { hideThinking(); updateCtxUse(ctx); addRunFooter(ctx); }
      adAdvance(r || "final");
      return;
    }
    // 后台对话跑完：不打扰当前视图，只更新侧栏/按钮状态。
    if (doneConv && state.activeConv && doneConv !== state.activeConv) return;
    hideThinking(); updateCtxUse(ctx); addRunFooter(ctx);
    // 运行期间切走又切回来过 → 视图不完整，重新加载该对话的完整历史。
    if (doneConv && state.activeConv === doneConv && state.viewDirty) { state.viewDirty = false; openConv(doneConv); return; }
    state.viewDirty = false;
    // 队列里还有消息且不是被中断的 → 自动发下一条（对标 Claude Code 消息队列）。
    if (state.queue.length && !state.qPaused) { const q = state.queue.shift(); renderQueue(); doSend(q.text, q.atts); }
  });
  // 上下文用量指示（对标 Claude Code："还有多少空间到自动压缩"）：一有内容就显示，颜色随占用加深。
  // 优先用真实 token/窗口；服务器不返回 usage 时按字符估算 token（带「~」），窗口未知则退回字符预算。
  function updateCtxUse(ctx) {
    let pct = 0, est = false, tokShown = 0, winShown = 0;
    if (ctx && ctx.window > 0 && ctx.tokens > 0) { pct = ctx.tokens / ctx.window; tokShown = ctx.tokens; winShown = ctx.window; }
    else if (ctx && ctx.window > 0 && ctx.chars > 0) { tokShown = estTok(ctx.chars); winShown = ctx.window; pct = tokShown / ctx.window; est = true; }
    else if (ctx && ctx.budget > 0 && ctx.chars > 0) { pct = ctx.chars / ctx.budget; est = true; }
    document.querySelectorAll(".ctx-use").forEach((s) => {
      if (pct <= 0) { s.textContent = ""; s.title = ""; return; }
      const p = Math.min(100, Math.max(1, Math.round(pct * 100)));
      // 有窗口时顺带显示「已用/窗口」token 数，一眼看清；没窗口只显示百分比。
      const tokPart = winShown > 0 ? " " + (est ? "~" : "") + fmtTok(tokShown) + "/" + fmtTok(winShown) : "";
      s.textContent = " · 上下文 " + (est && winShown === 0 ? "~" : "") + p + "%" + tokPart;
      s.style.color = p >= 85 ? "var(--red)" : p >= 65 ? "var(--amber)" : "";
      s.title = "上下文用量约 " + p + "%" + (est ? "（按字符估算）" : "") + "，到 90% 会自动整理成记忆、无缝继续";
    });
  }
  // 主动拉一次当前上下文用量（不必等某轮跑完）：切换对话、启动时刷新，让指示条随时有数。
  async function refreshCtxUse() {
    try {
      const st = await api.getStatus();
      if (st) updateCtxUse({ tokens: st.contextTokens, window: st.contextWindow, chars: st.contextChars, budget: st.contextBudget });
    } catch (e) { console.warn("agent-ui", e); }
  }
  api.onApprovalRequest(({ id, req }) => addApprovalCard(id, req));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if ($("menu").classList.contains("show")) { closeMenu(); return; }
      if (document.body.classList.contains("work-open")) { closeWorkPanel(); return; }
      if ($("settings").classList.contains("show")) { $("settings").classList.remove("show"); return; }
      if (activeRunning()) { api.interrupt(state.activeConv); } // 只中断正看着的运行对话
      return;
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === ",") { e.preventDefault(); openSettings(); }
    else if (k === "n") { e.preventDefault(); $("navNew").click(); }
    else if (k === "b") { e.preventDefault(); $("sideToggle").click(); }
    else if (k === "f") { e.preventDefault(); if (!$("searchBox").classList.contains("show")) $("navSearch").click(); else $("searchInput").focus(); }
    else if (k === "k") { e.preventDefault(); const inst = composers[composers.length - 1]; if (inst) { inst.ta.focus(); if (inst.ta.value.trim() === "") { inst.ta.value = "/"; inst.ta.dispatchEvent(new Event("input")); } } }
  });

  /* 复制委托 */
  thread.addEventListener("click", (e) => {
    const ap = e.target.closest(".cb-apply");
    if (ap) { // 应用补丁：把 diff 原文回灌给 Agent，用编辑工具精确落盘
      const code = ap.closest(".codeblock").querySelector("code");
      sendOrQueue("请把下面这个补丁准确应用到对应文件（用 editFile/applyPatch 工具，逐块核对上下文），应用后简单验证没有语法错误：\n```diff\n" + code.innerText + "\n```");
      return;
    }
    const cb = e.target.closest(".cb-copy"); if (cb) { const code = cb.closest(".codeblock").querySelector("code"); navigator.clipboard.writeText(code.innerText).then(() => { const o = cb.textContent; cb.textContent = "已复制"; setTimeout(() => (cb.textContent = o), 1200); }); return; }
    const tc = e.target.closest(".t-copy"); if (tc) { const md = tc.closest(".turn").querySelector(".md"); navigator.clipboard.writeText(md.dataset.raw || md.innerText).then(() => flashOk(tc)); return; }
    const rg = e.target.closest(".t-regen"); if (rg) { regenerateBot(rg.closest(".turn.bot")); return; }
    const ue = e.target.closest(".u-edit"); if (ue) { editUserTurn(ue.closest(".turn.user")); return; }
    const ur = e.target.closest(".u-rewind"); if (ur) { rewindUserTurn(ur.closest(".turn.user")); return; }
    const uc = e.target.closest(".u-copy"); if (uc) { navigator.clipboard.writeText(uc.closest(".turn.user").dataset.text || "").then(() => flashOk(uc)); }
  });
  function flashOk(btn) { btn.classList.add("ok"); setTimeout(() => btn.classList.remove("ok"), 1100); }
  async function regenerateBot(botTurn) {
    if (activeRunning() || !botTurn) return;
    let u = botTurn.previousElementSibling;
    while (u && !(u.classList && u.classList.contains("user"))) u = u.previousElementSibling;
    if (!u) return;
    const text = u.dataset.text || ""; if (!text) return;
    const users = [...thread.querySelectorAll(".turn.user")];
    const di = users.indexOf(u); if (di < 0) return;
    const idx = (state.hiddenUserTurns || 0) + di;
    await api.rewindHistory(idx);
    let n = u; while (n) { const next = n.nextElementSibling; n.remove(); n = next; }
    doSend(text);
  }
  async function editUserTurn(turn) {
    if (activeRunning() || !turn) return;
    const users = [...thread.querySelectorAll(".turn.user")];
    const di = users.indexOf(turn); if (di < 0) return;
    const idx = (state.hiddenUserTurns || 0) + di; // 窗口化后 DOM 序号 ≠ 历史序号
    const text = turn.dataset.text || "";
    await api.rewindHistory(idx);
    let n = turn; while (n) { const next = n.nextElementSibling; n.remove(); n = next; }
    const inst = composers[composers.length - 1];
    inst.ta.value = text; inst.ta.focus(); inst.ta.dispatchEvent(new Event("input"));
    inst.ta.setSelectionRange(text.length, text.length);
    scrollDown(true);
  }
  /* ── 一体化回溯（检查点）：对话与文件改动一起回退到某条消息之前 ── */
  function rewindUserTurn(turn) {
    if (activeRunning() || !turn) return;
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    ov.innerHTML = '<div class="modal"><div class="modal-h">回溯到这条消息</div>' +
      '<div class="modal-b"><p class="modal-desc">对话将回到这条消息之前，这条消息之后 Agent 做的文件改动也会一并撤销（仅限本次会话里记录到的改动）。消息内容会填回输入框，方便修改后重发。</p></div>' +
      '<div class="modal-f"><button class="btn ghost" data-x>取消</button><button class="btn primary" data-go>回溯</button></div></div>';
    document.body.appendChild(ov);
    const close = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    document.addEventListener("keydown", function esc(e) { if (!document.body.contains(ov)) { document.removeEventListener("keydown", esc); return; } if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
    el("[data-x]", ov).addEventListener("click", close);
    el("[data-go]", ov).addEventListener("click", async () => {
      close();
      const users = [...thread.querySelectorAll(".turn.user")];
      const di = users.indexOf(turn); if (di < 0) return;
      const idx = (state.hiddenUserTurns || 0) + di;
      const text = turn.dataset.text || "";
      const r = await api.rewindCheckpoint(idx);
      let n = turn; while (n) { const next = n.nextElementSibling; n.remove(); n = next; }
      const restored = (r && r.filesRestored) || 0;
      addNotice("⟲ 已回溯到这条消息之前" + (restored ? "，撤销了 " + restored + " 处文件改动" : (r && r.hadCheckpoint ? "（这之后没有文件改动）" : "（本次会话没有可回退的文件记录，仅回退了对话）")));
      const inst = composers[composers.length - 1];
      inst.ta.value = text; inst.ta.focus(); inst.ta.dispatchEvent(new Event("input"));
      inst.ta.setSelectionRange(text.length, text.length);
      refreshUndo(); scrollDown(true);
    });
  }

  /* ── 侧栏交互 ── */
  $("sideToggle").addEventListener("click", () => { $("sidebar").classList.toggle("hidden"); document.body.classList.toggle("side-hidden", $("sidebar").classList.contains("hidden")); });
  $("navSearch").addEventListener("click", () => { const b = $("searchBox"); b.classList.toggle("show"); if (b.classList.contains("show")) $("searchInput").focus(); else { state.filter = ""; $("searchInput").value = ""; renderConvs(); } });
  let searchTimer = null, searchSeq = 0;
  $("searchInput").addEventListener("input", (e) => {
    const q = e.target.value.trim(); state.filter = q.toLowerCase();
    clearTimeout(searchTimer);
    if (!q) { renderConvs(); return; }
    searchTimer = setTimeout(() => runSearch(q), 180);
  });
  const cleanSnip = (s) => String(s)
    .replace(/\\[nrt]/g, " ").replace(/[{}\[\]"]/g, "")
    .replace(/\b(role|parts|text|content|type|name|args|tool|output)\s*:/gi, " ")
    .replace(/\b(user|model|assistant|system)\b/gi, " ")
    .replace(/[,:]+/g, " ").replace(/\s+/g, " ").trim();
  function hl(text, q) {
    const e = escapeHtml(text); if (!q) return e;
    const i = e.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return e;
    return e.slice(0, i) + "<mark>" + e.slice(i, i + q.length) + "</mark>" + e.slice(i + q.length);
  }
  async function runSearch(q) {
    const seq = ++searchSeq, box = $("convList");
    const titleHits = state.convs.filter((m) => (m.title || "").toLowerCase().includes(q.toLowerCase()));
    let contentHits = []; try { contentHits = (await api.searchSessions(q)) || []; } catch (e) { console.warn("agent-ui", e); }
    if (seq !== searchSeq) return; // 只渲染最新一次搜索
    const byId = new Map();
    for (const m of titleHits) byId.set(m.id, { id: m.id, title: m.title, snippet: "" });
    for (const r of contentHits) { const ex = byId.get(r.id); if (ex) ex.snippet = r.snippet; else byId.set(r.id, r); }
    const results = [...byId.values()];
    if (!results.length) { box.innerHTML = '<div class="empty">没搜到相关对话</div>'; return; }
    box.innerHTML = '<div class="search-note">' + results.length + ' 个结果</div>';
    for (const r of results) box.appendChild(convItemEl(r, r.snippet ? hl(cleanSnip(r.snippet), q) : ""));
  }
  /* 左栏文件树（Codex 布局：File Explorer | Chat | Execution 的左栏） */
  async function renderSideTree() {
    const box = $("convList"); if (!box) return;
    let t = "";
    try { t = await api.listTree(); } catch (e) { console.warn("agent-ui", e); }
    if (!t) { box.innerHTML = '<div class="empty">先选择一个项目文件夹</div>'; return; }
    fillTreeInto(box, t);
  }
  $("navFiles").addEventListener("click", () => {
    state.sideMode = state.sideMode === "files" ? "convs" : "files";
    $("navFiles").classList.toggle("on", state.sideMode === "files");
    $("sideSecLabel").textContent = state.sideMode === "files" ? "文件" : "对话";
    if (state.sideMode === "files") renderSideTree();
    else renderConvs();
  });
  $("convList").addEventListener("click", (e) => {
    if (state.sideMode !== "files") return; // 对话模式沿用原有条目点击
    const ln = e.target.closest(".wp-line.file"); if (!ln || !ln.dataset.path) return;
    openFilePreview(ln.dataset.path);
  });
  $("navNew").addEventListener("click", async () => { const r = await api.newSession(); state.activeConv = r && r.id; state.viewDirty = false; goHome(); refreshConvs(); });
  $("navSchedule").addEventListener("click", () => openScheduledPanel());
  $("navSkills").addEventListener("click", () => openSettings("skills"));
  if (api.onScheduledRan) api.onScheduledRan((d) => { refreshConvs(); addNotice("⏰ 一个定时任务已完成" + (d && d.result ? "：" + d.result.slice(0, 60) : "")); });
  if (api.onMcpUpdated) api.onMcpUpdated(() => { if (setPage === "mcp" && $("settings").classList.contains("show")) renderMcpPage($("setBody"));  api.listMcpPrompts?.().then((p) => { state.mcpPrompts = p || []; }).catch(() => {});});
  $("navSettings").addEventListener("click", () => openSettings());

  async function onProjectSwitched(r) {
    if (!r) return;
    state.general = false; // 进入某个项目 = 退出普通对话
    state.cwd = r.cwd; state.projects = r.projects || state.projects;
    if (r.model) state.model = r.model; // 切项目要更新显示的模型（否则界面还显示上个项目的模型，看着像"串"）
    // 项目名优先用「存储的显示名」（和侧栏一致），没有再退回文件夹名——否则重命名过的项目会出现「侧栏名≠顶部名」。
    const knownProj = (state.projects || []).find((p) => p.path === r.cwd);
    state.projectName = (knownProj && knownProj.name) || r.cwd.split("/").pop() || r.cwd;
    state.activeConv = null; // 换项目 = 换视图：断开对上一个项目对话的指向，避免它「在跑」的状态渗到新项目的按钮/线程里
    state.goal = (await api.getGoal()) || "";
    try { const m = await (api.getModelMode ? api.getModelMode() : null); if (m) state.modelMode = m.mode || "single"; } catch (e) { console.warn("agent-ui", e); } // 自动模式按项目各记，切项目要刷新 ⚡ 标签
    updateHero(); renderProjects(); paintComposerMeta(); goHome(); refreshConvs(); renderTopbar(); adBar();
    adDetectResumable(); // 当前项目若有未完成计划、且没有正在跑的自动开发 → 挂出「继续」横幅（内部有 state.autodev 守卫）
  }
  // 顶栏状态条：当前项目 + Git 分支 + 改动数 + 目标（仿 Codex）。
  const FOLDER_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 6.5C3 5.7 3.7 5 4.5 5h4l2 2h9c.8 0 1.5.7 1.5 1.5v9c0 .8-.7 1.5-1.5 1.5h-15C3.7 19 3 18.3 3 17.5v-11z"/></svg>';
  const BRANCH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="6" cy="6" r="2.4"/><circle cx="6" cy="18" r="2.4"/><circle cx="18" cy="8" r="2.4"/><path d="M6 8.4v7.2M18 10.4c0 3.4-4 3-6 5.2"/></svg>';
  const TARGET_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>';
  function renderTopbar() {
    const box = $("tbStatus"); if (!box) return;
    const inChat = !main.classList.contains("home");
    const conv = state.convs.find((c) => c.id === state.activeConv);
    const convTitle = conv ? conv.title : (inChat ? "新对话" : "");
    let html = "";
    if (inChat && convTitle) html += '<span class="tb-title" title="' + escapeHtml(convTitle) + '">' + escapeHtml(convTitle) + '</span><span class="tb-sep"></span>';
    if (inChat && conv && conv.updatedAt) html += '<span class="tb-time" title="最近更新">' + escapeHtml(fmtDay(new Date(conv.updatedAt).getTime())) + '</span>';
    const wsIcon = state.general ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.38 8.38 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.38 8.38 0 0 1 21 11.5z"/></svg>' : FOLDER_SVG;
    // 工作区芯片：纯标签，显示当前在哪（普通对话 / 项目名）。切换工作区统一走输入框的 ＋ 菜单，这里不再重复放按钮。
    html += '<span class="tb-chip proj">' + wsIcon + "<span>" + escapeHtml(state.general ? "普通对话" : (state.projectName || "未选择项目")) + "</span></span>";
    if (state.goal) html += '<button class="tb-chip goal" title="' + escapeHtml(state.goal) + '">' + TARGET_SVG + "<span>目标</span></button>";
    box.innerHTML = html;
    const g = el(".tb-chip.goal", box); if (g) g.addEventListener("click", openGoalModal);
    // Git 分支异步补上
    if (state.projectName) api.gitStatus().then((r) => {
      if (!r || !r.ok || box !== $("tbStatus")) return;
      box.querySelectorAll(".tb-branch").forEach((e) => e.remove()); // 幂等：先清掉已有的分支芯片，避免重复渲染出「两个 master」
      const branch = '<span class="tb-chip tb-branch">' + BRANCH_SVG + "<span>" + escapeHtml(r.branch || "—") + "</span>" + (r.files.length ? ' <span class="tb-dim">' + r.files.length + " 改动</span>" : "") + "</span>";
      el(".tb-chip.proj", box).insertAdjacentHTML("afterend", branch);
    }).catch(() => {});
  }
  function updateHero() { $("hero").textContent = state.projectName ? "我们应该在 " + state.projectName + " 中做些什么？" : "有什么可以帮你？"; }
  function renderProjects() {
    const box = $("projectList");
    box.innerHTML = "";
    // 「普通对话」永远是第一个工作区（无项目的普通聊天），点它切回通用桶。
    { const g = document.createElement("div"); g.className = "p-item general-item" + (state.general ? " on" : "");
      g.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7A8.38 8.38 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.38 8.38 0 0 1 21 11.5z"/></svg><span>普通对话</span>';
      g.addEventListener("click", () => { if (!state.general) enterGeneral(); });
      box.appendChild(g); }
    for (const p of state.projects || []) {
      const b = document.createElement("div"); b.className = "p-item" + (p.path === state.cwd ? " on" : ""); b.title = p.path;
      if (state.renamingProj === p.path) {
        // 内联重命名（与对话行为一致：回车保存 / Esc 取消 / 失焦保存）
        b.classList.add("renaming");
        const inp = document.createElement("input"); inp.className = "c-rename"; inp.value = p.name || "";
        b.appendChild(inp);
        const commit = async (save) => { state.renamingProj = null; if (save && inp.value.trim() && inp.value.trim() !== p.name) { state.projects = (await api.renameProject(p.path, inp.value.trim())) || state.projects; } renderProjects(); };
        inp.addEventListener("keydown", (ev2) => { if (ev2.key === "Enter") { ev2.preventDefault(); commit(true); } else if (ev2.key === "Escape") { ev2.preventDefault(); commit(false); } });
        inp.addEventListener("blur", () => commit(true));
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
        box.appendChild(b); continue;
      }
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 6.5C3 5.7 3.7 5 4.5 5h4l2 2h9c.8 0 1.5.7 1.5 1.5v9c0 .8-.7 1.5-1.5 1.5h-15C3.7 19 3 18.3 3 17.5v-11z"/></svg><span>' + escapeHtml(p.name) + '</span><button class="c-more p-more" title="更多"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></button>';
      b.addEventListener("click", async (ev2) => { if (ev2.target.closest(".p-more")) return; const r = await api.openProject(p.path); onProjectSwitched(r); });
      el(".p-more", b).addEventListener("click", (ev2) => { ev2.stopPropagation(); openProjMenu(ev2.currentTarget, p); });
      box.appendChild(b);
    }
  }
  /* 项目行 ⋯ 菜单：重命名（仅显示名）/ 从列表移除（不删除磁盘文件夹） */
  function openProjMenu(anchor, p) {
    const wt = (state.worktrees || []).find((w) => w.dir === p.path);
    const html = '<div class="menu-item" data-pm="rename"><div class="mi-main"><div class="mi-t">重命名</div></div></div>' +
      (wt
        ? '<div class="menu-item" data-pm="wtmerge"><div class="mi-main"><div class="mi-t">合并回主项目</div><div class="mi-d">把这个副本的改动并回去，然后清理副本</div></div></div>' +
          '<div class="menu-item" data-pm="wtdrop"><div class="mi-main"><div class="mi-t" style="color:var(--red)">丢弃副本</div><div class="mi-d">改动不要了，删除这个副本</div></div></div>'
        : '<div class="menu-item" data-pm="wtnew"><div class="mi-main"><div class="mi-t">开辟隔离副本</div><div class="mi-d">独立的代码副本，跟主项目并行干活互不干扰</div></div></div>') +
      '<div class="menu-item" data-pm="remove"><div class="mi-main"><div class="mi-t" style="color:var(--red)">从列表移除</div><div class="mi-d">只从最近项目里拿掉，文件夹不动</div></div></div>';
    openMenu(anchor, html, true);
    menu.querySelectorAll("[data-pm]").forEach((it) => it.addEventListener("click", async () => {
      const k = it.dataset.pm; closeMenu();
      if (k === "rename") { state.renamingProj = p.path; renderProjects(); }
      else if (k === "remove") { state.projects = (await api.removeProject(p.path)) || []; renderProjects(); }
      else if (k === "wtnew") {
        if (anyRunning()) { addNotice("有任务正在运行，等它结束再开副本", true); return; }
        const r = await api.createWorktree(p.path);
        if (!r || !r.ok) { addNotice("开辟副本失败：" + ((r && r.error) || "未知错误"), true); return; }
        state.worktrees = r.worktrees || [];
        await onProjectSwitched(r);
        addNotice("🌿 已进入隔离副本（独立代码 + 独立分支）。干完后在项目列表右键它 →「合并回主项目」。");
      } else if (k === "wtmerge") {
        if (anyRunning()) { addNotice("有任务正在运行，等它结束再合并", true); return; }
        const r = await api.mergeWorktree(p.path);
        if (!r || !r.ok) { addNotice("合并失败：" + ((r && r.error) || "未知错误"), true); return; }
        state.worktrees = r.worktrees || [];
        await onProjectSwitched(r);
        addNotice("✅ 副本改动已合并回主项目，副本已清理。");
      } else if (k === "wtdrop") {
        if (anyRunning()) { addNotice("有任务正在运行，等它结束再操作", true); return; }
        const r = await api.discardWorktree(p.path);
        if (!r || !r.ok) { addNotice("丢弃失败：" + ((r && r.error) || "未知错误"), true); return; }
        state.worktrees = r.worktrees || [];
        if (r.switched) await onProjectSwitched(r); else { state.projects = r.projects || state.projects; renderProjects(); }
        addNotice("已丢弃副本。");
      }
    }));
  }
  const relTime = (iso) => { if (!iso) return ""; const d = (Date.now() - new Date(iso).getTime()) / 1000; if (d < 3600) return Math.max(1, Math.floor(d / 60)) + " 分钟"; if (d < 86400) return Math.floor(d / 3600) + " 小时"; if (d < 86400 * 7) return Math.floor(d / 86400) + " 天"; return Math.floor(d / 604800) + " 周"; };
  // 时间显示：fmtClock=时:分（消息发送时间）；fmtDay=日期头（含今天/昨天）。
  const fmtClock = (ms) => { try { return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
  const fmtDay = (ms) => { try {
    const d = new Date(ms), now = new Date();
    const day0 = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day0(now) - day0(d)) / 86400000);
    const wd = "日一二三四五六"[d.getDay()];
    const base = (d.getFullYear() === now.getFullYear() ? "" : d.getFullYear() + "年") + (d.getMonth() + 1) + "月" + d.getDate() + "日 周" + wd;
    return diff === 0 ? "今天 · " + base : diff === 1 ? "昨天 · " + base : base;
  } catch { return ""; } };
  function dateDivider(ms) { const d = document.createElement("div"); d.className = "date-div"; d.innerHTML = '<span>' + escapeHtml(fmtDay(ms) || "") + '</span>'; return d; }
  async function refreshConvs() { try { state.convs = (await api.listSessions()) || []; } catch (e) { console.warn("agent-ui", e); } renderConvs(); }
  // 单条会话（带悬停 ⋯ 菜单 / 内联重命名）；snippetHtml 用于搜索结果。
  function convItemEl(m, snippetHtml) {
    const row = document.createElement("div");
    row.className = "c-item" + (m.id === state.activeConv ? " on" : "") + (snippetHtml ? " search-hit" : "");
    if (state.renamingId === m.id) {
      row.classList.add("renaming");
      const inp = document.createElement("input"); inp.className = "c-rename"; inp.value = m.title || "";
      row.appendChild(inp);
      const commit = async (save) => {
        state.renamingId = null;
        if (save && inp.value.trim() && inp.value.trim() !== m.title) { await api.renameSession(m.id, inp.value.trim()); }
        refreshConvs();
      };
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); commit(true); } else if (e.key === "Escape") { e.preventDefault(); commit(false); } });
      inp.addEventListener("blur", () => commit(true));
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
      return row;
    }
    const isRunning = isConvRunning(m.id);
    row.innerHTML = (isRunning ? '<span class="c-run" title="任务运行中"></span>' : "") +
      '<span class="ct">' + hl(m.title || "对话", state.filter) + "</span>" +
      (snippetHtml ? '<span class="c-snip">' + snippetHtml + "</span>" : '<span class="cd">' + (isRunning ? "运行中" : relTime(m.updatedAt)) + "</span>") +
      '<button class="c-more" title="更多"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></button>';
    row.addEventListener("click", (e) => { if (e.target.closest(".c-more")) return; openConv(m.id); });
    el(".c-more", row).addEventListener("click", (e) => { e.stopPropagation(); openConvMenu(e.currentTarget, m); });
    return row;
  }
  function openConvMenu(anchor, m) {
    const html = '<div class="menu-item" data-act="rename"><div class="mi-main"><div class="mi-t">重命名</div></div></div>' +
      '<div class="menu-item danger" data-act="delete"><div class="mi-main"><div class="mi-t">删除对话</div></div></div>';
    openMenu(anchor, html, false);
    el('[data-act="rename"]', menu).addEventListener("click", () => { closeMenu(); state.renamingId = m.id; renderConvs(); });
    const del = el('[data-act="delete"]', menu);
    del.addEventListener("click", async () => {
      if (del.dataset.confirm) {
        closeMenu();
        await api.deleteSession(m.id);
        if (state.activeConv === m.id) { state.activeConv = null; goHome(); }
        refreshConvs();
      } else { del.dataset.confirm = "1"; el(".mi-t", del).textContent = "确认删除？"; }
    });
  }
  function renderConvs() {
    if (state.sideMode === "files") return; // 文件树模式下不覆写左栏
    const box = $("convList"); let list = state.convs;
    if (state.filter) list = list.filter((m) => (m.title || "").toLowerCase().includes(state.filter));
    if (!list.length) { box.innerHTML = '<div class="empty">' + (state.filter ? "无匹配对话" : "暂无对话") + "</div>"; return; }
    box.innerHTML = "";
    for (const m of list) box.appendChild(convItemEl(m));
  }
  async function openConv(id) {
    if (isConvRunning(id) && id === state.activeConv) return; // 正在看着跑，无需重载
    if (state.queue.length && id !== state.activeConv) { state.queue = []; state.qPaused = false; renderQueue(); } // 排队消息属于原对话，切走即作废
    const r = await api.resumeSession(id); if (!r) return;
    state.activeConv = r.id; main.classList.remove("home"); mountDock(); clearThread();
    // 对话顶部日期头：所有对话都能看到「这段对话是哪天的」（历史没存每条时间，用会话更新时间）。
    { const meta = (state.convs || []).find((c) => c.id === id); const dts = (meta && meta.updatedAt) || r.updatedAt; if (dts) thread.appendChild(dateDivider(new Date(dts).getTime())); }
    // 长对话窗口化：只渲染最近 150 条，更早的点「加载更早」按块补载（滚动位置保持不动）。
    // 完整重建：文字气泡 + 工具行（写文件/命令，带结果）——关掉重开也能看到全部记录，不只剩文字。
    const items = [];
    const toolById = {};
    for (const c of r.history || []) {
      for (const p of c.parts || []) {
        if (typeof p.text === "string" && p.text.trim()) items.push({ u: c.role === "user", text: p.text.trim() });
        else if (p.functionCall) { const it = { tool: p.functionCall.name, args: p.functionCall.args }; items.push(it); if (p.functionCall.id) toolById[p.functionCall.id] = it; }
        else if (p.functionResponse) {
          const fr = p.functionResponse, resp = fr.response || {};
          const out = typeof resp.output === "string" ? resp.output : (typeof resp.error === "string" ? resp.error : "");
          const ok = !(typeof resp.error === "string");
          const it = fr.id && toolById[fr.id]; if (it) { it.result = out; it.ok = ok; }
        }
      }
    }
    const elFor = (it) => it.tool ? buildToolRowStatic(it) : (it.u ? buildUserTurn(it.text) : buildBotTurn(it.text));
    const CHUNK = 150;
    let start = Math.max(0, items.length - CHUNK);
    state.hiddenUserTurns = items.slice(0, start).filter((x) => x.u).length;
    if (start > 0) {
      const btn = document.createElement("button"); btn.className = "load-earlier";
      btn.textContent = "加载更早的 " + start + " 条消息";
      thread.appendChild(btn);
      btn.addEventListener("click", () => {
        const prevStart = start;
        start = Math.max(0, start - CHUNK);
        const frag = document.createDocumentFragment();
        for (const it of items.slice(start, prevStart)) frag.appendChild(elFor(it));
        const sc = $("scroll"); const prevH = sc.scrollHeight;
        thread.insertBefore(frag, btn.nextSibling);
        sc.scrollTop += sc.scrollHeight - prevH; // 视口锚定：加载不跳动
        state.hiddenUserTurns = items.slice(0, start).filter((x) => x.u).length;
        if (start === 0) btn.remove(); else btn.textContent = "加载更早的 " + start + " 条消息";
      });
    }
    for (const it of items.slice(start)) thread.appendChild(elFor(it));
    // 切回正在后台跑的对话：标记视图不完整（进行中的细节看不到），跑完自动重载补全。
    state.viewDirty = isConvRunning(id);
    if (state.viewDirty) showThinking("任务在后台进行中…完成后自动刷新");
    renderConvs(); renderTopbar(); syncSend(); scrollDown(true);
    refreshCtxUse(); // 切进对话即刷新上下文用量，不必等某轮跑完
  }

  /* ═══════════ 设置界面 ═══════════ */
  const SET_PAGES = [
    { id: "general", grp: "个人", label: "常规", icon: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.3l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2.2-1.3L14 2h-4l-.3 2.4a7 7 0 0 0-2.2 1.3l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.3l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2.2 1.3L10 22h4l.3-2.4a7 7 0 0 0 2.2-1.3l2.4 1 2-3.4-2-1.6A7 7 0 0 0 19 12z"/>' },
    { id: "appearance", grp: "个人", label: "外观", icon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/>' },
    { id: "config", grp: "个人", label: "配置", icon: '<path d="M4 6h16M4 12h16M4 18h10"/>' },
    { id: "persona", grp: "个人", label: "个性化", icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>' },
    { id: "memory", grp: "个人", label: "记忆", icon: '<path d="M9 3v2M15 3v2M9 19v2M15 19v2M3 9h2M3 15h2M19 9h2M19 15h2"/><rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/>' },
    { id: "keys", grp: "个人", label: "键盘快捷键", icon: '<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M9 13h6"/>' },
    { id: "usage", grp: "个人", label: "使用情况", icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
    { id: "tools", grp: "集成", label: "工具", icon: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.7 2.7-2-2 2.7-2.7z"/>' },
    { id: "skills", grp: "集成", label: "技能（插件）", icon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>' },
    { id: "mcp", grp: "集成", label: "MCP 服务器", icon: '<path d="M4 7h16M4 12h16M4 17h16"/>' },
    { id: "subagents", grp: "集成", label: "子 Agent", icon: '<circle cx="8" cy="9" r="3"/><circle cx="17" cy="14" r="2.5"/><path d="M2 20c0-3 3-5 6-5M13 20c0-2 2-3.5 4-3.5"/>' },
    { id: "agentmarket", grp: "集成", label: "智能体市场", icon: '<path d="M3 9l1-5h16l1 5M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M4 9h16M9 13h6"/>' },
    { id: "discover", grp: "集成", label: "🔥 热门发现", icon: '<path d="M12 2s5 4 5 9a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5C9 8 12 6 12 2z"/><path d="M9.5 20.5h5"/>' },
    { id: "computer", grp: "集成", label: "电脑操控", icon: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/>' },
    { id: "connection", grp: "编码", label: "连接", icon: '<path d="M9 17H7a5 5 0 0 1 0-10h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8"/>' },
    { id: "git", grp: "编码", label: "Git", icon: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="9" r="2.5"/><path d="M6 8.5v7M18 11.5c0 3-4 2.5-6 4.5"/>' },
    { id: "github", grp: "编码", label: "GitHub", icon: '<path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.4-2.2-.2-4.6-1.1-4.6-4.9 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.6 0 0 .8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-1.3 2.7-1 2.7-1 .5 1.3.2 2.3.1 2.6.6.7 1 1.6 1 2.7 0 3.8-2.4 4.7-4.6 4.9.3.3.6.9.6 1.9v2.8c0 .3.2.6.7.5A10 10 0 0 0 12 2z"/>' },
    { id: "hooks", grp: "编码", label: "钩子", icon: '<path d="M18 6v7a5 5 0 0 1-10 0V9a3 3 0 0 1 6 0v4a1 1 0 0 1-2 0V9"/>' },
    { id: "env", grp: "编码", label: "环境变量", icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>' },
    { id: "about", grp: "关于", label: "关于", icon: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/>' },
  ];
  let setPage = "general";
  function openSettings(page) { closeMenu(); setPage = page || "general"; $("settings").classList.add("show"); renderSetNav(); renderSetBody(); }
  $("setBack").addEventListener("click", () => $("settings").classList.remove("show"));
  function renderSetNav() {
    const nav = $("setNav"); let html = ""; let lastGrp = "";
    for (const p of SET_PAGES) { if (p.grp !== lastGrp) { html += '<div class="set-grp">' + p.grp + "</div>"; lastGrp = p.grp; } html += '<button class="set-item ' + (p.id === setPage ? "on" : "") + '" data-page="' + p.id + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">' + p.icon + "</svg>" + p.label + "</button>"; }
    nav.innerHTML = html;
    nav.querySelectorAll("[data-page]").forEach((b) => b.addEventListener("click", () => { setPage = b.dataset.page; renderSetNav(); renderSetBody(); }));
  }
  let agentEditing = null; // null | {name,description,tools,prompt,isNew}
  async function renderAgentsPage(body) {
    const defs = (await api.listAgents()) || [];
    const toolLabel = (t) => t === "all" ? "全部工具" : t === "read" ? "只读" : (t || "只读");
    if (!agentEditing) {
      const rows = defs.length ? defs.map((d) =>
        '<div class="row"><div class="rmain"><div class="rt">' + escapeHtml(d.name) + ' <span class="mtype">' + escapeHtml(toolLabel(d.tools)) + '</span>' + (d.custom ? '<span class="mtype">自定义</span>' : '<span class="mtype">内置</span>') + '</div><div class="rd">' + escapeHtml(d.description || "（无描述）") + '</div></div>' +
        '<button class="sched-ic" data-edita="' + escapeHtml(d.name) + '" title="编辑"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h4L18 10l-4-4L4 16z"/></svg></button>' +
        (d.custom ? '<button class="sched-ic" data-dela="' + escapeHtml(d.name) + '" title="删除"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' : "") + "</div>").join("") :
        '<div class="row"><div class="rmain"><div class="rd">还没有子 Agent。建一个专职小助手（如“审查员”“实现者”），主 Agent 就能把相应的活分派给它。</div></div></div>';
      const dm = state.settings.delegateMode || "proactive";
      body.innerHTML = '<h1 class="set-title">子 Agent</h1><p class="set-sub">给主 Agent 配几个专职小助手。它用 delegate 把独立子任务分派给它们，各自带独立上下文，互不干扰。自定义的存在 <code>~/.agent/agents/</code>。</p>' +
        '<div class="rows" style="margin-bottom:14px"><div class="row"><div class="rmain"><div class="rt">委派积极度</div><div class="rd">主动=命中专家领域就派（质量优先）；仅明示=只有你点名才派（省 token）；关闭=完全不派活。</div></div><div class="sched-seg" id="dmSeg">' +
          '<button data-v="proactive" class="' + (dm === "proactive" ? "on" : "") + '">主动</button>' +
          '<button data-v="explicit" class="' + (dm === "explicit" ? "on" : "") + '">仅明示</button>' +
          '<button data-v="off" class="' + (dm === "off" ? "on" : "") + '">关闭</button></div></div></div>' +
        '<div class="rows">' + rows + "</div><button class=\"mcp-addbtn\" id=\"agentAdd\">＋ 新建子 Agent</button>";
      body.querySelectorAll("#dmSeg button").forEach((b) => b.addEventListener("click", async () => {
        const v = b.dataset.v; state.settings.delegateMode = v;
        await api.setSettings({ delegateMode: v });
        toast(v === "off" ? "已关闭子 Agent 委派" : v === "explicit" ? "委派改为「仅明示」：只有你点名才派活" : "委派改为「主动」：命中专家领域会主动派");
        renderAgentsPage(body);
      }));
      body.querySelectorAll("[data-edita]").forEach((b) => b.addEventListener("click", () => { const d = defs.find((x) => x.name === b.dataset.edita); agentEditing = Object.assign({ isNew: false }, d); renderAgentsPage(body); }));
      body.querySelectorAll("[data-dela]").forEach((b) => b.addEventListener("click", async () => { await api.deleteAgent(b.dataset.dela); renderAgentsPage(body); }));
      el("#agentAdd", body).addEventListener("click", () => { agentEditing = { name: "", description: "", tools: "read", prompt: "", isNew: true }; renderAgentsPage(body); });
      return;
    }
    const e = agentEditing;
    body.innerHTML = '<h1 class="set-title">' + (e.isNew ? "新建子 Agent" : "编辑 " + escapeHtml(e.name)) + "</h1>" +
      '<div class="mcp-form">' +
      '<input class="mcp-in" id="aName" placeholder="名字（英文/拼音，如 reviewer）" value="' + escapeHtml(e.name) + '"' + (e.isNew ? "" : " readonly") + ">" +
      '<input class="mcp-in" id="aDesc" placeholder="一句话简介（主 Agent 靠它决定何时分派）" value="' + escapeHtml(e.description || "") + '">' +
      '<div class="seg-line"><div class="seg-label">工具权限</div><div class="sched-seg" id="aTools"><button data-v="read" class="' + (e.tools !== "all" ? "on" : "") + '">只读</button><button data-v="all" class="' + (e.tools === "all" ? "on" : "") + '">全部（可改文件/执行）</button></div></div>' +
      '<textarea class="cfg-ta" id="aPrompt" placeholder="这个子 Agent 的系统提示（它是谁、怎么干活）">' + escapeHtml(e.prompt || "") + "</textarea>" +
      '<div class="mcp-actions"><button class="btn ghost" id="aCancel">取消</button><button class="btn primary" id="aSave">保存</button></div></div>';
    let tools = e.tools === "all" ? "all" : "read";
    body.querySelectorAll("#aTools button").forEach((b) => b.addEventListener("click", () => { tools = b.dataset.v; body.querySelectorAll("#aTools button").forEach((x) => x.classList.toggle("on", x === b)); }));
    el("#aCancel", body).addEventListener("click", () => { agentEditing = null; renderAgentsPage(body); });
    el("#aSave", body).addEventListener("click", async () => {
      const name = el("#aName", body).value.trim(); if (!name) { el("#aName", body).style.borderColor = "var(--red)"; return; }
      await api.saveAgent({ name, description: el("#aDesc", body).value.trim(), tools, prompt: el("#aPrompt", body).value });
      agentEditing = null; renderAgentsPage(body);
    });
  }

  // 模型模式（单选 / 自动：本地写→API 审→本地修→仍不过 API 接手）
  const isLocalUrl = (u) => !u || /127\.0\.0\.1|localhost|0\.0\.0\.0/.test(u);
  async function renderModelMode(box, profiles) {
    if (!box || !api.getModelMode) { if (box) box.innerHTML = '<div class="set-sub">当前版本不支持</div>'; return; }
    const mm = (await api.getModelMode()) || { mode: "single", profiles: profiles || [] };
    const profs = mm.profiles || profiles || [];
    const auto = mm.mode === "auto";
    const curModel = (state.model || "").replace(/^.*\//, "");
    const curIsLocal = isLocalUrl(state.baseUrl);
    const activeInProfiles = profs.some((p) => p.baseUrl === state.baseUrl);
    // 当前活跃连接是 API（非本地）且还没存成档案 → 提供一键「存当前连接作审查」
    const canQuickSave = !curIsLocal && !activeInProfiles;
    // 「质量优先」总开关：蓝图 + 精修 + 接手 三个强模型把关同时开着才算「优先」
    const qualityOn = (mm.autoPlan !== false) && !!mm.apiPolishUi && (mm.autoEscalate !== false);
    const reviewerSet = !!mm.reviewerProfile;
    const opts = '<option value="">— 选一个 API 连接作审查 —</option>' + profs.map((p) => '<option value="' + p.id + '"' + (p.id === mm.reviewerProfile ? " selected" : "") + '>' + escapeHtml(p.name) + (p.model ? "（" + escapeHtml(p.model.replace(/^.*\//, "")) + "）" : "（未指定模型）") + (p.hasKey ? " 🔑" : "") + "</option>").join("");
    box.innerHTML =
      '<div class="mode-seg" id="mmSeg"><button data-m="single" class="' + (!auto ? "on" : "") + '"><div class="mm-t">单选模型</div><div class="mm-d">只用当前这一个模型，简单直接</div></button>' +
      '<button data-m="auto" class="' + (auto ? "on" : "") + '"><div class="mm-t">自动（本地写 · API 审）</div><div class="mm-d">本地优先干活省 token；本地陷入循环/卡死时 API 自动接手，做完自动切回本地；改完代码由 API 审查把关、本地修</div></button></div>' +
      (auto ? '<div class="rows" style="margin-top:10px">' +
        // ✨ 质量优先总开关：一键把「强模型全程把关」该开的都开上，小白只管开这个
        '<div class="row" style="border:1px solid var(--link);border-radius:12px;padding:12px"><div class="rmain"><div class="rt">✨ 质量优先 —— 强模型全程把关<span style="color:var(--muted)">（小白推荐）</span></div><div class="rd">一键开启：让关键把关模型全程<b>定蓝图 → 审查 → 接手 → 精修界面</b>，本地模型扛量。成品质量最稳（会费一些 API 额度）。不想操心就开它，下面几项会自动配好。' + (reviewerSet ? "" : '<b style="color:var(--amber)">（需先在下面选好「关键把关模型」才生效）</b>') + '</div></div><div class="toggle ' + (qualityOn ? "on" : "") + '" id="mmQuality"></div></div>' +
        // 主力模型（worker = 当前活跃连接）：明确告诉用户是谁在写代码，并在不是本地时提醒
        '<div class="row"><div class="rmain"><div class="rt">主力模型（写代码）· ' + escapeHtml(curModel || "未知") + '</div><div class="rd">' + (curIsLocal ? "当前是本地模型，扛量省 token —— 正确姿势 👍" : "⚠ 当前主力是 API 模型（不省 token）。想省 token 应把主力切回本地：上面点「本地 oMLX」预设 → 保存并测试。") + '</div></div></div>' +
        '<div class="row"><div class="rmain"><div class="rt">关键把关模型（定蓝图·审查·接手·精修都用它）</div><div class="rd">整个自动模式里，所有「动脑子」的环节都用这个 API 连接——它越强，成品下限越高。<b>追求质量就设成你最强的模型（如 Claude）</b>；想省钱用 DeepSeek reasoner 档也行，别用 flash。本地模型只负责扛量写代码。</div></div><select class="mm-select" id="mmReviewer">' + opts + '</select></div>' +
        // 视觉走查模型单独指定：看图是硬需求（把关模型如 DeepSeek 不会看图时，视觉走查专用 MiMo 等全模态模型）
        '<div class="row"><div class="rmain"><div class="rt">视觉走查模型（看截图评审 UI 质感）</div><div class="rd">全自动开发的「视觉走查」环节把页面截图发给它挑质感问题——<b>必须选能看图的模型（如 MiMo 全模态）</b>。留空则用上面的把关模型（它不会看图时走查会自动跳过）。这样把关归 DeepSeek 动脑、看图归 MiMo，各干各的。</div></div><select class="mm-select" id="mmVision"><option value="">— 留空 = 用把关模型 —</option>' + profs.map((p) => '<option value="' + p.id + '"' + (p.id === mm.visionProfile ? " selected" : "") + '>' + escapeHtml(p.name) + (p.model ? "（" + escapeHtml(p.model.replace(/^.*\//, "")) + "）" : "") + '</option>').join("") + '</select></div>' +
        '<div class="row"><div class="rmain"><div class="rt">测试审查模型连接</div><div class="rd" id="mmTestOut" style="white-space:pre-line">点右边按钮，当场发个真实请求，看 API 到底接没接上、失败原因是什么。</div></div><button class="pill-mini" id="mmTest">测试连接</button></div>' +
        '<div class="row"><div class="rmain"><div class="rt">API 先定项目蓝图（本地照做）</div><div class="rd">每个项目开头，让 API 模型定一份「架构 + 设计系统（配色/间距/组件/精致细节）」蓝图并存盘，本地全程严格遵循——决定成品是「能跑」还是「高级」。<b>每项目只定一次</b>，几乎不费额度、也不易触发限流。</div></div><div class="toggle ' + (mm.autoPlan !== false ? "on" : "") + '" id="mmPlan"></div></div>' +
        '<div class="row"><div class="rmain"><div class="rt">门面 UI 由 API 亲自精修 <span style="color:var(--amber)">· 费 token</span></div><div class="rd">改了界面后，让强模型按蓝图把 UI 提升到「高级、精致」水准（登录页/首页等门面页最值）。这一步花点 API 额度，但直接决定观感档次——追求成品质量建议开。</div></div><div class="toggle ' + (mm.apiPolishUi ? "on" : "") + '" id="mmPolish"></div></div>' +
        (canQuickSave ? '<div class="row"><div class="rmain"><div class="rt">快捷</div><div class="rd">把当前连接（' + escapeHtml(curModel) + '）直接存为审查模型。</div></div><button class="pill-mini" id="mmQuickSave">存当前连接作审查</button></div>' : "") +
        '<div class="row"><div class="rmain"><div class="rt">审查轮数</div><div class="rd">API 审查→本地修 最多循环几轮，超了才让 API 接手。追求质量可设 1 轮，本地一次修不好就让强模型直接接手。</div></div><div class="segset" id="mmCycles">' + [1, 2, 3].map((n) => '<button data-c="' + n + '" class="' + ((mm.reviewCycles || 2) === n ? "on" : "") + '">' + n + " 轮</button>").join("") + '</div></div>' +
        '<div class="row"><div class="rmain"><div class="rt">最终由 API 接手</div><div class="rd">本地多轮仍没通过审查时，让 API 模型直接把它修好（会消耗一些 API token）。追求「代码完美」建议开。</div></div><div class="toggle ' + (mm.autoEscalate !== false ? "on" : "") + '" id="mmEsc"></div></div>' +
        "</div>" +
        (profs.length === 0 && !canQuickSave ? '<div class="set-sub" style="color:var(--amber);margin-top:8px">⚠ 还没有可作审查的 API 连接。先在上面填好 API 地址+密钥，点「保存为连接」。</div>' : "")
      : "");
    box.querySelectorAll("#mmSeg button").forEach((b) => b.addEventListener("click", async () => { await api.setModelMode({ mode: b.dataset.m }); state.modelMode = b.dataset.m; state.settings.modelMode = b.dataset.m; renderModelMode(box, profs); paintComposerMeta(); }));
    const rev = el("#mmReviewer", box); if (rev) rev.addEventListener("change", () => api.setModelMode({ reviewerProfile: rev.value }));
    const vis = el("#mmVision", box); if (vis) vis.addEventListener("change", async () => { await api.setModelMode({ visionProfile: vis.value }); toast(vis.value ? "视觉走查将用「" + (vis.options[vis.selectedIndex].text || "").split("（")[0] + "」看图" : "视觉走查回退用把关模型"); });
    const mq = el("#mmQuality", box);
    if (mq) mq.addEventListener("click", async () => {
      const turnOn = !mq.classList.contains("on"); // 一键把「蓝图/精修/接手」三个强模型把关同时开或关
      await api.setModelMode({ autoPlan: turnOn, apiPolishUi: turnOn, autoEscalate: turnOn });
      renderModelMode(box, profs);
    });
    const mt = el("#mmTest", box), mto = el("#mmTestOut", box);
    if (mt && mto) mt.addEventListener("click", async () => {
      mt.disabled = true; const old = mt.textContent; mt.textContent = "测试中…";
      mto.style.color = "var(--muted)"; mto.textContent = "正在给审查模型发送真实请求…";
      try {
        const r = await api.testReviewer();
        if (r.ok) { mto.style.color = "var(--green)"; mto.textContent = "✓ 连接成功（" + (r.name || "") + " · " + (r.model || "") + " · " + r.ms + "ms）回复：" + (r.reply || "（空）"); }
        else { mto.style.color = "var(--red)"; mto.textContent = "✗ 连接失败" + (r.kind ? "：" + r.kind : "") + "\n" + (r.error || "未知错误"); }
      } catch (e) { mto.style.color = "var(--red)"; mto.textContent = "✗ 测试出错：" + String(e && e.message || e); }
      mt.disabled = false; mt.textContent = old;
    });
    box.querySelectorAll("#mmCycles button").forEach((b) => b.addEventListener("click", async () => { await api.setModelMode({ reviewCycles: +b.dataset.c }); renderModelMode(box, profs); }));
    const esc = el("#mmEsc", box); if (esc) esc.addEventListener("click", async () => { await api.setModelMode({ autoEscalate: !esc.classList.contains("on") }); renderModelMode(box, profs); });
    const pl = el("#mmPlan", box); if (pl) pl.addEventListener("click", async () => { await api.setModelMode({ autoPlan: !pl.classList.contains("on") }); renderModelMode(box, profs); });
    const po = el("#mmPolish", box); if (po) po.addEventListener("click", async () => { await api.setModelMode({ apiPolishUi: !po.classList.contains("on") }); renderModelMode(box, profs); });
    const qs = el("#mmQuickSave", box);
    if (qs) qs.addEventListener("click", async () => {
      // 一键把当前活跃连接（含钥匙串里的密钥）存成档案，并选为审查模型
      const r = await api.saveConnProfile({ name: curModel || "审查模型", baseUrl: state.baseUrl, model: state.model }); // 不传 apiKey → 后端复用当前已存密钥
      const saved = (r && r.profiles || []).find((p) => p.baseUrl === state.baseUrl);
      if (saved) await api.setModelMode({ reviewerProfile: saved.id });
      renderSetBody(); // 整页重渲染，连「已保存的连接」区一并出现
    });
  }

  async function renderPerms(box) {
    if (!box) return;
    const cfg = (await api.getPermissions()) || { allow: [], deny: [] };
    const ruleRow = (kind, rule) => '<div class="row"><div class="rmain"><div class="rt" style="font-family:var(--mono);font-size:12.5px"><span class="mdot ' + (kind === "allow" ? "ok" : "err") + '"></span>' + escapeHtml(rule) + '</div></div><button class="sched-ic" data-delp="' + kind + "|" + escapeHtml(rule) + '" title="删除"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>';
    const rows = (cfg.allow.length + cfg.deny.length)
      ? cfg.allow.map((r) => ruleRow("allow", r)).join("") + cfg.deny.map((r) => ruleRow("deny", r)).join("")
      : '<div class="row"><div class="rmain"><div class="rd">还没有规则。加一条，让某些命令/工具直接放行或直接拦下。</div></div></div>';
    box.innerHTML = '<div class="rows">' + rows + '</div>' +
      '<div class="mcp-form" style="margin-top:10px"><div class="sched-seg" id="permKind"><button data-v="allow" class="on">允许</button><button data-v="deny">禁止</button></div>' +
      '<div style="display:flex;gap:8px"><input class="mcp-in" id="permRule" placeholder="如 executeCommand:git * 或 writeFile:*.env"><button class="btn primary" id="permAdd" style="flex-shrink:0">添加</button></div></div>';
    box.querySelectorAll("[data-delp]").forEach((b) => b.addEventListener("click", async () => {
      const [kind, rule] = b.dataset.delp.split("|");
      const next = { allow: cfg.allow.slice(), deny: cfg.deny.slice() };
      next[kind] = next[kind].filter((r) => r !== rule);
      await api.savePermissions(next); renderPerms(box);
    }));
    let kind = "allow";
    box.querySelectorAll("#permKind button").forEach((b) => b.addEventListener("click", () => { kind = b.dataset.v; box.querySelectorAll("#permKind button").forEach((x) => x.classList.toggle("on", x === b)); }));
    el("#permAdd", box).addEventListener("click", async () => {
      const rule = el("#permRule", box).value.trim(); if (!rule) { el("#permRule", box).style.borderColor = "var(--red)"; return; }
      const next = { allow: cfg.allow.slice(), deny: cfg.deny.slice() };
      if (!next[kind].includes(rule)) next[kind].push(rule);
      await api.savePermissions(next); renderPerms(box);
    });
  }

  let hooksAdding = null; // null | {phase, matcher, command}
  async function renderHooksPage(body) {
    const cfg = (await api.getHooks()) || { preToolUse: [], postToolUse: [] };
    const HK_PHASES = { preToolUse: "执行前", postToolUse: "执行后", sessionStart: "会话开始", stop: "任务结束" };
    const all = [];
    for (const ph of Object.keys(HK_PHASES)) (cfg[ph] || []).forEach((r, i) => all.push({ phase: ph, i, matcher: r.matcher || ".*", command: r.command || "" }));
    const save = async (next) => { await api.saveHooks(next); renderHooksPage(body); };
    if (!hooksAdding) {
      const rows = all.length ? all.map((r) =>
        '<div class="row"><div class="rmain"><div class="rt">' + (HK_PHASES[r.phase] || r.phase) + ' · <span class="mtype">' + escapeHtml(r.matcher) + '</span></div><div class="rd" style="font-family:var(--mono);font-size:12px">' + escapeHtml(r.command) + '</div></div>' +
        '<button class="sched-ic" data-delhook="' + r.phase + ":" + r.i + '" title="删除"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>').join("") :
        '<div class="row"><div class="rmain"><div class="rd">还没有钩子。加一个，让 Agent 在改文件后自动格式化、或在执行某类工具前先检查。</div></div></div>';
      body.innerHTML = '<h1 class="set-title">钩子</h1><p class="set-sub">在特定时机自动运行命令：<b>执行前</b>（非零退出可拦截工具）、<b>执行后</b>（如自动格式化）、<b>会话开始</b>、<b>任务结束</b>（如发通知）。命令里可用 <code>$AGENT_TOOL_NAME</code>、<code>$AGENT_CWD</code>。配置存 <code>~/.agent/hooks.json</code>。</p>' +
        '<div class="rows">' + rows + '</div><button class="mcp-addbtn" id="hookAdd">＋ 新建钩子</button>';
      body.querySelectorAll("[data-delhook]").forEach((b) => b.addEventListener("click", async () => {
        const [phase, idx] = b.dataset.delhook.split(":"); const next = { preToolUse: cfg.preToolUse || [], postToolUse: cfg.postToolUse || [], sessionStart: cfg.sessionStart || [], stop: cfg.stop || [] };
        next[phase] = next[phase].filter((_, k) => k !== Number(idx)); save(next);
      }));
      el("#hookAdd", body).addEventListener("click", () => { hooksAdding = { phase: "postToolUse", matcher: "", command: "" }; renderHooksPage(body); });
      return;
    }
    const d = hooksAdding;
    body.innerHTML = '<h1 class="set-title">新建钩子</h1>' +
      '<div class="mcp-form">' +
      '<div class="seg-line"><div class="seg-label">时机</div><div class="sched-seg" id="hkPhase"><button data-v="preToolUse" class="' + (d.phase === "preToolUse" ? "on" : "") + '">执行前（可拦截）</button><button data-v="postToolUse" class="' + (d.phase === "postToolUse" ? "on" : "") + '">执行后</button><button data-v="sessionStart" class="' + (d.phase === "sessionStart" ? "on" : "") + '">会话开始</button><button data-v="stop" class="' + (d.phase === "stop" ? "on" : "") + '">任务结束</button></div></div>' +
      '<input class="mcp-in" id="hkMatcher" placeholder="匹配哪些工具（正则），如 writeFile|editFile 或 .*（全部）" value="' + escapeHtml(d.matcher) + '">' +
      '<input class="mcp-in" id="hkCmd" placeholder="要运行的命令，如 npx prettier --write $AGENT_CWD" value="' + escapeHtml(d.command) + '">' +
      '<div class="mcp-actions"><button class="btn ghost" id="hkCancel">取消</button><button class="btn primary" id="hkSave">保存</button></div></div>';
    let phase = d.phase;
    body.querySelectorAll("#hkPhase button").forEach((b) => b.addEventListener("click", () => { phase = b.dataset.v; body.querySelectorAll("#hkPhase button").forEach((x) => x.classList.toggle("on", x === b)); }));
    el("#hkCancel", body).addEventListener("click", () => { hooksAdding = null; renderHooksPage(body); });
    el("#hkSave", body).addEventListener("click", async () => {
      const command = el("#hkCmd", body).value.trim(); if (!command) { el("#hkCmd", body).style.borderColor = "var(--red)"; return; }
      const matcher = el("#hkMatcher", body).value.trim() || ".*";
      const next = { preToolUse: cfg.preToolUse || [], postToolUse: cfg.postToolUse || [], sessionStart: cfg.sessionStart || [], stop: cfg.stop || [] };
      next[phase] = next[phase].concat([{ matcher, command }]);
      hooksAdding = null; await api.saveHooks(next); renderHooksPage(body);
    });
  }

  let mcpAdding = false;
  async function renderMcpPage(body) {
    const servers = (await api.listMcp()) || [];
    const dot = (s) => s.connected ? '<span class="mdot ok"></span>' : (s.error ? '<span class="mdot err"></span>' : '<span class="mdot"></span>');
    const rows = servers.length ? servers.map((s) =>
      '<div class="row"><div class="rmain"><div class="rt">' + dot(s) + escapeHtml(s.name) + ' <span class="mtype">' + s.type + '</span></div><div class="rd">' +
      (s.connected ? "已连接 · " + s.tools + " 个工具" : s.error ? "连接失败：" + escapeHtml(s.error.slice(0, 60)) : "未连接") +
      (s.url ? " · " + escapeHtml(s.url) : s.command ? " · " + escapeHtml(s.command + " " + (s.args || []).join(" ")) : "") +
      '</div></div><button class="sched-ic" data-delmcp="' + escapeHtml(s.name) + '" title="删除"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>').join("") :
      '<div class="row"><div class="rmain"><div class="rd">还没有接入任何外部工具。添加一个 MCP 服务器，Agent 就能用它的工具（数据库、浏览器、各类 API…）。</div></div></div>';
    const form = mcpAdding ?
      '<div class="set-section">添加服务器</div><div class="mcp-form">' +
      '<input class="mcp-in" id="mcpName" placeholder="名字（如 calc、postgres）">' +
      '<div class="sched-seg" id="mcpType"><button data-t="stdio" class="on">本地命令 (stdio)</button><button data-t="sse">远程 (SSE)</button></div>' +
      '<div id="mcpFields"><input class="mcp-in" id="mcpCmd" placeholder="命令，如 node 或 npx"><input class="mcp-in" id="mcpArgs" placeholder="参数（空格分隔），如 server.mjs 或 -y @modelcontextprotocol/server-filesystem /path"></div>' +
      '<div class="mcp-actions"><button class="btn ghost" id="mcpCancel">取消</button><button class="btn primary" id="mcpSave">保存并连接</button></div></div>' :
      '<button class="mcp-addbtn" id="mcpAdd">＋ 添加 MCP 服务器</button>';
    body.innerHTML = '<h1 class="set-title">MCP 服务器</h1><p class="set-sub">通过 Model Context Protocol 给 Agent 接入外部工具，本地/远程都行。配置存在 <code>~/.agent/mcp.json</code>。</p>' +
      '<div class="rows">' + rows + "</div>" + form +
      '<div class="mcp-foot"><button class="linklike" id="mcpReconnect">重新连接全部</button></div>';
    body.querySelectorAll("[data-delmcp]").forEach((b) => b.addEventListener("click", async () => { await api.deleteMcp(b.dataset.delmcp); renderMcpPage(body); }));
    const rc = el("#mcpReconnect", body); if (rc) rc.addEventListener("click", async () => { await api.reconnectMcp(); setTimeout(() => renderMcpPage(body), 400); });
    if (!mcpAdding) { el("#mcpAdd", body).addEventListener("click", () => { mcpAdding = true; renderMcpPage(body); }); return; }
    let mtype = "stdio";
    body.querySelectorAll("#mcpType button").forEach((b) => b.addEventListener("click", () => {
      mtype = b.dataset.t;
      body.querySelectorAll("#mcpType button").forEach((x) => x.classList.toggle("on", x === b));
      el("#mcpFields", body).innerHTML = mtype === "stdio"
        ? '<input class="mcp-in" id="mcpCmd" placeholder="命令，如 node 或 npx"><input class="mcp-in" id="mcpArgs" placeholder="参数（空格分隔）">'
        : '<input class="mcp-in" id="mcpUrl" placeholder="SSE 地址，如 http://127.0.0.1:8000/sse">';
    }));
    el("#mcpCancel", body).addEventListener("click", () => { mcpAdding = false; renderMcpPage(body); });
    el("#mcpSave", body).addEventListener("click", async () => {
      const name = el("#mcpName", body).value.trim(); if (!name) { el("#mcpName", body).style.borderColor = "var(--red)"; return; }
      const srv = { name };
      if (mtype === "sse") { srv.url = (el("#mcpUrl", body).value || "").trim(); if (!srv.url) return; }
      else { srv.command = (el("#mcpCmd", body).value || "").trim(); srv.args = (el("#mcpArgs", body).value || "").trim(); if (!srv.command) return; }
      await api.saveMcp(srv); mcpAdding = false; setTimeout(() => renderMcpPage(body), 400);
    });
  }
  async function renderSetBody() {
    const body = $("setBody");
    if (setPage === "general") {
      const wm = state.settings.workMode || "coding";
      body.innerHTML =
        '<h1 class="set-title">常规</h1>' +
        '<div class="set-section">工作模式</div><p class="set-sub">选择 Agent 显示多少技术细节</p>' +
        '<div class="cards" id="wmCards">' +
          wmCard("coding", "适用于编程", "更具技术性的回复与控制", wm === "coding") +
          wmCard("daily", "适用于日常", "同样强大，技术细节更少", wm === "daily") + "</div>" +
        '<div class="set-section">权限</div>' +
        '<div class="rows" id="permRows">' +
          permRow("default", "默认权限", "改动前 Agent 会先征求你同意，再读取或编辑工作区文件。") +
          permRow("autoedit", "自动审核", "自动放行对工作区文件的编辑；执行命令、Git 提交等仍会请求确认。") +
          permRow("full", "完全访问权限", "无需批准即可编辑电脑上的任何文件并运行联网命令。这会显著增加风险。") + "</div>" +
        '<div class="set-section">模型</div>' +
        '<div class="rows"><div class="row"><div class="rmain"><div class="rt">当前模型</div><div class="rd">连接到本地推理服务，数据不出机。</div></div><button class="selectbox" id="modelSelect"><span>' + escapeHtml((state.model || "").replace(/^.*\//, "")) + '</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></button></div></div>' +
        '<div class="set-section">编辑器</div>' +
        '<div class="rows"><div class="row"><div class="rmain"><div class="rt">发送快捷键</div><div class="rd">选择 Enter 是发送还是换行（另一个键组合执行相反操作）。</div></div><div class="segset" id="sendKeySeg">' +
          '<button data-v="enter" class="' + ((state.settings.sendKey || "enter") === "enter" ? "on" : "") + '">Enter</button>' +
          '<button data-v="cmdenter" class="' + (state.settings.sendKey === "cmdenter" ? "on" : "") + '">⌘ Enter</button>' + "</div></div>" +
        '<div class="row"><div class="rmain"><div class="rt">自动验证（跑→修→重跑）</div><div class="rd">改完代码自动跑测试/构建，失败就分析根因修到通过——对标 Claude Code 的默认习惯。关掉则只在你要求时验证。</div></div><div class="toggle ' + (state.settings.verifyLoop !== false ? "on" : "") + '" id="verifyTog"></div></div>' +
        '<div class="row"><div class="rmain"><div class="rt">命令沙箱（系统级写保护）</div><div class="rd">Agent 跑的命令只能写项目目录和临时/缓存目录，其他位置由 macOS 内核直接拦——全自动模式的兜底保险。个别工具写不进特殊路径时可临时关闭。</div></div><div class="toggle ' + (state.settings.sandboxCmd !== false ? "on" : "") + '" id="sandboxTog"></div></div>' +
        '<div class="row"><div class="rmain"><div class="rt">单次任务 token 预算</div><div class="rd">防失控烧钱：一次任务用到 80% 提醒、用完自动停（0 = 不限制）。需模型服务返回用量，API 模型基本都支持；全自动开发每个阶段各算一次。</div></div><input class="mcp-in" id="tokBudget" type="number" min="0" step="10000" style="max-width:130px;flex-shrink:0" placeholder="0 = 不限" value="' + (state.settings.tokenBudget || "") + '"></div></div>';
      body.querySelectorAll("#wmCards .card").forEach((c) => c.addEventListener("click", () => { state.settings.workMode = c.dataset.wm; api.setSettings({ workMode: c.dataset.wm }); renderSetBody(); }));
      body.querySelectorAll("#permRows .toggle").forEach((t) => t.addEventListener("click", () => { state.permMode = t.dataset.perm; api.setSettings({ permMode: state.permMode }); paintComposerMeta(); renderSetBody(); }));
      $("modelSelect").addEventListener("click", (e) => openModelMenu(e.currentTarget));
      body.querySelectorAll("#sendKeySeg button").forEach((b) => b.addEventListener("click", () => { state.settings.sendKey = b.dataset.v; api.setSettings({ sendKey: b.dataset.v }); renderSetBody(); }));
      el("#verifyTog", body).addEventListener("click", async () => { const nv = !(state.settings.verifyLoop !== false); state.settings.verifyLoop = nv; await api.setSettings({ verifyLoop: nv }); renderSetBody(); });
      el("#sandboxTog", body).addEventListener("click", async () => { const nv = !(state.settings.sandboxCmd !== false); state.settings.sandboxCmd = nv; await api.setSettings({ sandboxCmd: nv }); renderSetBody(); });
      { const tb = el("#tokBudget", body); if (tb) tb.addEventListener("change", async () => { const n = Math.max(0, parseInt(tb.value, 10) || 0); state.settings.tokenBudget = n; await api.setSettings({ tokenBudget: n }); toast(n ? "单次任务预算：" + (n >= 1000 ? (n / 1000) + "k" : n) + " tokens（用完自动停）" : "已取消 token 预算限制"); }); }
    } else if (setPage === "appearance") {
      const cur = state.settings.theme || "iceblue";
      const opt = (id, label, desc) => '<div class="card theme-card ' + (cur === id ? "sel" : "") + '" data-theme="' + id + '"><div class="ct">' + label + '</div><div class="cd">' + desc + "</div></div>";
      body.innerHTML = '<h1 class="set-title">外观</h1>' +
        '<div class="set-section">主题</div><p class="set-sub">选择界面配色</p>' +
        '<div class="cards" id="themeCards">' + opt("iceblue", "冰蓝白 · 默认", "清爽白底 · 冰蓝主色（配 logo）") + opt("icedark", "冰蓝黑", "冷调深蓝 · 亮冰蓝主色（配 logo）") + opt("system", "跟随系统", "随系统深浅色自动切换") + opt("light", "浅色", "暖纸白 · 珊瑚橙") + opt("dark", "Claude 暖色", "暖纸深色 · 珊瑚橙点缀") + opt("codex", "Codex 深灰", "中性深灰 · 白色主按钮 · 冷调代码") + "</div>" +
        '<div class="set-section">代码高亮</div>' +
        '<div class="rows"><div class="row"><div class="rmain"><div class="rt">语法高亮</div><div class="rd">highlight.js · 代码块保持深色以获得最佳对比</div></div><div class="toggle on locked"></div></div></div>' +
        '<div class="set-section">字号</div>' +
        '<div class="rows">' +
          '<div class="row"><div class="rmain"><div class="rt">UI 字号</div><div class="rd">调整界面基准字号</div></div><div class="segset" id="uiFsSeg">' + [14, 15, 16].map((n) => '<button data-v="' + n + '" class="' + ((state.settings.uiFontSize || 15) === n ? "on" : "") + '">' + n + " px</button>").join("") + "</div></div>" +
          '<div class="row"><div class="rmain"><div class="rt">代码字号</div><div class="rd">调整代码块与终端字号</div></div><div class="segset" id="codeFsSeg">' + [11, 12, 13].map((n) => '<button data-v="' + n + '" class="' + ((state.settings.codeFontSize || 12) === n ? "on" : "") + '">' + n + " px</button>").join("") + "</div></div></div>";
      body.querySelectorAll("#themeCards .theme-card").forEach((c) => c.addEventListener("click", () => {
        state.settings.theme = c.dataset.theme; api.setSettings({ theme: c.dataset.theme }); applyTheme(); renderSetBody();
      }));
      body.querySelectorAll("#uiFsSeg button").forEach((b) => b.addEventListener("click", () => { state.settings.uiFontSize = Number(b.dataset.v); api.setSettings({ uiFontSize: state.settings.uiFontSize }); applyFonts(); renderSetBody(); }));
      body.querySelectorAll("#codeFsSeg button").forEach((b) => b.addEventListener("click", () => { state.settings.codeFontSize = Number(b.dataset.v); api.setSettings({ codeFontSize: state.settings.codeFontSize }); applyFonts(); renderSetBody(); }));
    } else if (setPage === "config") {
      const cur = state.settings.customInstructions || "";
      body.innerHTML = '<h1 class="set-title">配置</h1>' +
        '<div class="set-section">自定义指令</div><p class="set-sub">写下你希望 Agent 在每次对话都遵守的规矩，会注入到系统提示里。例如：优先用 TypeScript；改动前先说计划；提交信息用中文。</p>' +
        '<textarea class="cfg-ta" id="cfgInstr" placeholder="例如：\n- 永远用中文回复\n- 代码加详细注释\n- 不确定就先问我，不要乱猜">' + escapeHtml(cur) + "</textarea>" +
        '<div class="cfg-row"><span class="cfg-saved" id="cfgSaved"></span><button class="btn primary" id="cfgSave">保存</button></div>';
      const ta = el("#cfgInstr", body);
      el("#cfgSave", body).addEventListener("click", async () => {
        state.settings.customInstructions = ta.value;
        await api.setSettings({ customInstructions: ta.value });
        const s = el("#cfgSaved", body); s.textContent = "✓ 已保存，下一条消息即生效"; setTimeout(() => (s.textContent = ""), 2500);
      });
    } else if (setPage === "persona") {
      const p = state.settings.persona || {};
      const seg = (key, opts, val) => '<div class="seg-line"><div class="seg-label">' + opts.label + '</div><div class="sched-seg" data-key="' + key + '">' +
        opts.items.map(([v, t]) => '<button data-v="' + v + '" class="' + ((val || opts.items[0][0]) === v ? "on" : "") + '">' + t + "</button>").join("") + "</div></div>";
      body.innerHTML = '<h1 class="set-title">个性化</h1><p class="set-sub">调 Agent 的回复风格，这些偏好会一直生效。</p>' +
        '<div class="rows" style="padding:8px 4px">' +
        seg("verbosity", { label: "回复详细度", items: [["balanced", "适中"], ["concise", "简洁"], ["detailed", "详细"]] }, p.verbosity) +
        seg("tone", { label: "语气", items: [["default", "默认"], ["friendly", "友好耐心"], ["professional", "专业精炼"]] }, p.tone) +
        seg("language", { label: "回复语言", items: [["auto", "跟随我"], ["zh", "始终中文"]] }, p.language) +
        "</div>";
      body.querySelectorAll("[data-key]").forEach((segEl) => segEl.querySelectorAll("button").forEach((b) => b.addEventListener("click", async () => {
        const key = segEl.dataset.key; const persona = Object.assign({}, state.settings.persona || {}); persona[key] = b.dataset.v;
        state.settings.persona = persona; await api.setSettings({ persona });
        segEl.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      })));
    } else if (setPage === "memory") {
      const perProj = !!state.settings.perProjectMemory;
      const mem = (await api.getMemory()) || "";
      body.innerHTML = '<h1 class="set-title">记忆</h1>' +
        '<p class="set-sub">Agent 记住的长期偏好（用 remember 工具或你手动写），会注入到每次系统提示。可以直接编辑或清空。</p>' +
        '<div class="set-section">记忆范围</div><div class="rows">' +
        '<div class="row"><div class="rmain"><div class="rt">项目独立记忆</div><div class="rd">' +
        (perProj ? '当前：<b>每个项目各自记忆</b>，互不干扰（存在 <code>~/.agent/proj-memory/</code>）。切到某项目就只看到它自己的记忆。' : '当前：<b>全局共享</b>，所有项目共用一份记忆（<code>~/.agent/memory.md</code>）—— 会跨项目串联。') +
        ' 打开此开关 = 每个项目单独记忆；关掉 = 全局共享。</div></div><div class="toggle ' + (perProj ? "on" : "") + '" id="memScopeTog"></div></div></div>' +
        '<div class="set-section">' + (perProj ? "当前项目（" + escapeHtml(state.projectName || "未选择") + "）的记忆" : "全局记忆") + '</div>' +
        '<textarea class="cfg-ta" id="memTa" style="min-height:200px" placeholder="每行一条，例如：\n- 用户偏好 TypeScript\n- 提交信息用中文\n- 不确定先问，不要乱猜">' + escapeHtml(mem) + "</textarea>" +
        '<div class="cfg-row"><span class="cfg-saved" id="memSaved"></span><button class="btn primary" id="memSave">保存</button></div>';
      el("#memScopeTog", body).addEventListener("click", async () => {
        const nv = !state.settings.perProjectMemory;
        state.settings.perProjectMemory = nv; await api.setSettings({ perProjectMemory: nv }); renderSetBody(); // 重渲染：切换后显示对应范围的记忆
      });
      el("#memSave", body).addEventListener("click", async () => {
        await api.setMemory(el("#memTa", body).value);
        const s = el("#memSaved", body); s.textContent = "✓ 已保存并即时生效"; setTimeout(() => (s.textContent = ""), 2500);
      });
    } else if (setPage === "keys") {
      // 发送/换行两行跟随「设置→常规→发送快捷键」动态显示
      const cmdSend = state.settings.sendKey === "cmdenter";
      const keys = [
        ["⌘ N", "新对话"], ["⌘ K", "命令面板（聚焦输入并唤起 /）"], ["⌘ F", "搜索对话"],
        ["⌘ B", "收起 / 展开侧栏"], ["⌘ ,", "打开设置"],
        [cmdSend ? "⌘ Enter" : "Enter", "发送消息"],
        [cmdSend ? "Enter" : "⌘ Enter", "换行"],
        ["Shift Enter", "换行"], ["Esc", "关闭弹层 / 浏览器 / 设置，或中断运行"], ["/", "唤起命令与技能"], ["@", "引用文件 / 文件夹"],
      ];
      body.innerHTML = '<h1 class="set-title">键盘快捷键</h1><p class="set-sub">常用快捷键（Mac 用 ⌘，Windows/Linux 用 Ctrl）。</p>' +
        '<div class="set-section">输入方式</div>' +
        '<div class="rows"><div class="row"><div class="rmain"><div class="rt">Vim 模式</div><div class="rd">输入框支持 vim 键位子集：Esc 进普通模式（h j k l 移动 · i a o 插入 · x dd 删除 · 0 $ w b G 跳转），回车发送。</div></div><label class="sched-tog"><input type="checkbox" id="vimTog"' + (state.settings.vimMode ? " checked" : "") + '></label></div></div>' +
        '<div class="set-section">快捷键</div>' +
        '<div class="rows">' + keys.map(([k, d]) => '<div class="row"><div class="rmain"><div class="rt">' + d + '</div></div>' + k.split(" ").map((x) => '<kbd class="kbd">' + escapeHtml(x) + "</kbd>").join("") + "</div>").join("") + "</div>";
      el("#vimTog", body).addEventListener("change", (ev2) => { state.settings.vimMode = ev2.target.checked; api.setSettings({ vimMode: ev2.target.checked }); });
    } else if (setPage === "usage") {
      // 使用情况：全部为真实数据（模型返回的 usage 字段按日聚合，本地模型不计费只看量）
      const u = (api.getUsageStats ? await api.getUsageStats() : null) || {};
      const st = u.stats || { totalPrompt: 0, totalCompletion: 0, runs: 0, byDay: {} };
      const wan = (n) => n >= 100000000 ? (n / 100000000).toFixed(2) + " 亿" : n >= 10000 ? (n / 10000).toFixed(1) + " 万" : String(n);
      const days = Object.keys(st.byDay || {}).sort().reverse().slice(0, 7);
      const today = new Date().toISOString().slice(0, 10);
      const dayRow = (d) => { const v = st.byDay[d]; return '<div class="row"><div class="rmain"><div class="rt">' + (d === today ? "今天" : d.slice(5).replace("-", "/")) + '</div><div class="rd">' + v.runs + ' 次运行</div></div><span class="rd" style="text-align:right">输入 ' + wan(v.p) + ' · 输出 ' + wan(v.c) + "</span></div>"; };
      body.innerHTML = '<h1 class="set-title">使用情况</h1><p class="set-sub">本地模型不计费，这里只统计真实 token 吞吐（来自推理服务返回的 usage）。</p>' +
        '<div class="set-section">累计</div>' +
        '<div class="cards">' +
          '<div class="card"><div class="ct">' + wan(st.totalPrompt + st.totalCompletion) + '</div><div class="cd">累计 Token</div></div>' +
          '<div class="card"><div class="ct">' + wan(st.totalPrompt) + '</div><div class="cd">输入 Token</div></div>' +
          '<div class="card"><div class="ct">' + wan(st.totalCompletion) + '</div><div class="cd">输出 Token</div></div>' +
          '<div class="card"><div class="ct">' + st.runs + '</div><div class="cd">任务次数</div></div>' + "</div>" +
        '<div class="set-section">最近 7 天</div>' +
        (days.length ? '<div class="rows">' + days.map(dayRow).join("") + "</div>"
                     : '<div class="rows"><div class="row"><div class="rmain"><div class="rd">还没有记录。跑一个任务后这里会出现每天的用量。</div></div></div></div>') +
        '<div class="set-section">当前模型</div>' +
        '<div class="rows"><div class="row"><div class="rmain"><div class="rt">' + escapeHtml((u.model || state.model || "").replace(/^.*\//, "")) + '</div><div class="rd">数据不出机 · 统计从本版本开始累计</div></div></div></div>';
    } else if (setPage === "tools") {
      // 工具中心：实时列出当前会话真实注册的全部工具（内置 + GitHub + 电脑操控 + MCP），配中文讲解。
      const TOOL_DOC = {
        readFile: ["文件与代码", "读文件内容（带行号），改代码前先看现状"],
        writeFile: ["文件与代码", "新建文件或整体重写"],
        editFile: ["文件与代码", "精确替换式编辑（最常用的改代码方式）"],
        multiEdit: ["文件与代码", "同一文件多处一次改完（原子生效）"],
        applyPatch: ["文件与代码", "跨多个文件的成套改动一次提交"],
        listFiles: ["文件与代码", "列目录结构"],
        glob: ["文件与代码", "按名字/通配符找文件"],
        grep: ["文件与代码", "全文搜索代码内容"],
        editNotebook: ["文件与代码", "编辑 Jupyter 笔记本"],
        executeCommand: ["执行与进程", "跑终端命令（受命令沙箱保护，只能写项目内）"],
        bgStart: ["执行与进程", "后台启动长驻进程（如 dev server）"],
        bgOutput: ["执行与进程", "查看后台进程的输出"],
        bgStop: ["执行与进程", "停止后台进程"],
        bgList: ["执行与进程", "列出所有后台进程"],
        webSearch: ["网络与实时信息", "上网搜索最新信息（实时）—— 新闻、文档、报错解法"],
        webFetch: ["网络与实时信息", "抓取指定网页的内容（实时）"],
        githubSearch: ["网络与实时信息", "搜 GitHub 开源仓库（实时）—— 找现成的库和参考实现"],
        githubRepo: ["网络与实时信息", "看 GitHub 仓库详情 + README"],
        githubIssues: ["网络与实时信息", "查仓库 issue —— 找已知 bug 和解决方案"],
        githubCreateRepo: ["GitHub 发布", "在你的账号下新建仓库（需 Token，执行前确认）"],
        githubPushProject: ["GitHub 发布", "把当前项目提交并上传到 GitHub（需 Token，执行前确认）"],
        gitInfo: ["Git 版本管理", "看状态 / 历史 / 改动 diff"],
        gitCommit: ["Git 版本管理", "本地提交（不会推送）"],
        gitBranch: ["Git 版本管理", "新建 / 切换分支"],
        createPR: ["Git 版本管理", "推送并创建 Pull Request"],
        updatePlan: ["规划与协作", "维护任务清单（界面上的待办卡片）"],
        remember: ["规划与协作", "把你的偏好记进长期记忆"],
        delegate: ["规划与协作", "把子任务派给只读子 Agent"],
        delegateMany: ["规划与协作", "并行派发多个子任务"],
        browserNavigate: ["内嵌浏览器", "打开网页（右侧工作面板）"],
        browserReadText: ["内嵌浏览器", "读取页面文字"],
        browserClick: ["内嵌浏览器", "点击页面元素"],
        browserFill: ["内嵌浏览器", "填写输入框"],
        browserScreenshot: ["内嵌浏览器", "给页面截图"],
        desktopScreenshot: ["电脑操控", "给整个屏幕截图（设置→电脑操控 开启）"],
        openApp: ["电脑操控", "打开 macOS 应用"],
        listApps: ["电脑操控", "列出正在运行的应用"],
        computerClick: ["电脑操控", "模拟鼠标点击屏幕（高风险，每次执行前确认）"],
        computerType: ["电脑操控", "模拟键盘输入文字（高风险，每次执行前确认）"],
        computerKey: ["电脑操控", "模拟按键/快捷键（高风险，每次执行前确认）"],
      };
      const ORDER = ["文件与代码", "执行与进程", "网络与实时信息", "GitHub 发布", "Git 版本管理", "规划与协作", "内嵌浏览器", "电脑操控", "MCP 扩展工具"];
      const tools = (await (api.listTools ? api.listTools() : [])) || [];
      const groups = {};
      for (const t of tools) {
        const doc = TOOL_DOC[t.name];
        const grp = doc ? doc[0] : "MCP 扩展工具";
        (groups[grp] = groups[grp] || []).push({ name: t.name, desc: doc ? doc[1] : (t.description || "").slice(0, 80) });
      }
      const gh = (await (api.getGithubStatus ? api.getGithubStatus() : { connected: false })) || { connected: false };
      const ghLine = gh.connected ? '<span style="color:var(--green)">✓ 已连接为 ' + escapeHtml(gh.login || "") + '（API 限额已提升）</span>'
        : gh.saved ? '<span style="color:var(--red)">✕ Token 无法使用：' + escapeHtml(gh.error || "") + "</span>"
        : "未连接 —— 不连也能用 GitHub 工具，但每小时限 60 次请求；连接后大幅提额。";
      body.innerHTML = '<h1 class="set-title">工具</h1><p class="set-sub">Agent 此刻真实拥有的全部能力（实时清单，共 ' + tools.length + ' 个）。接入新的 MCP 服务器或打开电脑操控，这里会自动更新。</p>' +
        '<div class="set-section">连接 GitHub</div>' +
        '<div class="mcp-form"><p class="set-sub" style="margin-top:0">' + ghLine + '</p>' +
        '<label class="conn-lb">Personal Access Token（加密保存本机）— github.com → Settings → Developer settings → Tokens 生成，勾 repo 读权限</label>' +
        '<input class="mcp-in" id="ghTok" type="password" placeholder="' + (gh.saved ? "已保存 · 粘贴新 Token 可替换，留空点保存则清除" : "ghp_ 开头的 Token，可留空") + '">' +
        '<div class="cfg-row"><span class="cfg-saved" id="ghStatus"></span><button class="btn primary" id="ghSave">保存</button></div></div>' +
        ORDER.filter((g) => groups[g] && groups[g].length).map((g) =>
          '<div class="set-section">' + g + "（" + groups[g].length + '）</div><div class="rows">' +
          groups[g].map((t) => '<div class="row"><div class="rmain"><div class="rt" style="font-family:var(--mono,monospace)">' + escapeHtml(t.name) + '</div><div class="rd">' + escapeHtml(t.desc) + "</div></div></div>").join("") +
          "</div>").join("") +
        '<div class="set-section">添加更多工具</div><div class="rows">' +
        '<div class="row"><div class="rmain"><div class="rt">接入 MCP 服务器（推荐）</div><div class="rd">MCP 是给 Agent 加工具的通用接口：数据库、地图、Notion、Playwright 浏览器、各类 API… 添加后工具自动出现在上面的清单里。</div></div><button class="pill-mini" id="goMcp">去添加</button></div>' +
        '<div class="row"><div class="rmain"><div class="rt">电脑操控</div><div class="rd">让 Agent 能截屏、打开应用（macOS）。</div></div><button class="pill-mini" id="goComputer">去开启</button></div>' +
        "</div>";
      el("#ghSave", body).addEventListener("click", async () => {
        const st = $("ghStatus"); st.style.color = "var(--faint)"; st.textContent = "保存并验证中…";
        await api.setGithubToken(el("#ghTok", body).value);
        renderSetBody();
      });
      el("#goMcp", body).addEventListener("click", () => { setPage = "mcp"; renderSetNav(); renderSetBody(); });
      el("#goComputer", body).addEventListener("click", () => { setPage = "computer"; renderSetNav(); renderSetBody(); });
    } else if (setPage === "agentmarket") {
      // 智能体市场：实时从 GitHub 公开仓库 agency-agents 拉取 230+ 专家人格，装成可派活的子 Agent。
      const DIV_LABEL = { engineering: "🛠 工程", design: "🎨 设计", marketing: "📣 营销", sales: "💼 销售", product: "📦 产品", testing: "🧪 测试", security: "🔒 安全", support: "🎧 客服", finance: "💰 财务", academic: "🎓 学术", "game-development": "🎮 游戏", gis: "🗺 GIS", healthcare: "🏥 医疗", "paid-media": "💸 投放", "project-management": "📋 项管", "spatial-computing": "🌐 空间计算", specialized: "⭐ 专项", strategy: "♟ 战略" };
      // 角色名规则字典：把英文标签即时转中文（可靠、零成本；专有名词原样保留）。
      const ROLE_ZH = { developer: "开发工程师", engineer: "工程师", architect: "架构师", reviewer: "评审专家", optimizer: "优化专家", automator: "自动化专家", master: "大师", manager: "经理", designer: "设计师", specialist: "专家", analyst: "分析师", auditor: "审计师", tester: "测试工程师", strategist: "策略师", builder: "构建专家", researcher: "研究员", commander: "指挥官", collector: "收集器", evaluator: "评估师", benchmarker: "基准测试师", checker: "核查员", synthesizer: "综合器", prioritizer: "优先级规划师", creator: "创作者", guardian: "守护者", hacker: "增长专家", injector: "注入器", frontend: "前端", backend: "后端", database: "数据库", devops: "DevOps", data: "数据", code: "代码", git: "Git", workflow: "工作流", security: "安全", incident: "事件", response: "响应", embedded: "嵌入式", firmware: "固件", email: "邮件", intelligence: "智能", minimal: "极简", change: "变更", codebase: "代码库", onboarding: "上手", accessibility: "无障碍", api: "API", performance: "性能", reality: "现实", evidence: "证据", tool: "工具", results: "结果", behavioral: "行为", nudge: "助推", feedback: "反馈", product: "产品", sprint: "冲刺", trend: "趋势", whimsy: "趣味", brand: "品牌", growth: "增长", content: "内容", community: "社区", ai: "AI", it: "IT", service: "服务", cms: "CMS", ux: "UX", ui: "UI", qa: "质量保证", sales: "销售", marketing: "营销", finance: "财务", legal: "法务", healthcare: "医疗", game: "游戏", gis: "GIS", spatial: "空间", computing: "计算" };
      const zhRole = (label) => String(label || "").split(/\s+/).map((w) => ROLE_ZH[w.toLowerCase()] || w).join(" ");
      // 是否在安装时把智能体内容翻译成中文（需已配审查模型如 DeepSeek 效果最好）。
      if (state.amZh == null) state.amZh = !!state.settings.reviewerProfile;
      body.innerHTML = '<h1 class="set-title">智能体市场</h1><p class="set-sub">从开源库 <b>agency-agents</b>（230+ 专家人格，MIT）实时挑选，一键装成你的子 Agent —— 装好后主 Agent 就能把对应领域的子任务派给它。挑几个和你工作相关的即可，别全装。</p>' +
        '<div class="rows"><div class="row"><div class="rmain"><div class="rt">🏆 写代码黄金组合</div><div class="rd">一键装 6 个覆盖写代码全流程的工程专家：后端架构师 · 前端工程师 · 代码评审 · DevOps · Git 工作流 · 数据库优化。</div></div><button class="pill-mini" id="amCombo">一键安装</button></div>' +
        '<div class="row"><div class="rmain"><div class="rt">安装时翻译成中文</div><div class="rd">' + (state.settings.reviewerProfile ? "用你配的审查模型把智能体内容译成中文（质量好）。" : "⚠ 没配审查模型，会用本地模型翻译（慢/质量一般）。也可关掉、装英文原版（照样能用）。") + '</div></div><div class="toggle ' + (state.amZh ? "on" : "") + '" id="amZhTog"></div></div>' +
        '<div class="row"><div class="rmain"><div class="rt">卸载 / 管理已装智能体</div><div class="rd">已安装的智能体在下面列表里点「✓ 已装，点此卸载」即可移除；也可在「子 Agent」页统一查看和删除。</div></div><button class="pill-mini" id="amManage">去子 Agent 页</button></div></div>' +
        '<div id="amDivs" class="am-divs"><div class="set-sub">正在获取部门列表…</div></div>' +
        '<div id="amBody"></div>';
      el("#amManage", body).addEventListener("click", () => { setPage = "subagents"; renderSetNav(); renderSetBody(); });
      el("#amZhTog", body).addEventListener("click", (e) => { state.amZh = !state.amZh; e.currentTarget.classList.toggle("on", state.amZh); });
      el("#amCombo", body).addEventListener("click", async (e) => {
        const b = e.currentTarget; b.textContent = state.amZh ? "安装+翻译中…（约 1 分钟）" : "安装中…"; b.disabled = true;
        const cr = await api.amInstallCombo(state.amZh);
        b.disabled = false; b.textContent = "一键安装";
        if (cr && cr.ok) addNotice("🏆 黄金组合已装好 " + cr.installed.length + " 个专家，去「子 Agent」页可看到，主 Agent 现在能派活给它们了。");
        else addNotice("组合安装失败，请重试", true);
        renderSetBody();
      });
      const divsBox = el("#amDivs", body), amBody = el("#amBody", body);
      const r = await (api.amDivisions ? api.amDivisions() : { ok: false });
      if (!r || !r.ok) { divsBox.innerHTML = '<div class="set-sub" style="color:var(--red)">获取失败：' + escapeHtml((r && r.error) || "此版本不支持") + '</div>'; return; }
      divsBox.innerHTML = r.divisions.map((d) => '<button class="am-div" data-div="' + escapeHtml(d) + '">' + escapeHtml(DIV_LABEL[d] || d) + "</button>").join("");
      async function loadDiv(div, btn) {
        divsBox.querySelectorAll(".am-div").forEach((b) => b.classList.toggle("on", b === btn));
        amBody.innerHTML = '<div class="set-sub">正在加载智能体…</div>';
        const lr = await api.amList(div);
        if (!lr || !lr.ok) { amBody.innerHTML = '<div class="set-sub" style="color:var(--red)">加载失败：' + escapeHtml((lr && lr.error) || "") + "</div>"; return; }
        amBody.innerHTML = '<div class="rows">' + lr.items.map((it) =>
          '<div class="row" data-file="' + escapeHtml(it.file) + '" data-stem="' + escapeHtml(it.stem) + '"><div class="rmain"><div class="rt">' + escapeHtml(zhRole(it.label)) + '</div><div class="rd am-desc" style="opacity:.7">' + escapeHtml(it.label) + ' · 点「预览」看完整人格</div></div>' +
          '<button class="pill-mini am-prev">预览</button>' +
          '<button class="pill-mini am-inst' + (it.installed ? " on" : "") + '">' + (it.installed ? "✓ 已装，点此卸载" : "安装") + "</button></div>").join("") + "</div>";
        amBody.querySelectorAll(".am-prev").forEach((b) => b.addEventListener("click", async () => {
          const row = b.closest(".row"); const title = row.querySelector(".rt").textContent;
          promptModal(title, { desc: "正在加载" + (state.amZh ? "并翻译" : "") + "…", placeholder: "", value: "", ok: "关闭" });
          const pr = state.amZh ? await api.amTranslate(div, row.dataset.file) : await api.amPreview(div, row.dataset.file);
          document.querySelectorAll(".modal-overlay").forEach((o) => o.remove());
          promptModal(title, { desc: (pr && pr.ok ? pr.text.slice(0, 1200) : "预览失败"), placeholder: "", value: "", ok: "关闭" });
        }));
        amBody.querySelectorAll(".am-inst").forEach((b) => b.addEventListener("click", async () => {
          const row = b.closest(".row");
          if (b.classList.contains("on")) { await api.amUninstall(row.dataset.stem); b.classList.remove("on"); b.textContent = "安装"; addNotice("已卸载：" + row.querySelector(".rt").textContent); return; }
          b.textContent = state.amZh ? "翻译安装中…" : "安装中…"; b.disabled = true;
          const ir = await api.amInstall(div, row.dataset.file, state.amZh);
          b.disabled = false;
          if (ir && ir.ok) { b.classList.add("on"); b.textContent = "✓ 已装，点此卸载"; }
          else { b.textContent = "安装"; addNotice("安装失败：" + ((ir && ir.error) || ""), true); }
        }));
      }
      divsBox.querySelectorAll(".am-div").forEach((b) => b.addEventListener("click", () => loadDiv(b.dataset.div, b)));
      const first = divsBox.querySelector(".am-div"); if (first) loadDiv(first.dataset.div, first);
    } else if (setPage === "discover") {
      // 🔥 热门发现：实时搜 GitHub 各社区的热门「技能」和「工具(MCP)」，一键下载安装。
      if (!state.dsKind) state.dsKind = "skill";
      if (!state.dsSort) state.dsSort = "stars";
      if (!state.dsQuery) state.dsQuery = "";
      body.innerHTML = '<h1 class="set-title">🔥 热门发现</h1><p class="set-sub">实时搜索 GitHub 各社区的热门<b>技能</b>与<b>工具(MCP)</b>，直接在线安装。技能装进 <code>~/.agent/skills</code>（对话里 <code>/</code> 就能用）；工具装成 MCP 服务器。限流可到「设置→工具」连 GitHub Token 提额。</p>' +
        '<div class="am-divs">' +
        '<button class="am-div ds-kind ' + (state.dsKind === "skill" ? "on" : "") + '" data-kind="skill">🧩 技能</button>' +
        '<button class="am-div ds-kind ' + (state.dsKind === "tool" ? "on" : "") + '" data-kind="tool">🔧 工具 (MCP)</button>' +
        '<span style="flex:1"></span>' +
        '<button class="am-div ds-sort ' + (state.dsSort === "stars" ? "on" : "") + '" data-sort="stars">⭐ 最热</button>' +
        '<button class="am-div ds-sort ' + (state.dsSort === "updated" ? "on" : "") + '" data-sort="updated">🕒 最近更新</button>' +
        '</div>' +
        '<div class="mcp-form" style="flex-direction:row;gap:8px;margin-top:10px"><input class="mcp-in" id="dsQ" placeholder="可选：搜关键词（如 pdf、数据库、爬虫…）留空看社区热门" value="' + escapeHtml(state.dsQuery) + '"><button class="pill-mini" id="dsGo">搜索</button></div>' +
        '<div id="dsBody" style="margin-top:12px"></div>';
      const dsBody = el("#dsBody", body);
      async function dsLoad() {
        dsBody.innerHTML = '<div class="set-sub">正在从 GitHub 搜索热门' + (state.dsKind === "tool" ? "工具" : "技能") + '…</div>';
        const r = await (api.discoverSearch ? api.discoverSearch({ kind: state.dsKind, sort: state.dsSort, q: state.dsQuery }) : { ok: false });
        if (!r || !r.ok) { dsBody.innerHTML = '<div class="set-sub" style="color:var(--red)">搜索失败：' + escapeHtml((r && r.error) || "此版本不支持") + "</div>"; return; }
        if (!r.items.length) { dsBody.innerHTML = '<div class="set-sub">没搜到，换个关键词试试。</div>'; return; }
        dsBody.innerHTML = '<div class="rows">' + r.items.map((it, i) =>
          '<div class="row" data-i="' + i + '"><div class="rmain"><div class="rt">' + escapeHtml(it.name) + ' <span class="mtype">⭐ ' + (it.stars >= 1000 ? (it.stars / 1000).toFixed(1) + "k" : it.stars) + '</span>' + (it.language ? '<span class="mtype">' + escapeHtml(it.language) + '</span>' : "") + '</div><div class="rd">' + escapeHtml((it.desc || "（无描述）").slice(0, 120)) + '</div><div class="rd" style="opacity:.6;font-size:11.5px">' + escapeHtml(it.full_name) + '</div></div>' +
          '<button class="pill-mini ds-open">GitHub</button>' +
          '<button class="pill-mini ds-inst">' + (state.dsKind === "tool" ? "添加为工具" : "查看并装") + '</button></div>').join("") + "</div>";
        dsBody.querySelectorAll(".row").forEach((row) => {
          const it = r.items[+row.dataset.i];
          el(".ds-open", row).addEventListener("click", () => window.open(it.url, "_blank")); // window.open 被主进程 setWindowOpenHandler 捕获 → 外部浏览器打开
          el(".ds-inst", row).addEventListener("click", async (e) => {
            const b = e.currentTarget;
            if (state.dsKind === "tool") {
              b.disabled = true; b.textContent = "添加中…";
              const ir = await api.discoverInstallTool({ fullName: it.full_name });
              b.disabled = false;
              if (ir && ir.ok) { b.textContent = "✓ 已加"; b.classList.add("on"); toast("🔧 已添加 MCP 工具「" + ir.name + "」（npx " + ir.pkg + "）"); }
              else { b.textContent = "添加为工具"; addNotice("装不了：" + ((ir && ir.error) || "未知"), true); if (ir && ir.needsManual) window.open(it.url, "_blank"); }
            } else {
              dsPickSkill(it);
            }
          });
        });
      }
      // 技能仓库常含多个 .md，先列出让用户挑装。
      async function dsPickSkill(it) {
        const fr = await api.discoverSkillFiles(it.full_name);
        if (!fr || !fr.ok || !fr.files.length) { addNotice("这个仓库没找到可直接装的技能 .md，点「GitHub」去看看结构。", true); window.open(it.url, "_blank"); return; }
        const ov = document.createElement("div"); ov.className = "modal-overlay";
        ov.innerHTML = '<div class="modal"><div class="modal-h">从「' + escapeHtml(it.name) + '」安装技能</div><div class="modal-b"><p class="modal-desc">挑要装的技能（每个是一条 <code>/</code> 指令）。</p><div class="rows" id="dsFiles">' +
          fr.files.map((f, i) => '<div class="row" data-i="' + i + '"><div class="rmain"><div class="rt">' + escapeHtml(f.name.replace(/\.md$/i, "")) + '</div><div class="rd" style="opacity:.6">' + escapeHtml(f.path) + '</div></div><button class="pill-mini ds-fi">安装</button></div>').join("") +
          '</div></div><div class="modal-f"><button class="btn ghost" data-x>关闭</button></div></div>';
        document.body.appendChild(ov);
        const close = () => ov.remove();
        ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
        document.addEventListener("keydown", function esc(e) { if (!document.body.contains(ov)) { document.removeEventListener("keydown", esc); return; } if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
        el("[data-x]", ov).addEventListener("click", close);
        ov.querySelectorAll(".row").forEach((row) => el(".ds-fi", row).addEventListener("click", async (e) => {
          const f = fr.files[+row.dataset.i]; const b = e.currentTarget; b.disabled = true; b.textContent = "安装中…";
          const ir = await api.discoverInstallSkill({ fullName: it.full_name, path: f.path });
          b.disabled = false;
          if (ir && ir.ok) { b.textContent = "✓ 已装"; b.classList.add("on"); state.skills = (await api.listSkills()) || state.skills; toast("🧩 已安装技能「" + ir.name + "」，对话里 / 就能调用"); }
          else { b.textContent = "安装"; addNotice("安装失败：" + ((ir && ir.error) || ""), true); }
        }));
      }
      body.querySelectorAll(".ds-kind").forEach((b) => b.addEventListener("click", () => { state.dsKind = b.dataset.kind; renderSetBody(); }));
      body.querySelectorAll(".ds-sort").forEach((b) => b.addEventListener("click", () => { state.dsSort = b.dataset.sort; renderSetBody(); }));
      el("#dsGo", body).addEventListener("click", () => { state.dsQuery = el("#dsQ", body).value.trim(); dsLoad(); });
      el("#dsQ", body).addEventListener("keydown", (e) => { if (e.key === "Enter") { state.dsQuery = e.currentTarget.value.trim(); dsLoad(); } });
      dsLoad();
    } else if (setPage === "github") {
      // GitHub 面板：连接状态 + 新建仓库 + 我的仓库（改公开私有 / 上传当前项目）+ 一键上传当前项目。
      const gh = (await (api.getGithubStatus ? api.getGithubStatus() : { connected: false })) || { connected: false };
      if (!gh.connected) {
        body.innerHTML = '<h1 class="set-title">GitHub</h1><p class="set-sub">连接后可直接在这里新建仓库、切换公开/私有、把项目上传到 GitHub。</p>' +
          '<div class="mcp-form"><p class="set-sub" style="margin-top:0">' + (gh.saved ? '<span style="color:var(--red)">✕ 当前 Token 无法使用：' + escapeHtml(gh.error || "") + "</span>" : "未连接。需要一个带 <b>repo</b> 权限的 Personal Access Token。") + '</p>' +
          '<label class="conn-lb">Personal Access Token — github.com → Settings → Developer settings → Personal access tokens →（勾选 repo）</label>' +
          '<input class="mcp-in" id="ghTok2" type="password" placeholder="ghp_ 开头">' +
          '<div class="cfg-row"><span class="cfg-saved" id="ghStat2"></span><button class="btn primary" id="ghSave2">连接</button></div></div>';
        el("#ghSave2", body).addEventListener("click", async () => { const s = $("ghStat2"); s.textContent = "验证中…"; await api.setGithubToken(el("#ghTok2", body).value); renderSetBody(); });
        return;
      }
      const rr = await (api.ghListRepos ? api.ghListRepos() : { ok: false });
      const repos = (rr && rr.ok && rr.repos) || [];
      const proj = state.projectName || (state.cwd || "").split("/").pop() || "当前项目";
      body.innerHTML = '<h1 class="set-title">GitHub</h1><p class="set-sub">已连接为 <b>' + escapeHtml(gh.login) + '</b>。可直接新建仓库、切公开/私有、把项目上传上去。</p>' +
        '<div class="set-section">账号 / 令牌</div><div class="rows"><div class="row"><div class="rmain"><div class="rt">已连接：' + escapeHtml(gh.login) + '</div><div class="rd">要换个账号或令牌过期了，粘贴新的 Token 点更换；或断开连接。</div></div>' +
        '<button class="pill-mini" id="ghChangeTok">更换令牌</button><button class="pill-mini del" id="ghDisconnect">断开</button></div>' +
        '<div class="row" id="ghTokRow" style="display:none"><div class="rmain"><input class="mcp-in" id="ghTok3" type="password" placeholder="粘贴新的 ghp_ 令牌"></div><button class="pill-mini" id="ghTok3Save">保存</button></div></div>' +
        '<div class="set-section">上传当前项目</div><div class="rows"><div class="row"><div class="rmain"><div class="rt">' + escapeHtml(proj) + '</div><div class="rd">把当前项目提交并推送到 GitHub（同名仓库不存在会自动创建）。</div></div>' +
        '<div class="toggle ' + (state.ghPushPriv !== false ? "on" : "") + '" id="ghPushPriv" title="私有"></div><button class="pill-mini" id="ghPushBtn">上传</button></div>' +
        '<div class="set-sub" style="padding:2px 4px">开关 = 新建时设为私有（默认私有）。</div></div>' +
        '<div class="set-section">新建空仓库</div><div class="mcp-form"><div class="ad-row"><label>仓库名</label><input class="mcp-in" id="ghNewName" placeholder="my-repo"></div>' +
        '<div class="ad-row"><label>私有</label><div class="toggle on" id="ghNewPriv"></div><span class="set-sub" style="margin:0 0 0 8px">关掉 = 公开</span></div>' +
        '<div class="cfg-row"><span class="cfg-saved" id="ghNewStat"></span><button class="btn primary" id="ghNewBtn">创建</button></div></div>' +
        '<div class="set-section">我的仓库（' + repos.length + '）</div>' +
        (repos.length ? '<div class="rows">' + repos.map((r) =>
          '<div class="row" data-full="' + escapeHtml(r.full) + '"><div class="rmain"><div class="rt">' + escapeHtml(r.name) + ' <span class="pill-mini" style="pointer-events:none;color:' + (r.private ? "var(--amber)" : "var(--green)") + '">' + (r.private ? "私有" : "公开") + '</span></div><div class="rd">更新 ' + escapeHtml(r.pushedAt) + ' · ' + escapeHtml(r.full) + '</div></div>' +
          '<button class="pill-mini gh-vis" data-priv="' + (r.private ? "0" : "1") + '">改为' + (r.private ? "公开" : "私有") + '</button>' +
          '<button class="pill-mini gh-pushto">上传当前项目到此</button></div>').join("") + "</div>"
          : '<div class="rows"><div class="row"><div class="rmain"><div class="rd">还没有仓库。用上面「新建空仓库」或「上传当前项目」创建第一个。</div></div></div></div>');
      const pv = el("#ghPushPriv", body); if (pv) pv.addEventListener("click", () => { state.ghPushPriv = !(state.ghPushPriv !== false); pv.classList.toggle("on", state.ghPushPriv !== false); });
      const npv = el("#ghNewPriv", body); let newPriv = true; if (npv) npv.addEventListener("click", () => { newPriv = !newPriv; npv.classList.toggle("on", newPriv); });
      el("#ghChangeTok", body).addEventListener("click", () => { const r = el("#ghTokRow", body); r.style.display = r.style.display === "none" ? "flex" : "none"; if (r.style.display !== "none") el("#ghTok3", body).focus(); });
      el("#ghTok3Save", body).addEventListener("click", async () => { const v = el("#ghTok3", body).value.trim(); if (!v) return; await api.setGithubToken(v); addNotice("已更换 GitHub 令牌"); renderSetBody(); });
      el("#ghDisconnect", body).addEventListener("click", async () => { await api.setGithubToken(""); addNotice("已断开 GitHub 连接"); renderSetBody(); });
      el("#ghPushBtn", body).addEventListener("click", async () => {
        const s = $("ghStat2") || el("#ghNewStat", body); const b = el("#ghPushBtn", body); b.textContent = "上传中…"; b.disabled = true;
        const r = await api.ghPushCurrent(proj, state.ghPushPriv !== false, "");
        b.disabled = false; b.textContent = "上传";
        if (r && r.ok) { addNotice("✅ 已上传到 GitHub：" + r.url); renderSetBody(); } else addNotice("上传失败：" + ((r && r.error) || ""), true);
      });
      el("#ghNewBtn", body).addEventListener("click", async () => {
        const name = el("#ghNewName", body).value.trim(); const st = el("#ghNewStat", body);
        if (!name) { el("#ghNewName", body).focus(); return; }
        st.textContent = "创建中…"; const r = await api.ghCreateRepo({ name, private: newPriv });
        if (r && r.ok) { addNotice("✅ 已创建仓库：" + r.url); renderSetBody(); } else { st.style.color = "var(--red)"; st.textContent = "失败：" + ((r && r.error) || ""); }
      });
      body.querySelectorAll(".gh-vis").forEach((b) => b.addEventListener("click", async () => {
        const full = b.closest(".row").dataset.full; const toPriv = b.dataset.priv === "1";
        b.textContent = "切换中…"; const r = await api.ghSetVisibility(full, toPriv);
        if (r && r.ok) { addNotice("已把 " + full + " 改为" + (toPriv ? "私有" : "公开")); renderSetBody(); } else { b.textContent = "失败"; addNotice("切换失败：" + ((r && r.error) || ""), true); }
      }));
      body.querySelectorAll(".gh-pushto").forEach((b) => b.addEventListener("click", async () => {
        const full = b.closest(".row").dataset.full; const name = full.split("/").pop();
        b.textContent = "上传中…"; b.disabled = true;
        const r = await api.ghPushCurrent(name, undefined, "");
        b.disabled = false; b.textContent = "上传当前项目到此";
        if (r && r.ok) addNotice("✅ 当前项目已上传到 " + full + "：" + r.url); else addNotice("上传失败：" + ((r && r.error) || ""), true);
      }));
    } else if (setPage === "skills") {
      const skills = await api.listSkills();
      // 市场化排版：搜索框 + 双列卡片 + 「试一试」（对标 Codex 插件页结构，视觉保持本应用风格）
      const card = (s) => '<div class="skill-card" data-skname="' + escapeHtml(s.name.toLowerCase()) + '">' +
        '<svg class="sk-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 2l2.4 7.4H22l-6 4.5 2.3 7.1L12 16.7 5.7 21l2.3-7.1-6-4.5h7.6z"/></svg>' +
        '<div class="sk-m"><div class="sk-t">/' + escapeHtml(s.name) + '</div><div class="sk-d">' + escapeHtml(s.description || "") + '</div></div>' +
        '<button class="btn ghost sk-try" data-skill="' + escapeHtml(s.name) + '">试一试</button></div>';
      body.innerHTML = '<h1 class="set-title">技能（插件）</h1><p class="set-sub">内置技能会把一套专家指令注入到当前任务。在对话里输入 / 也能唤起。</p>' +
        '<div class="set-search" style="margin:0 0 14px"><input id="skSearch" placeholder="搜索技能…" /></div>' +
        (skills.length ? '<div class="skill-grid">' + skills.map(card).join("") + "</div>"
                       : '<div class="rows"><div class="row"><div class="rmain"><div class="rd">未找到技能。把技能文件放进 ~/.agent/skills/ 或项目 skills/ 目录。</div></div></div></div>');
      body.querySelectorAll(".sk-try").forEach((b) => b.addEventListener("click", () => {
        $("settings").classList.remove("show");
        const t = composers[composers.length - 1];
        if (t) { t.ta.value = "/" + b.dataset.skill + " "; t.ta.focus(); t.ta.dispatchEvent(new Event("input")); }
      }));
      const sk = el("#skSearch", body);
      if (sk) sk.addEventListener("input", () => {
        const q = sk.value.trim().toLowerCase();
        body.querySelectorAll(".skill-card").forEach((c2) => { c2.style.display = !q || c2.dataset.skname.includes(q) || c2.textContent.toLowerCase().includes(q) ? "" : "none"; });
      });
    } else if (setPage === "mcp") {
      await renderMcpPage(body);
    } else if (setPage === "subagents") {
      await renderAgentsPage(body);
    } else if (setPage === "computer") {
      const confine = state.settings.confineWrites !== false;
      body.innerHTML = '<h1 class="set-title">电脑操控</h1><p class="set-sub">控制 Agent 能对你电脑做什么。命令与文件操作都在你选的项目目录里进行。</p>' +
        '<div class="set-section">工作目录</div><div class="rows"><div class="row"><div class="rmain"><div class="rt" style="font-family:var(--mono);font-size:12.5px">' + escapeHtml(state.cwd || "未选择") + '</div><div class="rd">Agent 的所有读写、命令都以此为根目录。</div></div><button class="selectbox" id="cuPick">切换</button></div></div>' +
        '<div class="set-section">安全</div><div class="rows">' +
        '<div class="row"><div class="rmain"><div class="rt">写入保护</div><div class="rd">开启后，文件写入/编辑被限制在当前项目目录内，防止误改项目外的文件。</div></div><div class="toggle ' + (confine ? "on" : "") + '" id="cuConfine"></div></div>' +
        '<div class="row"><div class="rmain"><div class="rt">危险命令拦截</div><div class="rd">内置黑名单（rm -rf /、磁盘擦除、fork 炸弹等）始终拦截，无法关闭。</div></div><div class="toggle on locked"></div></div>' +
        '</div>' +
        '<div class="set-section">桌面操控（实验性）</div><p class="set-sub" style="margin-top:-2px">开启后给 Agent 三个 macOS 桌面工具：截屏、打开应用、列出运行中的应用。截屏需系统「屏幕录制」权限；配合带视觉的模型效果最好。</p>' +
        '<div class="rows"><div class="row"><div class="rmain"><div class="rt">启用桌面操控工具</div><div class="rd">desktopScreenshot · openApp · listApps。仅限只读/低风险动作，不含模拟点击键入。</div></div><div class="toggle ' + (state.settings.computerUse ? "on" : "") + '" id="cuComputer"></div></div>' +
        '<div class="row"><div class="rmain"><div class="rt" style="color:var(--amber)">⚠ 模拟点击 / 键入（高风险）</div><div class="rd">computerClick · computerType · computerKey：真实控制你的鼠标键盘操作任意应用。<b>每一次动作执行前都会弹窗让你确认</b>，绝不会背着你点。需系统「辅助功能」权限；配合视觉模型看截图定位。首次点击会自动编译一个鼠标助手（需 Xcode 命令行工具）。</div></div><div class="toggle ' + (state.settings.computerControl ? "on" : "") + '" id="cuControl"></div></div></div>' +
        '<div class="set-section">权限规则（白/黑名单）</div><p class="set-sub">给某类工具/命令定死「永远允许」或「永远禁止」，优先级高于上面的模式。规则写法：<code>工具名</code> 或 <code>工具名:匹配</code>，如 <code>executeCommand:git *</code>（放行 git）、<code>writeFile:*.env</code>（禁改 .env）。</p>' +
        '<div id="permsBox"><div class="set-sub">读取中…</div></div>';
      el("#cuPick", body).addEventListener("click", async () => { const r = await api.selectFolder(); if (r) { onProjectSwitched(r); renderSetBody(); } });
      el("#cuConfine", body).addEventListener("click", async () => {
        const nv = !(state.settings.confineWrites !== false);
        state.settings.confineWrites = nv; await api.setSettings({ confineWrites: nv }); renderSetBody();
      });
      el("#cuComputer", body).addEventListener("click", async () => {
        const nv = !state.settings.computerUse;
        state.settings.computerUse = nv; await api.setSettings({ computerUse: nv }); renderSetBody(); // 重建会话装/卸工具
      });
      el("#cuControl", body).addEventListener("click", async () => {
        const nv = !state.settings.computerControl;
        state.settings.computerControl = nv; await api.setSettings({ computerControl: nv }); renderSetBody(); // 重建会话装/卸模拟点击工具
      });
      renderPerms(el("#permsBox", body));
    } else if (setPage === "connection") {
      // 供应商预设：点一下把服务地址填进去（都是 OpenAI 兼容端点）。密钥各家自行申请。
      const PRESETS = [
        ["本地 oMLX", "http://127.0.0.1:8888/v1", "本机推理，无需密钥"],
        ["OpenAI", "https://api.openai.com/v1", "gpt-4o / gpt-4.1 等，需 API Key"],
        ["DeepSeek", "https://api.deepseek.com/v1", "deepseek-chat / reasoner"],
        ["硅基流动", "https://api.siliconflow.cn/v1", "国内聚合，多款开源模型"],
        ["OpenRouter", "https://openrouter.ai/api/v1", "一个 Key 通多家（含 Claude/GPT）"],
        ["月之暗面 Kimi", "https://api.moonshot.cn/v1", "moonshot-v1 系列"],
      ];
      const cp = (await (api.listConnProfiles ? api.listConnProfiles() : Promise.resolve({ profiles: [] }))) || { profiles: [] };
      const profRows = (cp.profiles || []).map((p) =>
        '<div class="conn-prof' + (p.baseUrl === (state.baseUrl || "") ? " on" : "") + '">' +
        '<div class="cp-main"><div class="cp-name">' + escapeHtml(p.name) + (p.hasKey ? ' 🔑' : "") + '</div>' +
        '<div class="cp-url">' + escapeHtml(p.baseUrl || "") + " · " + (p.model ? escapeHtml(p.model.replace(/^.*\//, "")) : '<span style="color:var(--amber)">未指定模型</span>') + '</div></div>' +
        '<button class="pill-mini" data-mdl="' + p.id + '">改模型</button><button class="pill-mini" data-use="' + p.id + '">切换</button><button class="pill-mini del" data-del="' + p.id + '" title="删除">✕</button></div>').join("");
      const customPresets = (await (api.listProviderPresets ? api.listProviderPresets() : [])) || [];
      const allPresets = PRESETS.concat(customPresets.map((c) => [c.name, c.baseUrl, c.note || "自定义", true]));
      body.innerHTML = '<h1 class="set-title">连接</h1><p class="set-sub">Agent 用 OpenAI 兼容接口连接推理服务。可保存多个连接（本地模型 / API 大模型），一键切换。任何 OpenAI 兼容的服务都能接。</p>' +
        (profRows ? '<div class="set-section">已保存的连接</div><div class="conn-profs">' + profRows + "</div>" : "") +
        '<div class="set-section">供应商预设</div><p class="set-sub" style="margin-top:-2px">点一下填入服务地址，再填对应的 API Key。找不到你的供应商？点「+ 添加供应商」自己加一个。</p>' +
        '<div class="preset-grid">' + allPresets.map((p, i) =>
          '<button class="preset-card" data-preset="' + i + '"><div class="pc-n">' + escapeHtml(p[0]) + (p[3] ? ' <span class="del" data-delpreset="' + escapeHtml(p[0]) + '" title="删除此预设">✕</span>' : "") + '</div><div class="pc-d">' + escapeHtml(p[2]) + '</div></button>').join("") +
          '<button class="preset-card" id="addPreset" style="border-style:dashed"><div class="pc-n">＋ 添加供应商</div><div class="pc-d">加入你自己的 OpenAI 兼容服务地址</div></button></div>' +
        '<div class="set-section">推理服务</div>' +
        '<div class="mcp-form">' +
        '<label class="conn-lb">服务地址</label><input class="mcp-in" id="connUrl" placeholder="http://127.0.0.1:8888/v1" value="' + escapeHtml(state.baseUrl || "") + '">' +
        '<label class="conn-lb">API Key（加密保存在系统钥匙串）' + (state.apiKeySet ? ' — <a href="#" id="connKeyClear" style="color:var(--red)">清除已保存的密钥</a>' : "") + '</label><input class="mcp-in" id="connKey" type="password" placeholder="' + (state.apiKeySet ? "已保存 · 留空保持不变" : "留空 = 不需要密钥") + '">' +
        '<label class="conn-lb">模型上下文窗口（tokens）— 留空 = 自动从服务检测；用量到 90% 时自动整理记忆、无缝续聊</label><input class="mcp-in" id="connCtx" type="number" min="0" placeholder="留空 = 自动检测" value="' + (state.settings.contextWindow || "") + '">' +
        '<div class="cfg-row"><span class="cfg-saved" id="connStatus"></span><button class="btn ghost" id="connSaveProf">保存为连接</button><button class="btn primary" id="connSave">保存并测试</button></div></div>' +
        '<div class="set-section">模型</div>' +
        '<div class="rows"><div class="row"><div class="rmain"><div class="rt">当前模型</div><div class="rd">从服务上可用的模型里选一个。</div></div><button class="selectbox" id="modelSelect2"><span>' + escapeHtml((state.model || "").replace(/^.*\//, "")) + '</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></button></div></div>' +
        '<div class="set-section">模型模式</div><div id="modelModeBox"><div class="set-sub">读取中…</div></div>';
      $("modelSelect2").addEventListener("click", (e) => openModelMenu(e.currentTarget));
      renderModelMode(el("#modelModeBox", body), cp.profiles || []);
      body.querySelectorAll("[data-preset]").forEach((b) => b.addEventListener("click", (e) => {
        if (e.target.closest("[data-delpreset]")) return; // 点的是删除角标
        el("#connUrl", body).value = allPresets[+b.dataset.preset][1]; el("#connKey", body).focus();
      }));
      body.querySelectorAll("[data-delpreset]").forEach((x) => x.addEventListener("click", async (e) => {
        e.stopPropagation(); await api.deleteProviderPreset(x.dataset.delpreset); renderSetBody();
      }));
      const addP = el("#addPreset", body);
      if (addP) addP.addEventListener("click", async () => {
        const name = await promptModal("添加供应商", { desc: "第 1 步 / 共 2 步：给这个供应商起个名字（如：通义千问、本地 vLLM、公司内网）。", placeholder: "供应商名称", ok: "下一步" });
        if (name == null) return;
        const url = await promptModal("添加供应商", { desc: "第 2 步：填服务地址（OpenAI 兼容的 /v1 端点）。密钥稍后在下方「API Key」里填。", placeholder: "https://xxx/v1", ok: "保存" });
        if (url == null) return;
        const r = await api.addProviderPreset({ name, baseUrl: url });
        if (r && r.ok) { addNotice("已添加供应商预设：" + name + "，点它即可填入地址"); renderSetBody(); }
        else addNotice("添加失败：" + ((r && r.error) || ""), true);
      });
      // 切换已保存连接：一键换服务+模型+密钥
      body.querySelectorAll("[data-use]").forEach((b) => b.addEventListener("click", async () => {
        const st = $("connStatus"); st.textContent = "切换中…"; st.style.color = "var(--faint)";
        const r = await api.switchConnProfile(b.dataset.use);
        if (r && r.connected) { state.baseUrl = r.baseUrl || state.baseUrl; state.model = r.model || state.model; state.apiKeySet = true; state.settings.contextWindow = 0; const mm = await api.listModels(); state.models = mm.models || []; paintComposerMeta(); renderSetBody(); }
        else { st.style.color = "var(--red)"; st.textContent = "✕ 切过去了但连不上，检查该服务是否在线"; if (r) { state.baseUrl = r.baseUrl || state.baseUrl; } }
      }));
      body.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => { await api.deleteConnProfile(b.dataset.del); renderSetBody(); }));
      // 改模型：用该档案自己的密钥拉取其服务的 /models，弹选择器（解决「DeepSeek 有多个模型没法选」）。
      body.querySelectorAll("[data-mdl]").forEach((b) => b.addEventListener("click", () => openProfileModelPicker(b.dataset.mdl)));
      el("#connSaveProf", body).addEventListener("click", async () => {
        const dft = isLocalUrl(el("#connUrl", body).value) ? "本地模型" : ((state.model || "").replace(/^.*\//, "") || "API 模型");
        const nm = await promptModal("保存为连接", { desc: "给这个连接起个名字，方便以后一键切换或选作审查模型。", placeholder: "如：本地 Qwen / DeepSeek 审查", value: dft, ok: "保存" });
        if (nm == null) return;
        const r = await api.saveConnProfile({ name: nm, baseUrl: el("#connUrl", body).value, model: state.model, apiKey: el("#connKey", body).value });
        const st = $("connStatus"); if (st) { st.style.color = "var(--green)"; st.textContent = "✓ 已保存连接：" + nm + "（共 " + ((r && r.profiles || []).length) + " 个）"; }
        renderSetBody();
      });
      const ck = el("#connKeyClear", body);
      if (ck) ck.addEventListener("click", async (e) => { e.preventDefault(); await api.setConnection({ clearApiKey: true }); state.apiKeySet = false; renderSetBody(); });
      el("#connSave", body).addEventListener("click", async () => {
        const st = $("connStatus"); st.textContent = "连接中…"; st.style.color = "var(--faint)";
        const r = await api.setConnection({ baseUrl: el("#connUrl", body).value, apiKey: el("#connKey", body).value, contextWindow: el("#connCtx", body).value });
        if (el("#connKey", body).value.trim()) state.apiKeySet = true;
        state.settings.contextWindow = parseInt(el("#connCtx", body).value, 10) || 0;
        if (r && r.connected) { st.style.color = "var(--green)"; st.textContent = "✓ 已连接 · " + (r.modelCount || 0) + " 个模型"; state.baseUrl = r.baseUrl || state.baseUrl; state.model = r.model || state.model; const mm = await api.listModels(); state.models = mm.models || []; paintComposerMeta(); }
        else { st.style.color = "var(--red)"; st.textContent = "✕ 连不上，检查地址/服务是否开着"; }
      });
    } else if (setPage === "git") {
      body.innerHTML = '<h1 class="set-title">Git</h1><p class="set-sub">当前项目：' + escapeHtml(state.cwd || "未选择") + '</p><div class="rows"><div class="row"><div class="rd">读取中…</div></div></div>';
      const g = await api.gitStatus();
      if (!g || !g.ok) {
        body.innerHTML = '<h1 class="set-title">Git</h1><p class="set-sub">当前项目：' + escapeHtml(state.cwd || "未选择") + '</p>' +
          '<div class="rows"><div class="row"><div class="rmain"><div class="rt">状态</div><div class="rd">' + escapeHtml((g && g.reason) || "无法读取") + '</div></div></div></div>';
      } else {
        const gmap = { "M": "改动", "A": "新增", "D": "删除", "R": "重命名", "??": "未跟踪", "?": "未跟踪" };
        const rows = g.files.length
          ? g.files.slice(0, 60).map((f) => '<div class="row"><div class="rmain"><div class="rt" style="font-family:var(--mono);font-size:12.5px">' + escapeHtml(f.path) + '</div></div><span class="gtag">' + escapeHtml(gmap[f.status] || f.status) + '</span></div>').join("")
          : '<div class="row"><div class="rmain"><div class="rd">工作区干净，没有未提交的改动。</div></div></div>';
        body.innerHTML = '<h1 class="set-title">Git</h1><p class="set-sub">当前项目：' + escapeHtml(state.cwd || "") + '</p>' +
          '<div class="set-section">分支</div><div class="rows"><div class="row"><div class="rmain"><div class="rt">' + escapeHtml(g.branch || "—") + '</div><div class="rd">' + g.files.length + ' 处改动</div></div></div></div>' +
          '<div class="set-section">改动文件</div><div class="rows">' + rows + '</div>' +
          '<p class="set-sub" style="margin-top:12px">在对话里说“提交当前改动”，Agent 会用 gitInfo / gitCommit 自动帮你查看并提交。</p>';
      }
    } else if (setPage === "hooks") {
      await renderHooksPage(body);
    } else if (setPage === "env") {
      const info = await api.envInfo();
      const e = (info && info.env) || {};
      body.innerHTML = '<h1 class="set-title">环境变量</h1><p class="set-sub">Agent 启动时从环境读取这些变量；数据全部留在本机。</p>' +
        '<div class="rows">' +
        ['LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY'].map((k) => '<div class="row"><div class="rmain"><div class="rt" style="font-family:var(--mono);font-size:13px">' + k + '</div><div class="rd" style="font-family:var(--mono);font-size:12px">' + escapeHtml(e[k] || "(未设置)") + '</div></div></div>').join("") +
        '</div><p class="set-sub" style="margin-top:12px">改这些值：在启动 Agent 的环境里设置环境变量，或在项目根目录放一个 <code>.env</code> 文件。</p>';
    } else if (setPage === "about") {
      body.innerHTML = '<h1 class="set-title">关于 Mofan</h1><p class="set-sub"><b>Mofan</b> · 本地 + API 双模型 AI 编程助手。连接状态、上下文用量、版本一览。</p><div id="dashWrap"><div class="set-sub">读取中…</div></div>';
      const st = await api.getStatus();
      const used = st.contextChars || 0, budget = st.contextBudget || 1, pct = Math.min(100, Math.round(used / budget * 100));
      const ktoken = Math.round(used / 1000 * 10) / 10; // 粗略：字符 ≈ token 量级
      const barColor = pct > 85 ? "var(--red)" : pct > 60 ? "var(--amber)" : "var(--green)";
      $("dashWrap").innerHTML =
        '<div class="dash-grid">' +
          '<div class="dash-card"><div class="dash-k">连接状态</div><div class="dash-v">' + (st.connected ? '<span class="mdot ok"></span>在线' : '<span class="mdot err"></span>离线') + '</div><div class="dash-sub">' + escapeHtml(st.baseUrl || "") + (st.connected ? " · " + st.modelCount + " 个模型" : "") + '</div></div>' +
          '<div class="dash-card"><div class="dash-k">当前模型</div><div class="dash-v" style="font-size:15px">' + escapeHtml((st.model || "").replace(/^.*\//, "")) + '</div><div class="dash-sub">本地推理 · 数据不出机</div></div>' +
        '</div>' +
        '<div class="set-section">上下文用量</div>' +
        '<div class="ctx-bar"><div class="ctx-fill" style="width:' + pct + '%;background:' + barColor + '"></div></div>' +
        '<div class="ctx-info"><span>' + used.toLocaleString() + ' / ' + budget.toLocaleString() + ' 字符（约 ' + ktoken + 'K）</span><button class="linklike" id="dashCompact">压缩当前对话</button></div>' +
        '<div class="set-section">信息</div>' +
        '<div class="rows"><div class="row" style="display:block"><div class="about-row"><span class="k">当前项目</span><span class="v">' + escapeHtml(st.cwd || "—") + '</span></div>' +
        '<div class="about-row"><span class="k">版本</span><span class="v">Agent 桌面版 v' + escapeHtml(st.version || "0.1.0") + '</span></div>' +
        '<div class="about-row"><span class="k">排障</span><span class="v"><a href="#" id="openLogs" style="color:var(--link)">打开日志文件夹</a></span></div></div></div>';
      el("#dashCompact", $("dashWrap")).addEventListener("click", () => { $("settings").classList.remove("show"); openCompactModal(); });
      const ol = el("#openLogs", $("dashWrap")); if (ol) ol.addEventListener("click", (e) => { e.preventDefault(); api.openLogs(); });
    }
  }
  const wmCard = (id, t, d, sel) => '<div class="card ' + (sel ? "sel" : "") + '" data-wm="' + id + '"><svg class="ci" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">' + (id === "coding" ? '<path d="M8 9l-3 3 3 3M16 9l3 3-3 3M13 6l-2 12"/>' : '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>') + '</svg><div><div class="ct">' + t + '</div><div class="cd">' + d + '</div></div><div class="radio"></div></div>';
  const permRow = (id, t, d) => '<div class="row"><div class="rmain"><div class="rt">' + t + '</div><div class="rd">' + d + '</div></div><div class="toggle ' + (state.permMode === id ? "on" : "") + '" data-perm="' + id + '"></div></div>';

  /* ── 拖文件进对话 → 变成 @引用 ── */
  const toRel = (p) => { const c = state.cwd; if (c && p.startsWith(c.endsWith("/") ? c : c + "/")) return p.slice(c.length).replace(/^\//, ""); return p; };
  if (api.onFilesDropped) api.onFilesDropped((paths) => {
    (paths || []).forEach(async (p) => {
      // 图片/视频文件 → 读成 base64 走多模态附件（视频=原生整段喂给模型，需模型支持，如 MiMo）；其余文件保持 @提及引用。
      if (/\.(png|jpe?g|gif|webp|mp4|mov|webm|mkv|avi|m4v)$/i.test(p) && api.readImageBase64) {
        const r = await api.readImageBase64(p);
        if (r && r.ok) { addImageAttachment(r.mime, r.data, r.name || (r.video ? "视频" : "图片")); return; }
        if (r && r.error) { addNotice("附件读取失败：" + r.error, true); return; }
      }
      insertMention(toRel(p));
    });
  });
  if (api.onDragState) api.onDragState((on) => document.body.classList.toggle("dragging", !!on));

  /* ── 内嵌浏览器（工作面板「浏览器」标签，原生视图盖在 HTML 上，按面板/标签/弹层状态同步显隐）── */
  const bpSlot = $("browserSlot"), bpUrl = $("bpUrl");
  const bpActive = () => document.body.classList.contains("work-open") && wpTab === "browser";
  function bpSendBounds() {
    const r = bpSlot.getBoundingClientRect();
    api.browserBounds({ x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) });
  }
  function bpOverlayActive() { return $("settings").classList.contains("show") || $("menu").classList.contains("show") || !!document.querySelector(".modal-overlay"); }
  function bpSync() { const vis = bpActive() && !bpOverlayActive(); api.browserVisible(vis); if (vis) requestAnimationFrame(bpSendBounds); }
  const bpObs = new MutationObserver(() => bpSync());
  bpObs.observe(document.body, { childList: true });
  bpObs.observe($("settings"), { attributes: true, attributeFilter: ["class"] });
  bpObs.observe($("menu"), { attributes: true, attributeFilter: ["class"] });
  if (api.onBrowserOpen) api.onBrowserOpen((d) => { if (d && d.url) bpUrl.value = d.url; openBrowser(false); });
  if (api.onBrowserTitle) api.onBrowserTitle((d) => { if (d) { if (d.url && document.activeElement !== bpUrl) bpUrl.value = d.url; $("bpBack").disabled = !d.canBack; $("bpFwd").disabled = !d.canFwd; } });
  $("bpBack").addEventListener("click", () => api.browserNav("back"));
  $("bpFwd").addEventListener("click", () => api.browserNav("forward"));
  $("bpReload").addEventListener("click", () => api.browserNav("reload"));
  bpUrl.addEventListener("keydown", (e) => { if (e.key === "Enter") { api.browserLoad(bpUrl.value); bpSync(); } });
  window.addEventListener("resize", () => { if (bpActive()) bpSendBounds(); });
  new ResizeObserver(() => { if (bpActive()) bpSendBounds(); }).observe(bpSlot);
  function openBrowser(focusUrl) { openWorkPanel("browser"); if (focusUrl !== false) setTimeout(() => { bpUrl.focus(); bpUrl.select(); }, 0); }

  /* ── 右上角工具栏 ── */
  async function refreshUndo() {
    try {
      const n = await api.undoCount();
      $("tbUndo").style.display = n > 0 ? "flex" : "none";
      $("tbUndoN").textContent = n > 0 ? n : "";
    } catch (e) { console.warn("agent-ui", e); }
  }
  $("tbUndo").addEventListener("click", async () => {
    const r = await api.undoChange();
    if (r && r.msg) addNotice("↩ " + r.msg);
    refreshUndo();
  });
  $("tbTerminal").addEventListener("click", () => api.openIn("terminal"));
  $("tbEditor").addEventListener("click", () => api.openIn("finder"));
  $("tbBrowser2").addEventListener("click", () => openBrowser());
  $("tbExport").addEventListener("click", async () => { const p = await api.exportConversation(); if (p) addNotice("已导出对话到：" + p); });
  $("tbMore").addEventListener("click", (e) => {
    e.stopPropagation();
    const hasConv = !!state.activeConv;
    const items = [
      { k: "bgtasks", t: "后台任务" },
      { k: "sep" },
      { k: "rename", t: "重命名对话", key: "R", dis: !hasConv },
      { k: "fork", t: "分叉对话", key: "F", dis: !hasConv },
      { k: "share", t: "分享为网页（HTML）", dis: !hasConv },
      { k: "sep" },
      { k: "finder", t: "在 Finder 打开项目" },
      { k: "vscode", t: "在 VS Code 打开项目" },
      { k: "terminal", t: "在终端打开项目" },
      { k: "sep" },
      { k: "export", t: "导出对话为 Markdown" },
      { k: "del", t: "删除对话", key: "D", danger: true, dis: !hasConv },
    ];
    const html = items.map((it) => it.k === "sep" ? '<div class="menu-sep"></div>'
      : '<div class="menu-item' + (it.dis ? " disabled" : "") + '" data-more="' + it.k + '"><div class="mi-main"><div class="mi-t' + (it.danger ? " danger" : "") + '">' + it.t + "</div></div>" + (it.key ? '<div class="mi-key">' + it.key + "</div>" : "") + "</div>").join("");
    openMenu(e.currentTarget, html, false);
    menu.querySelectorAll("[data-more]").forEach((it) => it.addEventListener("click", async () => {
      if (it.classList.contains("disabled")) return;
      const k = it.dataset.more; closeMenu();
      if (k === "export") { const p = await api.exportConversation(); if (p) addNotice("已导出对话到：" + p); }
      else if (k === "del") { if (state.activeConv) { await api.deleteSession(state.activeConv); state.activeConv = null; } goHome(); refreshConvs(); }
      else if (k === "bgtasks") { openBgPanel(); }
      else if (k === "share") { shareAsHtml(); }
      else if (k === "rename") { openRenameModal(); }
      else if (k === "fork") { const r = await api.forkSession(state.activeConv); if (r && r.id) { await refreshConvs(); openConv(r.id); addNotice("已分叉出一个对话副本，可独立继续。"); } }
      else api.openIn(k);
    }));
  });
  /* 分享为网页：把当前对话（带样式）导出为独立 HTML 文件，可直接发给别人。 */
  async function shareAsHtml() {
    const conv = state.convs.find((c) => c.id === state.activeConv);
    const title = (conv && conv.title) || "对话分享";
    const clone = thread.cloneNode(true);
    clone.querySelectorAll(".t-act,.u-act,.appr-f,.cb-copy,.c-more,.continue-notice").forEach((n) => n.remove());
    const css = [...document.querySelectorAll("style")].map((x) => x.textContent).join("\n");
    const html = '<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(title) + "</title><style>" + css + "\nhtml,body{overflow:auto !important;height:auto !important;}#thread{margin:0 auto;padding:36px 24px 60px;}</style></head><body>" + '<div id="main"><div id="scroll"><div id="thread">' + clone.innerHTML + "</div></div></div></body></html>";
    const pth = await api.saveHtml(html, title);
    if (pth) addNotice("已导出网页：" + pth + "（独立文件，可直接发给别人打开）");
  }
  function openRenameModal() {
    const cur = (state.convs.find((c) => c.id === state.activeConv) || {}).title || "";
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    ov.innerHTML = '<div class="modal"><div class="modal-h">重命名对话</div>' +
      '<div class="modal-b"><p class="modal-desc">给这个对话起个好记的名字。</p>' +
      '<input class="modal-in" type="text" placeholder="对话名称"></div>' +
      '<div class="modal-f"><button class="btn ghost" data-x>取消</button><button class="btn primary" data-save>保存</button></div></div>';
    document.body.appendChild(ov);
    const inp = el(".modal-in", ov); inp.value = cur; setTimeout(() => { inp.focus(); inp.select(); }, 0);
    const close = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    document.addEventListener("keydown", function esc(e) { if (!document.body.contains(ov)) { document.removeEventListener("keydown", esc); return; } if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
    const save = async () => { const t = inp.value.trim(); if (t && state.activeConv) { await api.renameSession(state.activeConv, t); await refreshConvs(); renderTopbar(); } close(); };
    el("[data-x]", ov).addEventListener("click", close);
    el("[data-save]", ov).addEventListener("click", save);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  }
  /* ── 后台任务面板（对标 Claude Code 的 Background tasks）── */
  async function openBgPanel() {
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    const modal = document.createElement("div"); modal.className = "modal bg-modal"; ov.appendChild(modal);
    document.body.appendChild(ov);
    let timer = null, openId = null, procs = [];
    const close = () => { if (timer) clearInterval(timer); ov.remove(); };
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    document.addEventListener("keydown", function esc(e) { if (!document.body.contains(ov)) { document.removeEventListener("keydown", esc); return; } if (e.key === "Escape") { close(); document.removeEventListener("keydown", esc); } });
    function rowHtml(p) {
      const running = !p.done;
      const badge = running
        ? '<span class="bg-dot run"></span>运行中'
        : '<span class="bg-dot done"></span>已结束' + (p.code != null ? "（退出码 " + p.code + "）" : "");
      return '<div class="bg-row' + (p.id === openId ? " open" : "") + '" data-bg="' + p.id + '">' +
        '<div class="bg-main"><div class="bg-cmd">' + escapeHtml(p.command) + '</div>' +
        '<div class="bg-meta">' + badge + " · " + escapeHtml(p.id) + '</div></div>' +
        (running ? '<button class="bg-stop" data-stop="' + p.id + '">停止</button>' : "") + "</div>" +
        (p.id === openId ? '<pre class="bg-out" id="bgOut">加载输出…</pre>' : "");
    }
    async function render() {
      procs = (await api.bgList()) || [];
      if (!procs.length) {
        modal.innerHTML = '<div class="modal-h">后台任务</div>' +
          '<div class="bg-empty">暂无后台任务。<br>让 Agent 用后台方式启动 dev server、构建监听等长驻命令，就会出现在这里，可随时查看输出或停止。</div>' +
          '<div class="modal-f"><button class="btn ghost" data-x>关闭</button></div>';
      } else {
        modal.innerHTML = '<div class="modal-h">后台任务 <span class="bg-count">' + procs.length + '</span></div>' +
          '<div class="bg-list">' + procs.map(rowHtml).join("") + "</div>" +
          '<div class="modal-f"><button class="btn ghost" data-x>关闭</button></div>';
      }
      const xb = el("[data-x]", modal); if (xb) xb.addEventListener("click", close);
      modal.querySelectorAll("[data-bg]").forEach((r) => r.addEventListener("click", async (e) => {
        if (e.target.closest("[data-stop]")) return;
        const id = r.dataset.bg; openId = (openId === id ? null : id); render();
      }));
      modal.querySelectorAll("[data-stop]").forEach((b) => b.addEventListener("click", async (e) => {
        e.stopPropagation(); await api.bgStop(b.dataset.stop); render();
      }));
      if (openId) { const o = await api.bgOutput(openId); const box = el("#bgOut", modal); if (box) box.textContent = (o && o.output) ? o.output : "（暂无输出）"; }
    }
    await render();
    timer = setInterval(render, 1800); // 运行中任务的输出/状态自动刷新
  }

  /* ── 工作面板（右侧 IDE 分栏：文件 / 终端，仿 Claude Code）── */
  let wpTab = "files", wpTimer = null, wpTermOpenId = null, wpAutoHidSide = false;
  function openWorkPanel(tab) {
    // 窄窗口下自动收起左侧栏，给对话+面板腾地方（关闭面板时再还原）
    if (window.innerWidth < 1080 && !$("sidebar").classList.contains("hidden")) {
      $("sidebar").classList.add("hidden"); document.body.classList.add("side-hidden"); wpAutoHidSide = true;
    }
    document.body.classList.add("work-open");
    $("tbWork").classList.add("on");
    if (tab) wpSwitchTab(tab); else wpRender();
    if (wpTimer) clearInterval(wpTimer);
    wpTimer = setInterval(() => { if (wpTab === "term") renderWpTerm(); }, 1800);
    bpSync();
    setTimeout(() => { try { bpSync(); } catch (e) { console.warn("agent-ui", e); } }, 240); // 面板动画后重同步内嵌浏览器视图位置
  }
  function closeWorkPanel() {
    document.body.classList.remove("work-open");
    $("tbWork").classList.remove("on");
    if (wpAutoHidSide) { $("sidebar").classList.remove("hidden"); document.body.classList.remove("side-hidden"); wpAutoHidSide = false; }
    if (wpTimer) { clearInterval(wpTimer); wpTimer = null; }
    bpSync();
  }
  function toggleWorkPanel() { document.body.classList.contains("work-open") ? closeWorkPanel() : openWorkPanel(); }
  function wpSwitchTab(tab) {
    wpTab = tab;
    document.querySelectorAll(".wp-tab").forEach((b) => { b.classList.toggle("on", b.dataset.wt === tab); if (b.dataset.wt === tab) b.classList.remove("dot"); });
    document.querySelectorAll(".wp-pane").forEach((p) => { p.hidden = p.dataset.pane !== tab; });
    wpRender();
    bpSync();
  }
  function wpRender() { if (wpTab === "browser") return; wpTab === "files" ? renderWpTree() : wpTab === "code" ? renderWpCode() : renderWpTerm(); }
  /* 树文本 → 行元素（缩进栈还原完整路径），左栏文件树与右侧「文件」标签共用 */
  function fillTreeInto(box, t) {
    const stack = [];
    box.innerHTML = "";
    for (const line of t.split("\n")) {
      const m = line.match(/^(\s*)(.*)$/);
      const depth = Math.floor(m[1].length / 2), name = m[2];
      const isDir = name.endsWith("/"), isTrunc = name.startsWith("…");
      const div = document.createElement("div");
      div.className = "wp-line" + (isTrunc ? "" : isDir ? " dir" : " file");
      div.textContent = line;
      if (!isTrunc) { stack[depth] = name; stack.length = depth + 1; if (!isDir) { div.dataset.path = stack.join(""); div.title = div.dataset.path; } }
      box.appendChild(div);
    }
  }
  /* ── 文件树右键菜单（左栏树 + 右栏树共用委托；全部为真实动作）── */
  function openTreeMenu(ln) {
    const p = ln.dataset.path;
    const items = [
      ["ref", "引用到输入框", "以 @ 引用，随下一条消息发给 Agent"],
      ["explain", "让 Agent 解释这个文件", "自动填入提示词，回车即发"],
      ["preview", "打开预览", "右侧「代码」面板查看"],
      ["copy", "复制相对路径", ""],
      ["reveal", "在访达中显示", ""],
    ];
    const html = items.map(([k, t, d]) => '<div class="menu-item" data-tm="' + k + '"><div class="mi-main"><div class="mi-t">' + t + '</div>' + (d ? '<div class="mi-d">' + d + "</div>" : "") + "</div></div>").join("");
    openMenu(ln, html, true);
    menu.querySelectorAll("[data-tm]").forEach((it) => it.addEventListener("click", async () => {
      const k = it.dataset.tm; closeMenu();
      const c = composers[composers.length - 1];
      if (k === "ref" && c) { c.ta.value = (c.ta.value ? c.ta.value.replace(/\s*$/, " ") : "") + "@" + p + " "; c.ta.focus(); c.ta.dispatchEvent(new Event("input")); }
      else if (k === "explain" && c) { c.ta.value = "解释一下 @" + p + " 这个文件是干什么的，讲重点、别展开无关内容。"; c.ta.focus(); c.ta.dispatchEvent(new Event("input")); }
      else if (k === "preview") openFilePreview(p);
      else if (k === "copy") { try { await navigator.clipboard.writeText(p); } catch (e2) { console.warn("agent-ui", e2); } }
      else if (k === "reveal" && api.revealFile) api.revealFile(p);
    }));
  }
  document.addEventListener("contextmenu", (e) => {
    const ln = e.target.closest(".wp-line.file");
    if (!ln || !ln.dataset.path) return;
    e.preventDefault(); openTreeMenu(ln);
  });

  /* 打开文件预览：右侧面板「代码」标签（左树/右树点击共用） */
  async function openFilePreview(relPath) {
    const r = await api.readProjectFile(relPath);
    wpOpenFile = r && r.ok ? { path: relPath, content: r.content } : { path: relPath, error: (r && r.error) || "读取失败" };
    openWorkPanel("code");
  }
  async function renderWpTree() {
    const box = $("wpTree"); if (!box) return;
    let t = "";
    try { t = await api.listTree(); } catch (e) { console.warn("agent-ui", e); }
    if (!t) { box.innerHTML = '<div class="wp-empty">无法读取文件树。<br>先在左侧「项目」选择一个文件夹。</div>'; return; }
    fillTreeInto(box, t);
  }
  $("wpTree").addEventListener("click", (e) => {
    const ln = e.target.closest(".wp-line.file"); if (!ln || !ln.dataset.path) return;
    openFilePreview(ln.dataset.path); // 共用预览链路（与左栏文件树一致）
  });
  /* 「代码」标签：Agent 的文件改动 diff 实时列表 + 文件预览 */
  let wpOpenFile = null;
  const wpChanges = [];
  const WP_LANG = { ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript", py: "python", json: "json", md: "markdown", html: "xml", htm: "xml", css: "css", sh: "bash", zsh: "bash", yml: "yaml", yaml: "yaml", rs: "rust", go: "go", java: "java", c: "c", h: "c", cpp: "cpp", swift: "swift", kt: "kotlin", rb: "ruby", php: "php", sql: "sql", toml: "ini" };
  function wpAddChange(file, diff) {
    wpChanges.unshift({ file: file || "改动", diff, open: false, ts: Date.now() });
    if (wpChanges.length > 50) wpChanges.pop();
    const codeTab = document.querySelector('.wp-tab[data-wt="code"]');
    const panelOpen = document.body.classList.contains("work-open");
    if (panelOpen && wpTab === "code") renderWpCode();
    else if (codeTab) codeTab.classList.add("dot");
  }
  function renderWpCode() {
    const box = $("wpCode"); if (!box) return;
    if (wpOpenFile) {
      let inner;
      if (wpOpenFile.error) inner = '<div class="wp-empty">' + escapeHtml(wpOpenFile.error) + "</div>";
      else {
        let body;
        try {
          const ext = (wpOpenFile.path.split(".").pop() || "").toLowerCase();
          const lang = WP_LANG[ext];
          if (lang && V.hljs && V.hljs.getLanguage(lang)) body = V.hljs.highlight(wpOpenFile.content, { language: lang }).value;
          else if (V.hljs && wpOpenFile.content.length < 60000) body = V.hljs.highlightAuto(wpOpenFile.content).value;
          else body = escapeHtml(wpOpenFile.content);
        } catch { body = escapeHtml(wpOpenFile.content); }
        inner = '<pre class="wp-file-pre"><code class="hljs">' + body + "</code></pre>";
      }
      box.innerHTML = '<div class="wp-file-h"><span class="fn" title="' + escapeHtml(wpOpenFile.path) + '">' + escapeHtml(wpOpenFile.path) + '</span><button class="wp-ic" id="wpFileClose" title="关闭文件"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' + inner;
      el("#wpFileClose", box).addEventListener("click", () => { wpOpenFile = null; renderWpCode(); });
      return;
    }
    if (!wpChanges.length) { box.innerHTML = '<div class="wp-empty">Agent 改动文件后，diff 会实时出现在这里。<br>也可以在「文件」标签点文件名预览内容。</div>'; return; }
    box.innerHTML = wpChanges.map((c, i) => {
      const s = diffStats(c.diff);
      return '<div class="wp-chg' + (c.open ? " open" : "") + '" data-i="' + i + '"><div class="wp-chg-h"><span class="fn" title="' + escapeHtml(c.file) + '">' + escapeHtml(c.file) + '</span><span class="adds">+' + s.a + '</span><span class="dels">−' + s.d + '</span></div><div class="wp-chg-b">' + (c.open ? renderDiff(c.diff, c.file) : "") + "</div></div>";
    }).join("");
    box.querySelectorAll(".wp-chg-h").forEach((h) => h.addEventListener("click", () => {
      const c = wpChanges[+h.parentElement.dataset.i]; if (c) { c.open = !c.open; renderWpCode(); }
    }));
  }
  // Run ▶ 工具条：每项目记住运行命令；点运行 = 后台进程直跑（输出实时显示在下方列表）
  async function openRunCmdModal(current) {
    const ov = document.createElement("div"); ov.className = "modal-overlay";
    ov.innerHTML = '<div class="modal"><div class="modal-h">设置运行命令</div>' +
      '<div class="modal-b"><p class="modal-desc">这个项目怎么跑起来？（如 npm run dev / npm test / python main.py）会记住，下次一键运行。</p>' +
      '<input class="modal-in" type="text" placeholder="npm run dev"></div>' +
      '<div class="modal-f"><button class="btn ghost" data-x>取消</button><button class="btn primary" data-go>保存并运行</button></div></div>';
    document.body.appendChild(ov);
    const inp = el(".modal-in", ov); inp.value = current || ""; setTimeout(() => inp.focus(), 0);
    const close = () => ov.remove();
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    el("[data-x]", ov).addEventListener("click", close);
    const go = async () => { const c = inp.value.trim(); close(); if (!c) return; const r = await api.runProject(c); if (r && r.ok) { wpSwitchTab("term"); } else addNotice("运行失败：" + ((r && r.error) || "未知"), true); };
    el("[data-go]", ov).addEventListener("click", go);
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  }
  async function renderWpTerm() {
    const box = $("wpTerm"); if (!box) return;
    const procs = (await api.bgList()) || [];
    const runCmd = (await api.getRunCmd?.()) || "";
    // 顶部 Run 工具条（对标 Codex 的 Run 按钮：一键跑项目，失败可让 Agent 修）
    const runBar = '<div class="run-bar"><button class="run-go" id="wpRunGo" title="运行项目">▶ 运行</button><span class="run-cmd" title="' + escapeHtml(runCmd || "尚未设置运行命令") + '">' + escapeHtml(runCmd || "未设置运行命令") + '</span><button class="wp-ic" id="wpRunEdit" title="修改运行命令"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20h4L18 10l-4-4L4 16z"/></svg></button></div>';
    if (!procs.length) { box.innerHTML = runBar + '<div class="wp-empty">暂无后台任务。<br>点上面 ▶ 运行项目，或让 Agent 后台跑 dev server / 构建监听。</div>'; }
    else {
    box.innerHTML = runBar + procs.map((p) => {
      const running = !p.done;
      const failed = p.done && p.code !== 0 && p.code != null; // 非零退出码 = 失败 → 提供一键修复
      const badge = running ? '<span class="bg-dot run"></span>运行中' : '<span class="bg-dot done"></span>已结束' + (p.code != null ? "（退出码 " + p.code + "）" : "");
      return '<div class="bg-row' + (p.id === wpTermOpenId ? " open" : "") + '" data-bg="' + p.id + '"><div class="bg-main"><div class="bg-cmd">' + escapeHtml(p.command) + '</div><div class="bg-meta">' + badge + '</div></div>' + (failed ? '<button class="bg-fix" data-fix="' + p.id + '" title="把错误输出交给 Agent，修好后重跑验证">🔧 让 Agent 修复</button>' : "") + (running ? '<button class="bg-stop" data-stop="' + p.id + '">停止</button>' : "") + "</div>" + (p.id === wpTermOpenId ? '<pre class="bg-out" id="wpTermOut">加载输出…</pre>' : "");
    }).join("");
    }
    const runGo = el("#wpRunGo", box);
    if (runGo) runGo.addEventListener("click", async () => {
      const cmd = (await api.getRunCmd?.()) || "";
      if (!cmd) { openRunCmdModal(""); return; }
      const r = await api.runProject(cmd);
      if (!(r && r.ok)) addNotice("运行失败：" + ((r && r.error) || "未知"), true);
      renderWpTerm();
    });
    const runEdit = el("#wpRunEdit", box);
    if (runEdit) runEdit.addEventListener("click", async () => openRunCmdModal((await api.getRunCmd?.()) || ""));
    box.querySelectorAll("[data-fix]").forEach((b) => b.addEventListener("click", async (e) => {
      e.stopPropagation();
      const o = await api.bgOutput(b.dataset.fix);
      const outTail = String((o && o.output) || "").slice(-3000); // 只带尾部 3000 字，避免撑爆输入
      sendOrQueue("刚才运行 `" + ((o && o.command) || "") + "` 失败。请用 /run-fix 的思路修复：读懂错误 → 改代码 → 重新运行同一命令验证，直到成功。错误输出如下：\n```\n" + outTail + "\n```");
      goChat();
    }));
    box.querySelectorAll("[data-bg]").forEach((r) => r.addEventListener("click", (e) => { if (e.target.closest("[data-stop]") || e.target.closest("[data-fix]")) return; wpTermOpenId = (wpTermOpenId === r.dataset.bg ? null : r.dataset.bg); renderWpTerm(); }));
    box.querySelectorAll("[data-stop]").forEach((b) => b.addEventListener("click", async (e) => { e.stopPropagation(); await api.bgStop(b.dataset.stop); renderWpTerm(); }));
    if (wpTermOpenId) { const o = await api.bgOutput(wpTermOpenId); const ob = $("wpTermOut"); if (ob) ob.textContent = (o && o.output) ? o.output : "（暂无输出）"; }
  }
  $("tbWork").addEventListener("click", toggleWorkPanel);
  $("wpClose").addEventListener("click", closeWorkPanel);
  $("wpRefresh").addEventListener("click", wpRender);
  document.querySelectorAll(".wp-tab").forEach((b) => b.addEventListener("click", () => wpSwitchTab(b.dataset.wt)));
  // 拖拽分隔条调整工作面板宽度（记住宽度；对标 Claude Code 可调分栏）
  (() => {
    const h = $("wpResize"), wp = $("workPanel"); if (!h) return;
    let dragging = false;
    h.addEventListener("mousedown", (e) => { e.preventDefault(); dragging = true; document.body.classList.add("wp-resizing"); });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const w = Math.max(280, Math.min(680, window.innerWidth - e.clientX));
      wp.style.width = w + "px";
    });
    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false; document.body.classList.remove("wp-resizing");
      try { bpSync(); } catch (e) { console.warn("agent-ui", e); }
    });
  })();

  /* ── 欢迎页建议 ── */
  function bindHomeSugs() { const hs = $("homeSugs"); if (!hs || hs.dataset.bound) return; hs.dataset.bound = "1"; hs.addEventListener("click", (e) => {
    if (e.target.closest(".sug-ad")) { openAutodevWizard(); return; }
    const s = e.target.closest(".sug"); if (!s) return;
    const inst = composers[composers.length - 1]; if (!inst) return;
    inst.ta.value = s.dataset.p; inst.ta.focus(); inst.ta.dispatchEvent(new Event("input"));
    inst.ta.setSelectionRange(inst.ta.value.length, inst.ta.value.length);
  }); }
  bindHomeSugs();

  /* ── 启动 ── */
  if (api.onOpenSettings) api.onOpenSettings(() => openSettings());
  /* ── 主题（浅色 / 深色 / 跟随系统）── */
  const mql = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
  function applyTheme(theme) {
    theme = theme || state.settings.theme || "iceblue";
    // 冰蓝白属浅色系（叠加 light 类复用浅色行为，再由 body.iceblue 覆盖成冰蓝）
    let light = theme === "light" || theme === "iceblue";
    if (theme === "system") light = !!(mql && mql.matches);
    document.body.classList.toggle("light", light);
    // Codex 主题：中性深灰 + 白色主按钮 + 冷调代码块（与 light 互斥，属深色系）
    document.body.classList.toggle("codex", theme === "codex" && !light);
    document.body.classList.toggle("iceblue", theme === "iceblue"); // 冰蓝白
    document.body.classList.toggle("icedark", theme === "icedark"); // 冰蓝黑
  }
  if (mql) mql.addEventListener("change", () => { if ((state.settings.theme || "dark") === "system") applyTheme("system"); });
  /* ── 字号（设置→外观）：UI 基准字号 + 代码块/终端字号，用 CSS 变量全局生效 ── */
  function applyFonts() {
    const r = document.documentElement.style;
    r.setProperty("--fs-ui", (state.settings.uiFontSize || 15) + "px");
    r.setProperty("--fs-code", (state.settings.codeFontSize || 12) + "px");
  }
  function focusComposer() { const c = composers[composers.length - 1]; if (c && c.ta) c.ta.focus(); }
  window.addEventListener("focus", focusComposer);
  mountHome();
  focusComposer();
  (async () => {
    try {
      const info = await api.getInfo();
      state.model = info.model || ""; state.baseUrl = info.baseUrl || ""; state.cwd = info.cwd || "";
      state.settings = info.settings || {}; state.apiKeySet = !!info.apiKeySet; state.permMode = state.settings.permMode || "default";
      state.modelMode = info.modelMode || state.settings.modelMode || "single"; // 当前工作区自己的自动模式（按项目各记）
      applyTheme(); applyFonts();
      state.general = info.general !== false; // 后端默认进「普通对话」；只有真进了项目才 false
      state.projects = info.projects || [];
      // 普通对话模式无项目名；否则若 cwd 是某个项目，显示项目名
      const known = state.general ? null : state.projects.find((p) => p.path === state.cwd);
      state.projectName = known ? known.name : "";
      state.goal = info.goal || "";
      { const am = document.getElementById("acctModel"); if (am) am.textContent = state.model; }
      updateHero(); renderProjects(); paintComposerMeta(); renderTopbar();
      refreshConvs(); // 会话列表立刻加载，不被后面的 worktree/model/mcp 等慢调用（可能挂起）拖住
      try { state.worktrees = (await (api.listWorktrees ? api.listWorktrees() : [])) || []; } catch (e2) { console.warn("agent-ui", e2); }
      // 全自动开发：上次没跑完就退出了 → 恢复为暂停态，点「继续」接着跑。统一交给 adDetectResumable：
      // 早期阶段（需求书/骨架/计划）靠 localStorage 存档恢复；逐项实现阶段靠 docs/开发计划.md 未勾选项判断（全勾完不提示）。
      if (!state.autodev) { try { await adDetectResumable(); } catch (e2) { console.warn("agent-ui", e2); } }
      const mm = await api.listModels(); state.models = mm.models || []; if (mm.current) state.model = mm.current; paintComposerMeta();
      state.skills = (await api.listSkills()) || [];
      try { state.mcpPrompts = (await api.listMcpPrompts?.()) || []; } catch (e) { console.warn("agent-ui", e); }
    } catch (e) { $("acctModel").textContent = "未连接"; }
    refreshConvs();
  })();

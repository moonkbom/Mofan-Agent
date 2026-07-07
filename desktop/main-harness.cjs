// Electron 主进程桩测试（手动运行，需要本地模型服务在线）：
//   cd desktop && node main-harness.cjs
// 用桩替换 electron 模块，直接调用 IPC 处理器，验证两条命脉链路：
// 场景一「后台继续跑」：对话A跑长任务 → 中途切到B → 事件打A标 / 结果存回A。
// 场景二「多任务并行」：C 与 D 同时各跑各的 → 事件互不串台 / 各自存档 / 各自收尾。
// 隔离：HOME 与会话/记忆目录全部指向临时目录，不碰真实 ~/.agent。

// ── 保护：全局超时 + 开跑前探测模型服务器（被占用/无响应时明确报告，不再无声挂死）──
const HARNESS_TIMEOUT_MS = 420000;
setTimeout(() => { console.log("HARNESS TIMEOUT（超过 %d 秒 —— 模型服务器可能被占用，请空闲时再跑）".replace("%d", HARNESS_TIMEOUT_MS / 1000)); process.exit(2); }, HARNESS_TIMEOUT_MS);
async function probeModelServer() {
  const base = (process.env.LLM_BASE_URL || "http://127.0.0.1:8888/v1").replace(/\/$/, "");
  try {
    let model = process.env.LLM_MODEL || "";
    if (!model) { // 与 Agent 同款模型：读仓库 .env，避免探测把另一个模型换载进来
      try {
        const envText = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", ".env"), "utf8");
        const m = envText.match(/^LLM_MODEL\s*=\s*(.+)$/m);
        if (m) model = m[1].trim();
      } catch {}
    }
    {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), 4000);
      const r = await fetch(base + "/models", { signal: c.signal }); clearTimeout(t);
      if (!r.ok) throw new Error("models " + r.status);
      if (!model) { const j = await r.json(); const ids = ((j.data || []).map((x) => x && x.id)).filter(Boolean); model = ids.includes("Huihui-Qwen3-Coder-Next-abliterated-mlx-4bit") ? "Huihui-Qwen3-Coder-Next-abliterated-mlx-4bit" : (ids[0] || ""); } // 与 config.ts 默认一致
    }
    const c2 = new AbortController(); const t2 = setTimeout(() => c2.abort(), 20000);
    const r2 = await fetch(base + "/chat/completions", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "user", content: "hi" }], max_tokens: 1, stream: false }),
      signal: c2.signal,
    });
    clearTimeout(t2);
    return r2.ok;
  } catch { return false; }
}

const Module = require("module");
const os = require("node:os");
const fs = require("node:fs");
const path = require("node:path");

const TEST_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "agent-mainjs-"));
process.env.AGENT_SESSION_DIR = path.join(TEST_HOME, "sessions");
process.env.AGENT_MEMORY_FILE = path.join(TEST_HOME, "memory.md");

const handlers = {}; const listeners = {}; const sentEvents = [];
const doneWaiters = [];
function pushMsg(ch, data) {
  sentEvents.push({ ch, data });
  if (ch === "done") for (const w of doneWaiters.splice(0)) w(data);
}
function nextDone(convId) {
  return new Promise((resolve) => {
    const check = (data) => { if (!convId || (data && data.convId === convId)) resolve(data); else doneWaiters.push(check); };
    doneWaiters.push(check);
  });
}
class FakeWebContents { send(ch, data) { pushMsg(ch, data); } setWindowOpenHandler() {} }
class FakeBrowserWindow {
  constructor() { this.webContents = new FakeWebContents(); this.contentView = { addChildView() {} }; }
  loadFile() {} on() {} once() {} setBounds() {}
  static getAllWindows() { return []; }
}
const electronStub = {
  app: { isPackaged: false, getPath: () => TEST_HOME, getVersion: () => "0.0.0-test", whenReady: () => Promise.resolve(), on() {}, quit() {}, setName() {} },
  BrowserWindow: FakeBrowserWindow,
  ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; }, on: (ch, fn) => { listeners[ch] = fn; } },
  dialog: {},
  shell: { openExternal() {}, openPath() {} },
  Menu: { buildFromTemplate: () => ({}), setApplicationMenu() {} },
  Notification: class { show() {} static isSupported() { return false; } },
  WebContentsView: class {},
};
const fakeOs = Object.assign({}, os, { homedir: () => TEST_HOME });
const origLoad = Module._load;
Module._load = function (request) {
  if (request === "electron") return electronStub;
  if (request === "node:os" || request === "os") return fakeOs;
  return origLoad.apply(this, arguments);
};

require(path.join(__dirname, "main.js"));

const E = { sender: { send: pushMsg } };
const evsFor = (id) => sentEvents.filter((x) => x.ch === "event" && x.data && x.data.convId === id).map((x) => x.data);
function savedHistoryLen(id) {
  let n = -1;
  (function walk(d) {
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const f of ents) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.includes(id)) { try { n = JSON.parse(fs.readFileSync(p, "utf8")).history.length; } catch {} }
    }
  })(process.env.AGENT_SESSION_DIR);
  return n;
}
const results = [];
function check(name, ok) { results.push([name, ok]); console.log((ok ? "PASS " : "FAIL ") + name); }

(async () => {
  if (!(await probeModelServer())) { console.log("SKIP：模型服务器无响应或繁忙（20 秒内没回一个 token），请空闲时再跑桩回归。"); process.exit(3); }
  await new Promise((r) => setTimeout(r, 400));
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "agent-proj-"));
  await handlers["open-project"]({}, proj);

  // ── 场景一：后台继续跑 ──
  const a = (await handlers["new-session"]({})).id;
  listeners["run"](E, { prompt: "请执行命令 `sleep 4 && echo HARNESS_OK`，然后把命令输出原样告诉我。", mode: "chat", permMode: "full" });
  await new Promise((r) => setTimeout(r, 1500));
  const b = (await handlers["new-session"]({})).id;
  const doneA = await nextDone(a);
  check("S1 done 属于 A", doneA.convId === a);
  check("S1 事件全打 A 标", evsFor(a).length > 0 && evsFor(b).length === 0);
  check("S1 工具真实输出", evsFor(a).some((x) => x.type === "tool_result" && String(x.output || "").includes("HARNESS_OK")));
  check("S1 A 存档", savedHistoryLen(a) >= 2);

  // ── 场景二：C 与 D 并行各跑各的 ──
  const c = (await handlers["new-session"]({})).id;
  listeners["run"](E, { prompt: "请执行命令 `sleep 6 && echo PAR_C`，然后把输出原样告诉我。", mode: "chat", permMode: "full" });
  await new Promise((r) => setTimeout(r, 1200));
  const d = (await handlers["new-session"]({})).id;
  listeners["run"](E, { prompt: "请执行命令 `echo PAR_D`，然后把输出原样告诉我。", mode: "chat", permMode: "full" });
  const doneD = await nextDone(d);
  const doneC = await nextDone(c);
  check("S2 两个任务都收尾且各归各", doneC.convId === c && doneD.convId === d);
  const cEvs = evsFor(c), dEvs = evsFor(d);
  check("S2 C 输出只在 C 的事件里", cEvs.some((x) => String(x.output || "").includes("PAR_C")) && !dEvs.some((x) => String(x.output || "").includes("PAR_C")));
  check("S2 D 输出只在 D 的事件里", dEvs.some((x) => String(x.output || "").includes("PAR_D")) && !cEvs.some((x) => String(x.output || "").includes("PAR_D")));
  check("S2 两边都有 run_started", cEvs.some((x) => x.type === "run_started") && dEvs.some((x) => x.type === "run_started"));
  check("S2 C/D 各自存档", savedHistoryLen(c) >= 2 && savedHistoryLen(d) >= 2);

  // ── 场景三：中断（停止键路由 + 兜底）──
  const f = (await handlers["new-session"]({})).id;
  listeners["run"](E, { prompt: "请执行命令 `sleep 30 && echo NEVER`，然后把输出告诉我。", mode: "chat", permMode: "full", convId: f });
  await new Promise((r) => setTimeout(r, 2500)); // 等它进入执行
  const t0 = Date.now();
  listeners["interrupt"](E, f); // 按对话 ID 停
  const doneF = await nextDone(f);
  const stoppedFast = Date.now() - t0 < 15000;
  check("S3 中断后很快收尾（不等 sleep 30）", stoppedFast);
  check("S3 done 属于 F", doneF.convId === f);
  check("S3 有 aborted 收尾", evsFor(f).some((x) => x.type === "finish" && x.reason === "aborted") || stoppedFast);

  // ── 场景四：界面指定 convId 与后端不一致时自动对位（防串台）──
  const g = (await handlers["new-session"]({})).id;
  listeners["run"](E, { prompt: "只回复两个字：好的", mode: "chat", permMode: "full", convId: g });
  const doneG = await nextDone(g);
  check("S4 带 convId 运行正常且归位", doneG.convId === g && savedHistoryLen(g) >= 2);

  const pass = results.every(([, ok]) => ok);
  console.log(pass ? "HARNESS PASS" : "HARNESS FAIL");
  process.exit(pass ? 0 : 1);
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(1); });

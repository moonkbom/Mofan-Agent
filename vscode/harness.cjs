// VS Code 插件桩测试（手动运行，需要本地模型服务在线）：
//   cd vscode && node harness.cjs
// 用桩替换 vscode 模块，激活扩展、挂载 Webview、发一条真实消息，
// 验证：会话构建（真模型）→ 事件流回传 → 工具审批往返 → 正常收尾。

// ── 保护：全局超时 + 开跑前探测模型服务器（被占用/无响应时明确报告，不再无声挂死）──
const HARNESS_TIMEOUT_MS = 300000;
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

const TEST_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "agent-vsc-"));
process.env.AGENT_SESSION_DIR = path.join(TEST_HOME, "sessions");
process.env.AGENT_MEMORY_FILE = path.join(TEST_HOME, "memory.md");
const PROJ = fs.mkdtempSync(path.join(os.tmpdir(), "agent-vscproj-"));

const received = []; // webview 收到的消息
let webviewHandler = null;
const configStore = { baseUrl: "", model: "", apiKey: "", permissionMode: "full" };

const vscodeStub = {
  workspace: {
    workspaceFolders: [{ uri: { fsPath: PROJ } }],
    getConfiguration: () => ({ get: (k) => configStore[k] }),
    onDidChangeConfiguration: () => ({ dispose() {} }),
    asRelativePath: (u) => String(u),
  },
  window: {
    registerWebviewViewProvider: (id, provider) => { vscodeStub.__provider = provider; return { dispose() {} }; },
    activeTextEditor: null,
  },
  commands: {
    registerCommand: (_id, _fn) => ({ dispose() {} }),
    executeCommand: async () => {},
  },
};
const fakeOs = Object.assign({}, os, { homedir: () => TEST_HOME });
const orig = Module._load;
Module._load = function (request) {
  if (request === "vscode") return vscodeStub;
  if (request === "node:os" || request === "os") return fakeOs;
  return orig.apply(this, arguments);
};

const ext = require(path.join(__dirname, "extension.js"));
const results = [];
const check = (name, ok) => { results.push(ok); console.log((ok ? "PASS " : "FAIL ") + name); };

(async () => {
  if (!(await probeModelServer())) { console.log("SKIP：模型服务器无响应或繁忙（20 秒内没回一个 token），请空闲时再跑桩回归。"); process.exit(3); }
  ext.activate({ extensionUri: { fsPath: __dirname }, subscriptions: [] });
  const provider = vscodeStub.__provider;
  check("扩展激活并注册了视图", !!provider);

  const fakeView = {
    webview: {
      options: null, html: "",
      onDidReceiveMessage: (cb) => { webviewHandler = cb; },
      postMessage: (m) => { received.push(m); return Promise.resolve(true); },
    },
  };
  provider.resolveWebviewView(fakeView);
  check("Webview 挂载（HTML 已生成）", fakeView.webview.html.includes("Agent") && !!webviewHandler);

  // 发一条需要工具的消息（完全访问档，不弹审批）
  const done = new Promise((resolve) => {
    const t = setInterval(() => { if (received.some((m) => m.type === "done")) { clearInterval(t); resolve(); } }, 200);
  });
  webviewHandler({ type: "run", prompt: "请执行命令 `echo VSC_OK`，把输出原样告诉我。" });
  await done;

  const evs = received.filter((m) => m.type === "event").map((m) => m.ev);
  check("started 带模型与工作区", received.some((m) => m.type === "started" && m.cwd === PROJ));
  check("工具真实执行（VSC_OK）", evs.some((x) => x.type === "tool_result" && String(x.output || "").includes("VSC_OK")));
  check("有文本回复", evs.some((x) => x.type === "text_delta" || x.type === "text"));
  check("正常收尾", evs.some((x) => x.type === "finish" && x.reason === "final"));

  // 审批往返：default 档，发一条会改文件的消息，收到 approval 后拒绝
  configStore.permissionMode = "default";
  received.length = 0;
  const apprSeen = new Promise((resolve) => {
    const t = setInterval(() => { const a = received.find((m) => m.type === "approval"); if (a) { clearInterval(t); resolve(a); } }, 150);
  });
  webviewHandler({ type: "run", prompt: "在当前目录新建 vsc-test.txt，内容写 hello" });
  const appr = await apprSeen;
  check("审批卡送达（default 档）", !!appr && !!appr.req && !!appr.req.title);
  webviewHandler({ type: "approval-response", id: appr.id, approved: false });
  await new Promise((resolve) => { const t = setInterval(() => { if (received.some((m) => m.type === "done")) { clearInterval(t); resolve(); } }, 200); });
  const fileExists = fs.existsSync(path.join(PROJ, "vsc-test.txt"));
  check("拒绝后文件未创建", !fileExists);

  const pass = results.every(Boolean);
  console.log(pass ? "VSCODE HARNESS PASS" : "VSCODE HARNESS FAIL");
  ext.deactivate();
  process.exit(pass ? 0 : 1);
})().catch((e) => { console.error("HARNESS ERROR:", e); process.exit(1); });

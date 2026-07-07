import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Settings,
  Link2,
  Database,
  Server,
  Puzzle,
  TerminalSquare,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  ShieldHalf,
  TriangleAlert,
  Pencil,
  Trash2,
  Sparkles,
  Keyboard,
  Bot,
  GitBranch,
  Anchor,
  X,
} from "lucide-react";
import { useStore } from "@/store";
import {
  applyConnection,
  persistPermMode,
  fetchMemory,
  saveMemory,
  fetchMcp,
  saveMcpServer,
  deleteMcpServer,
  reconnectAllMcp,
  fetchSkills,
  fetchEnv,
  fetchAgents,
  saveAgentDef,
  deleteAgentDef,
  fetchGitStatus,
  fetchPermissions,
  savePermissionRules,
  fetchHooks,
  saveHooksConfig,
  type AgentDef,
  type PermRules,
} from "@/lib/agentBridge";
import { isMacDesktop } from "@/lib/platform";
import type { PermMode } from "@/types";

const PAGES: { id: string; grp: string; label: string; icon: React.ElementType }[] = [
  { id: "general", grp: "个人", label: "常规", icon: Settings },
  { id: "appearance", grp: "个人", label: "外观", icon: Sparkles },
  { id: "memory", grp: "个人", label: "记忆", icon: Database },
  { id: "keys", grp: "个人", label: "键盘快捷键", icon: Keyboard },
  { id: "mcp", grp: "集成", label: "MCP 服务器", icon: Server },
  { id: "skills", grp: "集成", label: "技能（插件）", icon: Puzzle },
  { id: "subagents", grp: "集成", label: "子 Agent", icon: Bot },
  { id: "connection", grp: "编码", label: "连接", icon: Link2 },
  { id: "permissions", grp: "编码", label: "权限规则", icon: ShieldCheck },
  { id: "hooks", grp: "编码", label: "钩子", icon: Anchor },
  { id: "git", grp: "编码", label: "Git", icon: GitBranch },
  { id: "env", grp: "编码", label: "环境", icon: TerminalSquare },
  { id: "about", grp: "关于", label: "关于", icon: Info },
];

/** 整页设置（Codex 式）：左侧分组导航 + 右侧内容 */
export default function SettingsView() {
  const page = useStore((s) => s.settingsPage);
  const setView = useStore((s) => s.setView);

  let lastGrp = "";

  return (
    <div className="flex-1 min-h-0 flex">
      {/* 设置侧栏 */}
      <aside className="w-[230px] shrink-0 border-r border-[#00F0FF]/10 bg-[#0D1322]/60 flex flex-col">
        <div className={isMacDesktop() ? "h-2" : "h-2"} />
        <button
          onClick={() => setView("chat")}
          className="mx-2 mt-2 flex items-center gap-2 px-2.5 py-2 rounded-lg text-[13px] text-[#8892A4] hover:bg-[#00F0FF]/5 hover:text-[#C9D3E0] transition-colors"
        >
          <ArrowLeft size={14} /> 返回应用
        </button>
        <nav className="flex-1 overflow-y-auto px-2 pb-3">
          {PAGES.map(({ id, grp, label, icon: Icon }) => {
            const grpHeader = grp !== lastGrp ? (lastGrp = grp) : null;
            return (
              <div key={id}>
                {grpHeader && <div className="px-2.5 pt-4 pb-1 text-[11px] text-[#5A6478]">{grp}</div>}
                <button
                  onClick={() => setView("settings", id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-[7px] rounded-lg text-[13px] transition-colors ${
                    page === id ? "bg-[#00F0FF]/10 text-[#E8ECF1]" : "text-[#8892A4] hover:bg-[#00F0FF]/5"
                  }`}
                >
                  <Icon size={14} className={page === id ? "text-[#00F0FF]" : ""} />
                  {label}
                </button>
              </div>
            );
          })}
        </nav>
      </aside>

      {/* 内容区 */}
      <motion.div
        key={page}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="flex-1 min-w-0 overflow-y-auto"
      >
        <div className="max-w-[720px] mx-auto px-8 py-8">
          {page === "general" && <GeneralPage />}
          {page === "appearance" && <AppearancePage />}
          {page === "memory" && <MemoryPage />}
          {page === "keys" && <KeysPage />}
          {page === "mcp" && <McpPage />}
          {page === "skills" && <SkillsPage />}
          {page === "subagents" && <SubAgentsPage />}
          {page === "connection" && <ConnectionPage />}
          {page === "permissions" && <PermissionsPage />}
          {page === "hooks" && <HooksPage />}
          {page === "git" && <GitPage />}
          {page === "env" && <EnvPage />}
          {page === "about" && <AboutPage />}
        </div>
      </motion.div>
    </div>
  );
}

function Title({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-[20px] font-medium text-[#E8ECF1]">{children}</h1>
      {sub && <p className="mt-1 text-[13px] text-[#8892A4]">{sub}</p>}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-[#00F0FF]/12 bg-[#0D1322]/60 divide-y divide-[#00F0FF]/8">{children}</div>;
}

/* ── 常规：权限模式（对应 Codex 权限区）+ 语言 ── */
function GeneralPage() {
  const permMode = useStore((s) => s.permMode);
  const opts: { id: PermMode; icon: React.ElementType; color: string; label: string; desc: string }[] = [
    { id: "ask", icon: ShieldCheck, color: "#00F0FF", label: "监督（默认权限）", desc: "读取随时可以；写文件、执行命令前都会请求你的确认。" },
    { id: "autoedit", icon: ShieldHalf, color: "#F59E0B", label: "半自动（自动审核）", desc: "编辑类改动自动放行并展示 diff，命令仍需确认。自动审核可能会出错。" },
    { id: "full", icon: TriangleAlert, color: "#FF9F45", label: "完全访问权限", desc: "无需你批准即可编辑文件并运行命令。这会显著增加数据丢失、泄露或意外行为的风险。" },
  ];

  return (
    <>
      <Title sub="选择 Agent 的执行权限与界面语言">常规</Title>
      <div className="mb-2 text-[13px] text-[#C9D3E0]">权限</div>
      <Card>
        {opts.map(({ id, icon: Icon, color, label, desc }) => (
          <label key={id} className="flex items-start gap-3 px-4 py-3.5 cursor-pointer hover:bg-[#00F0FF]/[0.03] transition-colors">
            <Icon size={16} className="mt-0.5 shrink-0" style={{ color }} />
            <span className="flex-1 min-w-0">
              <span className="block text-[13.5px] text-[#E8ECF1]">{label}</span>
              <span className="block mt-0.5 text-[12px] text-[#8892A4] leading-relaxed">{desc}</span>
            </span>
            <input
              type="radio"
              name="perm"
              checked={permMode === id}
              onChange={() => persistPermMode(id)}
              className="mt-1 accent-[#00F0FF]"
            />
          </label>
        ))}
      </Card>

      <div className="mt-6 mb-2 text-[13px] text-[#C9D3E0]">常规</div>
      <Card>
        <div className="flex items-center px-4 py-3.5">
          <div className="flex-1">
            <div className="text-[13.5px] text-[#E8ECF1]">语言</div>
            <div className="text-[12px] text-[#8892A4]">应用界面语言</div>
          </div>
          <span className="text-[13px] text-[#8892A4] px-3 py-1.5 rounded-lg border border-[#00F0FF]/15">简体中文</span>
        </div>
      </Card>
    </>
  );
}

/* ── 记忆：长期记忆编辑 ── */
function MemoryPage() {
  const [text, setText] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void fetchMemory().then(setText);
  }, []);

  return (
    <>
      <Title sub="跨会话的长期记忆（存于 ~/.agent/memory.md），Agent 每次对话都会带上">记忆</Title>
      {text === null ? (
        <div className="text-[13px] text-[#5A6478]">加载中…</div>
      ) : (
        <>
          <textarea
            value={text}
            onChange={(e) => { setText(e.target.value); setSaved(false); }}
            spellCheck={false}
            className="w-full h-72 rounded-xl border border-[#00F0FF]/15 bg-[#060A12]/80 p-4 font-mono text-[12.5px] leading-relaxed text-[#C9D3E0] outline-none focus:border-[#00F0FF]/40 resize-y"
          />
          <div className="mt-3 flex items-center gap-3">
            <button
              onClick={() => void saveMemory(text).then((ok) => setSaved(ok))}
              className="h-9 px-5 rounded-lg text-[13px] bg-[#00F0FF] text-[#06121a] font-medium hover:brightness-110 transition-all"
            >
              保存
            </button>
            {saved && <span className="text-[12.5px] text-[#00FF88]">✓ 已保存</span>}
          </div>
        </>
      )}
    </>
  );
}

/* ── MCP 服务器：增删改 + 重连 ── */
interface McpDraft {
  name: string;
  kind: "stdio" | "sse";
  command: string;
  url: string;
  isNew: boolean;
}

function McpPage() {
  const [list, setList] = useState<Awaited<ReturnType<typeof fetchMcp>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<McpDraft | null>(null);
  const load = () => void fetchMcp().then(setList);
  useEffect(load, []);

  const save = async () => {
    if (!draft || !draft.name.trim()) return;
    await saveMcpServer(
      draft.kind === "sse"
        ? { name: draft.name.trim(), url: draft.url.trim() }
        : { name: draft.name.trim(), command: draft.command.trim().split(/\s+/)[0] ?? "", args: draft.command.trim().split(/\s+/).slice(1).join(" ") }
    );
    setDraft(null);
    load();
  };

  return (
    <>
      <Title sub="外部工具服务器（Model Context Protocol），保存后自动重建连接">MCP 服务器</Title>
      <div className="mb-3 flex items-center gap-2">
        <button
          onClick={() => setDraft({ name: "", kind: "stdio", command: "", url: "", isNew: true })}
          className="h-8 px-3.5 rounded-lg bg-[#00F0FF] text-[#06121a] text-[12.5px] font-medium flex items-center gap-1.5 hover:brightness-110 transition-all"
        >
          ＋ 添加服务器
        </button>
        <button
          onClick={() => { setBusy(true); void reconnectAllMcp().then(() => { setBusy(false); load(); }); }}
          disabled={busy}
          className="h-8 px-3.5 rounded-lg border border-[#00F0FF]/25 text-[#00F0FF] text-[12.5px] flex items-center gap-1.5 hover:bg-[#00F0FF]/8 transition-colors disabled:opacity-50"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} 全部重连
        </button>
      </div>

      {/* 添加 / 编辑表单 */}
      {draft && (
        <div className="mb-4 rounded-xl border border-[#00F0FF]/25 bg-[#0D1322]/70 p-4 space-y-3">
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            readOnly={!draft.isNew}
            placeholder="名字（如 filesystem）"
            spellCheck={false}
            className={`ipt ${!draft.isNew ? "opacity-60" : ""}`}
          />
          <div className="inline-flex rounded-lg border border-[#00F0FF]/15 p-0.5">
            {([["stdio", "本地命令"], ["sse", "远程 URL"]] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setDraft({ ...draft, kind: k })}
                className={`px-3.5 py-1.5 rounded-md text-[12.5px] transition-colors ${
                  draft.kind === k ? "bg-[#00F0FF]/15 text-[#00F0FF]" : "text-[#8892A4] hover:text-[#C9D3E0]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {draft.kind === "stdio" ? (
            <input
              value={draft.command}
              onChange={(e) => setDraft({ ...draft, command: e.target.value })}
              placeholder="启动命令（如 npx -y @modelcontextprotocol/server-filesystem /tmp）"
              spellCheck={false}
              className="ipt font-mono"
            />
          ) : (
            <input
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
              placeholder="服务地址（如 http://127.0.0.1:3001/sse）"
              spellCheck={false}
              className="ipt font-mono"
            />
          )}
          <div className="flex items-center gap-2">
            <button
              onClick={() => void save()}
              disabled={!draft.name.trim() || !(draft.kind === "stdio" ? draft.command.trim() : draft.url.trim())}
              className="h-8 px-4 rounded-lg bg-[#00F0FF] text-[#06121a] text-[12.5px] font-medium hover:brightness-110 transition-all disabled:opacity-50"
            >
              保存并连接
            </button>
            <button onClick={() => setDraft(null)} className="h-8 px-3.5 rounded-lg text-[12.5px] text-[#8892A4] hover:bg-[#00F0FF]/5 transition-colors">
              取消
            </button>
          </div>
        </div>
      )}

      {list === null ? (
        <div className="text-[13px] text-[#5A6478]">加载中…</div>
      ) : list.length === 0 ? (
        <div className="text-[13px] text-[#5A6478]">还没有配置 MCP 服务器。</div>
      ) : (
        <Card>
          {list.map((m) => (
            <div key={m.name} className="flex items-center gap-3 px-4 py-3.5 group">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: m.connected ? "#00FF88" : "#5A6478", boxShadow: m.connected ? "0 0 6px #00FF88" : "none" }}
                title={m.connected ? "已连接" : m.error || "未连接"}
              />
              <div className="flex-1 min-w-0">
                <div className="text-[13.5px] text-[#E8ECF1]">
                  {m.name}
                  <span className="ml-2 text-[10.5px] text-[#5A6478] font-mono">{m.type === "sse" ? "URL" : "命令"}</span>
                </div>
                <div className="text-[12px] text-[#5A6478] font-mono truncate">
                  {m.url || [m.command, ...(m.args || [])].join(" ")}
                </div>
                {!m.connected && m.error && <div className="text-[11px] text-[#FF4473]/80 truncate">{m.error}</div>}
              </div>
              <span className="text-[11.5px] text-[#8892A4] font-mono shrink-0">{m.tools} 工具</span>
              <button
                onClick={() => setDraft({ name: m.name, kind: m.type === "sse" ? "sse" : "stdio", command: [m.command, ...(m.args || [])].join(" "), url: m.url, isNew: false })}
                title="编辑"
                className="opacity-0 group-hover:opacity-100 p-1.5 rounded text-[#8892A4] hover:text-[#00F0FF] transition-all"
              >
                <Pencil size={13} />
              </button>
              <button
                onClick={() => void deleteMcpServer(m.name).then(load)}
                title="删除"
                className="opacity-0 group-hover:opacity-100 p-1.5 rounded text-[#5A6478] hover:text-[#FF4473] transition-all"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

/* ── 技能（插件）：只读列表 ── */
function SkillsPage() {
  const [list, setList] = useState<Awaited<ReturnType<typeof fetchSkills>> | null>(null);
  useEffect(() => { void fetchSkills().then(setList); }, []);

  return (
    <>
      <Title sub="可复用的命名工作流，输入框里用 /名字 调用">技能（插件）</Title>
      {list === null ? (
        <div className="text-[13px] text-[#5A6478]">加载中…</div>
      ) : list.length === 0 ? (
        <div className="text-[13px] text-[#5A6478]">还没有技能。</div>
      ) : (
        <Card>
          {list.map((s) => (
            <div key={s.name} className="px-4 py-3.5">
              <div className="font-mono text-[13px] text-[#00F0FF]">/{s.name}</div>
              <div className="mt-0.5 text-[12.5px] text-[#8892A4]">{s.description || "（无描述）"}</div>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

/* ── 连接：接口地址 / API Key / 上下文窗口 ── */
function ConnectionPage() {
  const session = useStore((s) => s.session);
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [ctxWindow, setCtxWindow] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const save = async () => {
    setTesting(true);
    setResult(null);
    try {
      const conn: Record<string, unknown> = {};
      if (baseUrl !== null) conn.baseUrl = baseUrl;
      if (apiKey) conn.apiKey = apiKey;
      if (ctxWindow !== null) conn.contextWindow = parseInt(ctxWindow, 10) || 0;
      const r = await applyConnection(conn);
      if (!r) setResult("浏览器演示模式，无法保存连接");
      else if (r.connected) setResult(`✓ 连接成功 · ${r.modelCount} 个可用模型`);
      else setResult("✕ 无法连接，请检查地址与 Key");
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <Title sub="OpenAI 兼容接口：本地模型（MLX / Ollama / LM Studio）或云端 API 都可以">连接</Title>
      <div className="space-y-4 max-w-[480px]">
        <label className="block">
          <div className="text-[12.5px] text-[#8892A4] mb-1.5">接口地址</div>
          <input value={baseUrl ?? session.baseUrl ?? ""} onChange={(e) => setBaseUrl(e.target.value)} placeholder="http://127.0.0.1:8888/v1" spellCheck={false} className="ipt" />
        </label>
        <label className="block">
          <div className="text-[12.5px] text-[#8892A4] mb-1.5">API Key（本地模型可留空）</div>
          <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk-…" spellCheck={false} className="ipt" />
        </label>
        <label className="block">
          <div className="text-[12.5px] text-[#8892A4] mb-1.5">上下文窗口（tokens，0 = 自动）</div>
          <input value={ctxWindow ?? String(useStore.getState().metrics.tokensTotal || "")} onChange={(e) => setCtxWindow(e.target.value.replace(/[^0-9]/g, ""))} className="ipt font-mono" />
        </label>
        {result && (
          <div className={`text-[12.5px] ${result.startsWith("✓") ? "text-[#00FF88]" : "text-[#FF4473]"}`}>{result}</div>
        )}
        <button
          onClick={() => void save()}
          disabled={testing}
          className="h-9 px-5 rounded-lg text-[13px] bg-[#00F0FF] text-[#06121a] font-medium hover:brightness-110 transition-all disabled:opacity-60 flex items-center gap-2"
        >
          {testing && <Loader2 size={13} className="animate-spin" />}
          保存并测试
        </button>
      </div>
    </>
  );
}

/* ── 环境：env 只读 ── */
function EnvPage() {
  const [env, setEnv] = useState<Awaited<ReturnType<typeof fetchEnv>> | null>(null);
  useEffect(() => { void fetchEnv().then(setEnv); }, []);

  return (
    <>
      <Title sub="当前生效的模型连接环境（只读）">环境</Title>
      {env === null ? (
        <div className="text-[13px] text-[#5A6478]">加载中…</div>
      ) : (
        <Card>
          <Row k="接口地址" v={env.baseUrl || "—"} />
          <Row k="模型" v={env.model || "—"} />
          <Row k="API Key" v={env.apiKeySet ? "已设置 ••••••" : "未设置"} />
          {Object.entries(env.env || {}).map(([k, v]) => (
            <Row key={k} k={k} v={v} />
          ))}
        </Card>
      )}
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center gap-4 px-4 py-3">
      <span className="w-40 shrink-0 text-[12.5px] text-[#8892A4] font-mono">{k}</span>
      <span className="flex-1 min-w-0 text-[12.5px] text-[#C9D3E0] font-mono truncate" title={v}>{v}</span>
    </div>
  );
}

/* ── 关于 ── */
function AboutPage() {
  const session = useStore((s) => s.session);
  return (
    <>
      <Title sub="本地优先的 AI 编码 Agent 桌面版">关于</Title>
      <Card>
        <Row k="版本" v={session.version || "开发版"} />
        <Row k="界面" v="Codex 骨架 · JARVIS 皮肤 v2" />
        <Row k="项目" v={session.cwd} />
      </Card>
    </>
  );
}

/* ── 外观：背景动效开关 ── */
function AppearancePage() {
  const fx = useStore((s) => s.fx);
  const setFx = useStore((s) => s.setFx);

  const items: { key: "particles" | "grid"; label: string; desc: string }[] = [
    { key: "particles", label: "背景粒子", desc: "空态页的粒子连线动画。低配机器可关闭以省电。" },
    { key: "grid", label: "网格背景", desc: "全局的 HUD 网格底纹。" },
  ];

  return (
    <>
      <Title sub="科幻皮肤的动效开关，立即生效并记住选择">外观</Title>
      <Card>
        {items.map(({ key, label, desc }) => (
          <div key={key} className="flex items-center px-4 py-3.5">
            <div className="flex-1 min-w-0">
              <div className="text-[13.5px] text-[#E8ECF1]">{label}</div>
              <div className="text-[12px] text-[#8892A4]">{desc}</div>
            </div>
            <Toggle on={fx[key]} onChange={(v) => setFx({ [key]: v })} />
          </div>
        ))}
      </Card>
      <p className="mt-3 text-[12px] text-[#5A6478]">主题色（青色 JARVIS）与深色模式为固定皮肤，后续再开放自定义。</p>
    </>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={`shrink-0 w-9 h-5 rounded-full border relative transition-colors ${
        on ? "bg-[#00F0FF]/25 border-[#00F0FF]/50" : "bg-transparent border-[#5A6478]/50"
      }`}
    >
      <span
        className="absolute top-[3px] w-3 h-3 rounded-full transition-all"
        style={{ left: on ? "19px" : "3px", background: on ? "#00F0FF" : "#5A6478", boxShadow: on ? "0 0 6px #00F0FF" : "none" }}
      />
    </button>
  );
}

/* ── 键盘快捷键（只读参考卡） ── */
function KeysPage() {
  const keys: Array<[string, string]> = [
    ["Enter", "发送消息"],
    ["Shift + Enter", "换行"],
    ["⌘ ,", "打开设置"],
    ["⌘ P", "工作面板 · 文件"],
    ["⌘ T", "工作面板 · 浏览器"],
    ["@", "引用项目文件（自动补全）"],
    ["# 开头", "把这句话存入长期记忆"],
    ["↑ ↓ / Tab", "补全列表选择与确认"],
  ];
  return (
    <>
      <Title sub="当前版本支持的快捷操作">键盘快捷键</Title>
      <Card>
        {keys.map(([k, v]) => (
          <div key={k} className="flex items-center gap-4 px-4 py-3">
            <kbd className="shrink-0 min-w-[110px] px-2 py-1 rounded-md border border-[#00F0FF]/20 bg-[#060A12]/70 font-mono text-[12px] text-[#00F0FF] text-center">
              {k}
            </kbd>
            <span className="text-[13px] text-[#C9D3E0]">{v}</span>
          </div>
        ))}
      </Card>
    </>
  );
}

/* ── 子 Agent：专职小助手的增删改 ── */
function SubAgentsPage() {
  const [list, setList] = useState<AgentDef[] | null>(null);
  const [draft, setDraft] = useState<(Omit<AgentDef, "custom"> & { isNew: boolean }) | null>(null);
  const load = () => void fetchAgents().then(setList);
  useEffect(load, []);

  const save = async () => {
    if (!draft || !draft.name.trim()) return;
    await saveAgentDef({ name: draft.name.trim(), description: draft.description, tools: draft.tools, prompt: draft.prompt });
    setDraft(null);
    load();
  };

  return (
    <>
      <Title sub="给主 Agent 配专职小助手，它会把独立子任务分派给它们（各自独立上下文）">子 Agent</Title>
      <div className="mb-3">
        <button
          onClick={() => setDraft({ name: "", description: "", tools: "read", prompt: "", isNew: true })}
          className="h-8 px-3.5 rounded-lg bg-[#00F0FF] text-[#06121a] text-[12.5px] font-medium hover:brightness-110 transition-all"
        >
          ＋ 新建子 Agent
        </button>
      </div>

      {draft && (
        <div className="mb-4 rounded-xl border border-[#00F0FF]/25 bg-[#0D1322]/70 p-4 space-y-3">
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            readOnly={!draft.isNew}
            placeholder="名字（英文/拼音，如 reviewer）"
            spellCheck={false}
            className={`ipt font-mono ${!draft.isNew ? "opacity-60" : ""}`}
          />
          <input
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder="一句话简介（主 Agent 靠它决定何时分派）"
            className="ipt"
          />
          <div className="inline-flex rounded-lg border border-[#00F0FF]/15 p-0.5">
            {([["read", "只读"], ["all", "全部（可改文件/执行）"]] as const).map(([t, label]) => (
              <button
                key={t}
                onClick={() => setDraft({ ...draft, tools: t })}
                className={`px-3.5 py-1.5 rounded-md text-[12.5px] transition-colors ${
                  draft.tools === t ? "bg-[#00F0FF]/15 text-[#00F0FF]" : "text-[#8892A4] hover:text-[#C9D3E0]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <textarea
            value={draft.prompt}
            onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
            placeholder="系统提示：这个子 Agent 是谁、怎么干活"
            rows={4}
            spellCheck={false}
            className="w-full rounded-lg border border-[#00F0FF]/15 bg-[#060A12]/80 p-3 text-[13px] text-[#E8ECF1] placeholder-[#5A6478] outline-none focus:border-[#00F0FF]/40 resize-y"
          />
          <div className="flex items-center gap-2">
            <button onClick={() => void save()} disabled={!draft.name.trim()} className="h-8 px-4 rounded-lg bg-[#00F0FF] text-[#06121a] text-[12.5px] font-medium hover:brightness-110 transition-all disabled:opacity-50">
              保存
            </button>
            <button onClick={() => setDraft(null)} className="h-8 px-3.5 rounded-lg text-[12.5px] text-[#8892A4] hover:bg-[#00F0FF]/5 transition-colors">
              取消
            </button>
          </div>
        </div>
      )}

      {list === null ? (
        <div className="text-[13px] text-[#5A6478]">加载中…</div>
      ) : list.length === 0 ? (
        <div className="text-[13px] text-[#5A6478]">还没有子 Agent。建一个「审查员」或「实现者」试试。</div>
      ) : (
        <Card>
          {list.map((d) => (
            <div key={d.name} className="flex items-center gap-3 px-4 py-3.5 group">
              <Bot size={15} className="shrink-0 text-[#00F0FF]/70" />
              <div className="flex-1 min-w-0">
                <div className="text-[13.5px] text-[#E8ECF1] font-mono">
                  {d.name}
                  <span className="ml-2 text-[10.5px] text-[#5A6478]">{d.tools === "all" ? "全部工具" : "只读"}</span>
                  <span className="ml-1.5 text-[10.5px] text-[#5A6478]">{d.custom ? "自定义" : "内置"}</span>
                </div>
                <div className="text-[12px] text-[#8892A4] truncate">{d.description || "（无描述）"}</div>
              </div>
              <button
                onClick={() => setDraft({ name: d.name, description: d.description, tools: d.tools, prompt: d.prompt, isNew: false })}
                title="编辑"
                className="opacity-0 group-hover:opacity-100 p-1.5 rounded text-[#8892A4] hover:text-[#00F0FF] transition-all"
              >
                <Pencil size={13} />
              </button>
              {d.custom && (
                <button
                  onClick={() => void deleteAgentDef(d.name).then(load)}
                  title="删除"
                  className="opacity-0 group-hover:opacity-100 p-1.5 rounded text-[#5A6478] hover:text-[#FF4473] transition-all"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

/* ── 权限规则：始终允许 / 禁止 白名单管理 ── */
function PermissionsPage() {
  const [rules, setRules] = useState<PermRules | null>(null);
  const [draft, setDraft] = useState<{ kind: "allow" | "deny"; text: string }>({ kind: "allow", text: "" });
  const [saved, setSaved] = useState(false);

  useEffect(() => { void fetchPermissions().then(setRules); }, []);

  const commit = async (next: PermRules) => {
    setRules(next);
    const ok = await savePermissionRules(next);
    setSaved(ok);
    setTimeout(() => setSaved(false), 1500);
  };

  const add = () => {
    if (!rules || !draft.text.trim()) return;
    const key = draft.kind;
    if (rules[key].includes(draft.text.trim())) return;
    void commit({ ...rules, [key]: [...rules[key], draft.text.trim()] });
    setDraft({ ...draft, text: "" });
  };

  const remove = (kind: "allow" | "deny", rule: string) => {
    if (!rules) return;
    void commit({ ...rules, [kind]: rules[kind].filter((r) => r !== rule) });
  };

  return (
    <>
      <Title sub="工具调用的放行/拒绝规则。审批卡里点「始终允许」的规则也会出现在这里，可随时撤销">权限规则</Title>
      {rules === null ? (
        <div className="text-[13px] text-[#5A6478]">加载中…</div>
      ) : (
        <>
          {/* 添加 */}
          <div className="mb-4 flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#00F0FF]/15 p-0.5 shrink-0">
              {([["allow", "允许"], ["deny", "禁止"]] as const).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setDraft({ ...draft, kind: k })}
                  className={`px-3.5 py-1.5 rounded-md text-[12.5px] transition-colors ${
                    draft.kind === k
                      ? k === "allow" ? "bg-[#00FF88]/15 text-[#00FF88]" : "bg-[#FF4473]/15 text-[#FF4473]"
                      : "text-[#8892A4] hover:text-[#C9D3E0]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              value={draft.text}
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="规则，如 readFile 或 executeCommand:npm *"
              spellCheck={false}
              className="ipt font-mono flex-1"
            />
            <button
              onClick={add}
              disabled={!draft.text.trim()}
              className="shrink-0 h-[38px] px-4 rounded-lg bg-[#00F0FF] text-[#06121a] text-[12.5px] font-medium hover:brightness-110 transition-all disabled:opacity-50"
            >
              添加
            </button>
          </div>
          {saved && <div className="mb-3 text-[12px] text-[#00FF88]">✓ 已保存</div>}

          {([["allow", "允许（自动放行，不再询问）", "#00FF88"], ["deny", "禁止（直接拒绝）", "#FF4473"]] as const).map(([kind, label, color]) => (
            <div key={kind} className="mb-5">
              <div className="mb-2 text-[13px]" style={{ color }}>{label}</div>
              {rules[kind].length === 0 ? (
                <div className="text-[12.5px] text-[#5A6478] px-1">（空）</div>
              ) : (
                <Card>
                  {rules[kind].map((r) => (
                    <div key={r} className="flex items-center gap-3 px-4 py-2.5 group">
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: color }} />
                      <span className="flex-1 min-w-0 font-mono text-[12.5px] text-[#C9D3E0] truncate">{r}</span>
                      <button
                        onClick={() => remove(kind, r)}
                        title="移除规则"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#5A6478] hover:text-[#FF4473] transition-all"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </Card>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}

/* ── 钩子：JSON 配置编辑 ── */
function HooksPage() {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void fetchHooks().then((h) => setText(JSON.stringify(h, null, 2)));
  }, []);

  const save = async () => {
    if (text === null) return;
    try {
      const cfg = JSON.parse(text) as unknown;
      setErr(null);
      const ok = await saveHooksConfig(cfg);
      setSaved(ok);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      setErr("JSON 格式有误，请检查引号和逗号");
    }
  };

  return (
    <>
      <Title sub="工具调用前后自动执行的命令（preToolUse / postToolUse），直接编辑 JSON 配置">钩子</Title>
      {text === null ? (
        <div className="text-[13px] text-[#5A6478]">加载中…</div>
      ) : (
        <>
          <textarea
            value={text}
            onChange={(e) => { setText(e.target.value); setErr(null); }}
            spellCheck={false}
            className="w-full h-72 rounded-xl border border-[#00F0FF]/15 bg-[#060A12]/80 p-4 font-mono text-[12.5px] leading-relaxed text-[#C9D3E0] outline-none focus:border-[#00F0FF]/40 resize-y"
          />
          <div className="mt-3 flex items-center gap-3">
            <button onClick={() => void save()} className="h-9 px-5 rounded-lg text-[13px] bg-[#00F0FF] text-[#06121a] font-medium hover:brightness-110 transition-all">
              保存
            </button>
            {saved && <span className="text-[12.5px] text-[#00FF88]">✓ 已保存</span>}
            {err && <span className="text-[12.5px] text-[#FF4473]">{err}</span>}
          </div>
          <p className="mt-3 text-[12px] text-[#5A6478] leading-relaxed">
            示例：{"{ \"preToolUse\": [{ \"match\": \"executeCommand\", \"command\": \"echo 即将执行命令\" }], \"postToolUse\": [] }"}
          </p>
        </>
      )}
    </>
  );
}

/* ── Git：分支与改动一览 ── */
const GIT_STATUS_META: Record<string, { label: string; color: string }> = {
  M: { label: "修改", color: "#F59E0B" },
  A: { label: "新增", color: "#00FF88" },
  D: { label: "删除", color: "#FF4473" },
  R: { label: "重命名", color: "#A855F7" },
  "??": { label: "未跟踪", color: "#5A6478" },
};

function GitPage() {
  const [st, setSt] = useState<Awaited<ReturnType<typeof fetchGitStatus>> | null>(null);
  const load = () => void fetchGitStatus().then(setSt);
  useEffect(load, []);

  return (
    <>
      <Title sub="当前项目的分支与未提交改动（只读）">Git</Title>
      <div className="mb-3">
        <button
          onClick={load}
          className="h-8 px-3.5 rounded-lg border border-[#00F0FF]/25 text-[#00F0FF] text-[12.5px] flex items-center gap-1.5 hover:bg-[#00F0FF]/8 transition-colors"
        >
          <RefreshCw size={13} /> 刷新
        </button>
      </div>
      {st === null ? (
        <div className="text-[13px] text-[#5A6478]">加载中…</div>
      ) : st.ok === false ? (
        <div className="rounded-xl border border-[#00F0FF]/12 bg-[#0D1322]/60 px-5 py-8 text-center text-[13px] text-[#5A6478]">
          {st.reason}
        </div>
      ) : (
        <>
          <Card>
            <div className="flex items-center gap-3 px-4 py-3.5">
              <GitBranch size={15} className="text-[#00F0FF]" />
              <span className="font-mono text-[13.5px] text-[#E8ECF1]">{st.branch || "（无分支）"}</span>
              <span className="ml-auto text-[12px] text-[#8892A4]">{st.files.length} 个改动</span>
            </div>
          </Card>
          {st.files.length > 0 && (
            <div className="mt-3">
              <Card>
                {st.files.map((f) => {
                  const meta = GIT_STATUS_META[f.status] ?? { label: f.status, color: "#8892A4" };
                  return (
                    <div key={f.path} className="flex items-center gap-3 px-4 py-2.5">
                      <span className="shrink-0 w-12 text-[11px]" style={{ color: meta.color }}>{meta.label}</span>
                      <span className="flex-1 min-w-0 font-mono text-[12.5px] text-[#C9D3E0] truncate" title={f.path}>{f.path}</span>
                    </div>
                  );
                })}
              </Card>
            </div>
          )}
        </>
      )}
    </>
  );
}

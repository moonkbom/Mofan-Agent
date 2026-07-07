import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  FolderTree,
  Globe,
  TerminalSquare,
  ChevronRight,
  ArrowLeft,
  RefreshCw,
  ArrowRight,
  RotateCw,
  Square,
  FileText,
  Folder,
  X,
} from "lucide-react";
import { useStore } from "@/store";
import { fetchTree, fetchProjectFile, fetchBgTasks, fetchBgOutput, stopBgTask, browserCtl } from "@/lib/agentBridge";

const SECTIONS = [
  { id: "files" as const, icon: FolderTree, label: "文件", kbd: "⌘P" },
  { id: "browser" as const, icon: Globe, label: "浏览器", kbd: "⌘T" },
  { id: "term" as const, icon: TerminalSquare, label: "终端", kbd: "" },
];

/** 工作面板（Codex 式右侧面板）：文件 / 浏览器 / 终端 手风琴 */
export default function WorkPanel() {
  const workTab = useStore((s) => s.workTab);
  const openWork = useStore((s) => s.openWork);
  const closeWork = useStore((s) => s.closeWork);

  return (
    <motion.aside
      initial={{ x: 40, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="w-[380px] shrink-0 h-full flex flex-col border-l border-[#00F0FF]/10 bg-[#0A101C]/70 backdrop-blur-xl"
    >
      <div className="h-10 shrink-0 flex items-center justify-end px-2 border-b border-[#00F0FF]/8">
        <button
          onClick={closeWork}
          title="关闭面板"
          className="p-1.5 rounded-lg text-[#5A6478] hover:text-[#E8ECF1] hover:bg-[#00F0FF]/8 transition-colors"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col p-2 gap-1.5">
        {SECTIONS.map(({ id, icon: Icon, label, kbd }) => {
          const active = workTab === id;
          return (
            <div
              key={id}
              className={`rounded-xl border transition-colors flex flex-col min-h-0 ${
                active ? "border-[#00F0FF]/20 bg-[#0D1322]/70 flex-1" : "border-[#00F0FF]/10 hover:border-[#00F0FF]/20"
              }`}
            >
              <button
                onClick={() => openWork(id)}
                className="shrink-0 flex items-center gap-2.5 px-3.5 py-3 text-left"
              >
                <Icon size={15} className={active ? "text-[#00F0FF]" : "text-[#8892A4]"} />
                <span className={`flex-1 text-[13.5px] ${active ? "text-[#E8ECF1]" : "text-[#C9D3E0]"}`}>{label}</span>
                {kbd && <kbd className="text-[10.5px] text-[#5A6478] font-mono">{kbd}</kbd>}
                <ChevronRight size={13} className={`text-[#5A6478] transition-transform ${active ? "rotate-90" : ""}`} />
              </button>
              {active && (
                <div className="flex-1 min-h-0 border-t border-[#00F0FF]/8">
                  {id === "files" && <FilesSection />}
                  {id === "browser" && <BrowserSection />}
                  {id === "term" && <TermSection />}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </motion.aside>
  );
}

/* ── 文件：项目树 + 只读代码预览 ── */

interface TreeItem {
  path: string;
  name: string;
  depth: number;
  isDir: boolean;
}

function parseTree(text: string): TreeItem[] {
  const items: TreeItem[] = [];
  const stack: string[] = [];
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    const indent = raw.match(/^ */)![0].length;
    const depth = Math.floor(indent / 2);
    const name = raw.trim();
    const isDir = name.endsWith("/");
    const clean = isDir ? name.slice(0, -1) : name;
    stack.length = depth;
    const path = [...stack, clean].join("/");
    if (isDir) stack[depth] = clean;
    items.push({ path, name: clean, depth, isDir });
  }
  return items;
}

function FilesSection() {
  const [tree, setTree] = useState<TreeItem[] | null>(null);
  const [file, setFile] = useState<{ path: string; content: string } | null>(null);

  const load = useCallback(() => {
    setTree(null);
    void fetchTree().then((t) => setTree(parseTree(t)));
  }, []);
  useEffect(load, [load]);

  if (file) {
    return (
      <div className="h-full flex flex-col">
        <div className="shrink-0 flex items-center gap-2 px-2.5 py-2 border-b border-[#00F0FF]/8">
          <button onClick={() => setFile(null)} className="p-1 rounded text-[#8892A4] hover:text-[#00F0FF] transition-colors">
            <ArrowLeft size={13} />
          </button>
          <span className="font-mono text-[11.5px] text-[#C9D3E0] truncate" title={file.path}>{file.path}</span>
        </div>
        <pre className="flex-1 min-h-0 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-[#C9D3E0] whitespace-pre">
          {file.content}
        </pre>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="shrink-0 flex items-center justify-between px-2.5 py-1.5 border-b border-[#00F0FF]/8">
        <span className="text-[11px] text-[#5A6478]">项目文件（只读）</span>
        <button onClick={load} title="刷新" className="p-1 rounded text-[#5A6478] hover:text-[#00F0FF] transition-colors">
          <RefreshCw size={12} />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
        {tree === null ? (
          <div className="p-3 text-[12px] text-[#5A6478]">加载中…</div>
        ) : tree.length === 0 ? (
          <div className="p-3 text-[12px] text-[#5A6478]">（空）</div>
        ) : (
          tree.map((it) => (
            <button
              key={it.path}
              disabled={it.isDir}
              onClick={() =>
                void fetchProjectFile(it.path).then((r) =>
                  setFile({ path: it.path, content: r.ok ? (r.content ?? "") : `（无法读取：${r.error ?? "未知错误"}）` })
                )
              }
              style={{ paddingLeft: `${8 + it.depth * 14}px` }}
              className={`w-full flex items-center gap-1.5 py-[3px] pr-2 rounded text-left font-mono text-[12px] transition-colors ${
                it.isDir ? "text-[#8892A4]" : "text-[#C9D3E0] hover:bg-[#00F0FF]/8 hover:text-[#00F0FF]"
              }`}
            >
              {it.isDir ? <Folder size={12} className="shrink-0 text-[#00F0FF]/50" /> : <FileText size={12} className="shrink-0 text-[#5A6478]" />}
              <span className="truncate">{it.name}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

/* ── 浏览器：Electron WebContentsView 停靠区 ── */

let titleSubscribed = false;

function BrowserSection() {
  const available = browserCtl.available();
  const [url, setUrl] = useState("");
  const [nav, setNav] = useState({ canBack: false, canFwd: false });
  const slotRef = useRef<HTMLDivElement>(null);

  // 原生浏览器视图定位：把停靠区矩形同步给主进程
  useEffect(() => {
    if (!available) return;
    const send = () => {
      const el = slotRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      browserCtl.bounds({ x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) });
    };
    browserCtl.visible(true);
    requestAnimationFrame(send);
    const ro = new ResizeObserver(() => requestAnimationFrame(send));
    if (slotRef.current) ro.observe(slotRef.current);
    window.addEventListener("resize", send);
    if (!titleSubscribed) {
      titleSubscribed = true;
      browserCtl.onTitle((d) => {
        setUrl(d.url || "");
        setNav({ canBack: d.canBack, canFwd: d.canFwd });
      });
    }
    return () => {
      browserCtl.visible(false);
      ro.disconnect();
      window.removeEventListener("resize", send);
    };
  }, [available]);

  const go = () => {
    let u = url.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    void browserCtl.load(u);
  };

  if (!available) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-center text-[12px] text-[#5A6478] leading-relaxed">
        内置浏览器需要在桌面版中使用<br />（浏览器预览模式不可用）
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="shrink-0 flex items-center gap-1 px-2 py-1.5 border-b border-[#00F0FF]/8">
        <NavBtn onClick={() => browserCtl.nav("back")} disabled={!nav.canBack}><ArrowLeft size={12} /></NavBtn>
        <NavBtn onClick={() => browserCtl.nav("forward")} disabled={!nav.canFwd}><ArrowRight size={12} /></NavBtn>
        <NavBtn onClick={() => browserCtl.nav("reload")}><RotateCw size={12} /></NavBtn>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go()}
          placeholder="输入网址…"
          spellCheck={false}
          className="flex-1 h-7 px-2 rounded-lg bg-[#060A12]/80 border border-[#00F0FF]/12 text-[11.5px] font-mono text-[#C9D3E0] placeholder-[#5A6478] outline-none focus:border-[#00F0FF]/35"
        />
      </div>
      {/* 原生视图停靠区（主进程把 WebContentsView 定位到这块矩形上） */}
      <div ref={slotRef} className="flex-1 min-h-0 flex items-center justify-center text-[11.5px] text-[#5A6478]">
        在上方输入网址开始浏览
      </div>
    </div>
  );
}

function NavBtn({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="p-1.5 rounded-lg text-[#8892A4] hover:text-[#00F0FF] hover:bg-[#00F0FF]/8 transition-colors disabled:opacity-30 disabled:hover:text-[#8892A4]"
    >
      {children}
    </button>
  );
}

/* ── 终端：后台任务列表 + 输出快照 ── */

function TermSection() {
  const [tasks, setTasks] = useState<Awaited<ReturnType<typeof fetchBgTasks>> | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [out, setOut] = useState<{ command?: string; output?: string; done?: boolean; code?: number | null } | null>(null);
  const outRef = useRef<HTMLPreElement>(null);

  const load = useCallback(() => void fetchBgTasks().then(setTasks), []);
  useEffect(load, [load]);

  // 查看输出时每 2 秒刷新快照，自动吸底
  useEffect(() => {
    if (!sel) return;
    let alive = true;
    const tick = () =>
      void fetchBgOutput(sel).then((r) => {
        if (!alive) return;
        setOut(r.found ? r : { output: "（任务不存在）", done: true });
        requestAnimationFrame(() => {
          const el = outRef.current;
          if (el) el.scrollTop = el.scrollHeight;
        });
      });
    tick();
    const t = setInterval(tick, 2000);
    return () => { alive = false; clearInterval(t); };
  }, [sel]);

  if (sel) {
    return (
      <div className="h-full flex flex-col">
        <div className="shrink-0 flex items-center gap-2 px-2.5 py-2 border-b border-[#00F0FF]/8">
          <button onClick={() => { setSel(null); setOut(null); load(); }} className="p-1 rounded text-[#8892A4] hover:text-[#00F0FF] transition-colors">
            <ArrowLeft size={13} />
          </button>
          <span className="font-mono text-[11.5px] text-[#C9D3E0] truncate flex-1">{out?.command ?? sel}</span>
          {out && !out.done && (
            <button
              onClick={() => void stopBgTask(sel).then(() => setSel(null))}
              title="停止"
              className="p-1.5 rounded text-[#FF4473] hover:bg-[#FF4473]/10 transition-colors"
            >
              <Square size={12} />
            </button>
          )}
        </div>
        <pre ref={outRef} className="flex-1 min-h-0 overflow-auto p-3 bg-[#060A12]/70 font-mono text-[11.5px] leading-relaxed text-[#C9D3E0] whitespace-pre-wrap">
          {out?.output ?? "加载中…"}
          {out?.done && <span className="text-[#5A6478]">{`\n（已结束，退出码 ${out.code ?? 0}）`}</span>}
        </pre>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="shrink-0 flex items-center justify-between px-2.5 py-1.5 border-b border-[#00F0FF]/8">
        <span className="text-[11px] text-[#5A6478]">后台任务（Agent 启动的长驻进程）</span>
        <button onClick={load} title="刷新" className="p-1 rounded text-[#5A6478] hover:text-[#00F0FF] transition-colors">
          <RefreshCw size={12} />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1">
        {tasks === null ? (
          <div className="p-3 text-[12px] text-[#5A6478]">加载中…</div>
        ) : tasks.length === 0 ? (
          <div className="p-3 text-[12px] text-[#5A6478]">暂无后台任务。让 Agent 用后台方式启动服务后会出现在这里。</div>
        ) : (
          tasks.map((t) => (
            <button
              key={t.id}
              onClick={() => setSel(t.id)}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg border border-[#00F0FF]/10 hover:border-[#00F0FF]/25 transition-colors text-left"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${t.done ? "" : "animate-pulse"}`}
                style={{ background: t.done ? "#5A6478" : "#00FF88", boxShadow: t.done ? "none" : "0 0 6px #00FF88" }}
              />
              <span className="flex-1 min-w-0 font-mono text-[12px] text-[#C9D3E0] truncate">{t.command}</span>
              <span className="shrink-0 text-[10.5px] text-[#5A6478] font-mono">
                {t.done ? `退出 ${t.code ?? 0}` : "运行中"}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

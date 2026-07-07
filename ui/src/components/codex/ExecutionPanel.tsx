// 右栏 Execution Panel（Spec v1 §3「Codex 灵魂」）：终端 / Agent 状态 / 文件·补丁 三个子页。
// 终端：▶ 运行（每项目记住命令）+ 后台进程实时输出 + 失败一键修复；
// 状态：Status 大字 + Plan 检查清单（[✔]/[⏳]/[ ]）；文件：左树选中文件预览 + 最近补丁 diff。
import { useEffect, useState } from "react";
import { Pencil, Play, RefreshCw } from "lucide-react";
import clsx from "clsx";
import { useStore } from "@/store";
import { sendPrompt } from "@/lib/agentBridge";
import { rawApi } from "@/hooks/useAgentStream";
import { looksLikeDiff } from "@/agent-ui/messageTypes";

interface BgProc { id: string; command: string; done: boolean; code: number | null }

export default function ExecutionPanel({ activeFile }: { activeFile: string }) {
  const [tab, setTab] = useState<"term" | "state" | "file">("term");
  const aiStatus = useStore((s) => s.aiStatus);
  const plan = useStore((s) => s.plan);
  const turns = useStore((s) => s.turns);

  /* ── 终端子页：进程列表 2s 轻轮询（后台任务实时输出） ── */
  const [procs, setProcs] = useState<BgProc[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [output, setOutput] = useState("");
  const [runCmd, setRunCmd] = useState("");
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const api = rawApi(); if (!api?.bgList) return;
      const list: BgProc[] = (await api.bgList()) || [];
      if (!alive) return;
      setProcs(list);
      if (openId) { const o = await api.bgOutput(openId); if (alive && o?.found) setOutput(o.output ?? ""); }
    };
    void tick();
    const t = setInterval(tick, 2000);
    void rawApi()?.getRunCmd?.().then((c: string) => alive && setRunCmd(c || ""));
    return () => { alive = false; clearInterval(t); };
  }, [openId]);

  const doRun = async () => {
    const api = rawApi();
    let cmd = runCmd;
    if (!cmd) { cmd = window.prompt("这个项目怎么跑起来？（如 npm run dev / npm test）") || ""; if (!cmd) return; setRunCmd(cmd); }
    await api?.runProject?.(cmd);
  };
  const doFix = async (p: BgProc) => {
    const o = await rawApi()?.bgOutput?.(p.id);
    const tail = String(o?.output || "").slice(-3000); // 只带尾部，避免撑爆上下文
    sendPrompt(`刚才运行 \`${p.command}\` 失败（退出码 ${p.code}）。请按 跑→修→重跑 循环修到通过，错误输出：\n\`\`\`\n${tail}\n\`\`\``);
  };

  /* ── 文件子页：选中文件预览 + 最近一次补丁 ── */
  const [fileText, setFileText] = useState("");
  useEffect(() => {
    if (!activeFile) return;
    setTab("file");
    void rawApi()?.readProjectFile?.(activeFile).then((r: { ok: boolean; content?: string; error?: string }) => {
      setFileText(r?.ok ? (r.content ?? "") : `（${r?.error || "读取失败"}）`);
    });
  }, [activeFile]);
  const lastDiff = [...turns].reverse().find((t) => t.kind === "tool" && t.output && looksLikeDiff(t.output));

  const Tab = ({ id, label }: { id: typeof tab; label: string }) => (
    <button onClick={() => setTab(id)}
      className={clsx("px-3 h-8 text-[11.5px] tracking-wide transition-colors border-b-2",
        tab === id ? "text-codex-ink border-codex-accent" : "text-codex-sub border-transparent hover:text-codex-ink")}>{label}</button>
  );

  return (
    <aside className="h-full flex flex-col bg-codex-panel/70 border-l border-white/[0.08]">
      <div className="flex items-center border-b border-white/[0.06]">
        <Tab id="term" label="终端" /><Tab id="state" label="状态" /><Tab id="file" label="文件·补丁" />
      </div>

      {tab === "term" && (
        <div className="flex-1 overflow-y-auto p-3 font-mono">
          {/* Run 工具条：一键跑项目，命令按项目记忆 */}
          <div className="flex items-center gap-2 pb-2.5 border-b border-white/[0.06] mb-2.5">
            <button onClick={doRun} className="flex items-center gap-1.5 text-[11.5px] text-emerald-300 border border-emerald-400/40 rounded-md px-3 py-1.5 hover:bg-emerald-500/10"><Play size={11} /> 运行</button>
            <span className="flex-1 truncate text-[11px] text-codex-dim">{runCmd || "未设置运行命令"}</span>
            <button onClick={() => { const c = window.prompt("运行命令", runCmd) || ""; if (c) { setRunCmd(c); void rawApi()?.runProject?.(c); } }}
              className="text-codex-dim hover:text-codex-ink" title="修改并运行"><Pencil size={12} /></button>
          </div>
          {procs.length === 0 && <div className="text-[11.5px] text-codex-dim leading-relaxed">暂无进程。点「运行」跑项目，或让 Agent 后台起服务。</div>}
          {procs.map((p) => (
            <div key={p.id} className="mb-1.5">
              <div onClick={() => setOpenId(openId === p.id ? null : p.id)}
                className="flex items-center gap-2 text-[11.5px] cursor-pointer hover:bg-white/[0.04] rounded px-1.5 py-1">
                <span className={clsx("w-1.5 h-1.5 rounded-full shrink-0", !p.done ? "bg-emerald-400 animate-pulse" : p.code === 0 ? "bg-[#4B5563]" : "bg-red-400")} />
                <span className="flex-1 truncate text-[#D1D5DB]">&gt; {p.command}</span>
                {p.done && p.code !== 0 && p.code != null && (
                  <button onClick={(e) => { e.stopPropagation(); void doFix(p); }}
                    className="text-[10.5px] text-amber-300 border border-amber-400/40 rounded px-1.5 py-[1px] hover:bg-amber-500/10">修复</button>
                )}
                {!p.done && <button onClick={(e) => { e.stopPropagation(); void rawApi()?.bgStop?.(p.id); }}
                  className="text-[10.5px] text-red-300 border border-red-400/40 rounded px-1.5 py-[1px] hover:bg-red-500/10">停止</button>}
              </div>
              {openId === p.id && <pre className="mt-1 text-[10.5px] text-codex-sub bg-codex-code border border-white/[0.06] rounded p-2 max-h-56 overflow-auto whitespace-pre-wrap">{output || "（暂无输出）"}</pre>}
            </div>
          ))}
        </div>
      )}

      {tab === "state" && (
        <div className="flex-1 overflow-y-auto p-4 font-mono">
          <div className="text-[11px] text-codex-sub tracking-wider mb-1">STATUS</div>
          <div className={clsx("text-[17px] mb-4", aiStatus === "idle" ? "text-codex-dim" : "text-codex-accent")}>{aiStatus.toUpperCase()}</div>
          <div className="text-[11px] text-codex-sub tracking-wider mb-1.5">PLAN</div>
          {plan.length === 0 && <div className="text-[11.5px] text-codex-dim">尚无计划。多步任务开始后这里逐项打勾。</div>}
          {plan.map((p) => (
            <div key={p.id} className="text-[12px] flex items-center gap-2 py-[2px]">
              <span className={p.status === "completed" ? "text-emerald-400" : p.status === "in_progress" ? "text-codex-accent" : "text-codex-mute"}>
                {p.status === "completed" ? "[✔]" : p.status === "in_progress" ? "[⏳]" : "[ ]"}
              </span>
              <span className={p.status === "completed" ? "text-codex-dim" : "text-[#D1D5DB]"}>{p.content}</span>
            </div>
          ))}
        </div>
      )}

      {tab === "file" && (
        <div className="flex-1 overflow-y-auto p-3 font-mono">
          {lastDiff && (
            <div className="mb-3">
              <div className="text-[11px] text-codex-sub tracking-wider mb-1 flex items-center gap-2">最近补丁 <RefreshCw size={10} className="opacity-50" /></div>
              <pre className="text-[10.5px] bg-codex-code border border-white/[0.06] rounded p-2 max-h-44 overflow-auto">
                {(lastDiff.output || "").split("\n").slice(0, 60).map((l, i) => (
                  <div key={i} className={clsx(l.startsWith("+") && "text-emerald-300", l.startsWith("-") && "text-red-300", l.startsWith("@@") && "text-codex-accent", "whitespace-pre")}>{l || " "}</div>
                ))}
              </pre>
            </div>
          )}
          <div className="text-[11px] text-codex-sub tracking-wider mb-1 truncate">{activeFile || "在左栏点一个文件预览"}</div>
          {activeFile && <pre className="text-[11px] text-[#C9D1D9] bg-codex-code border border-white/[0.06] rounded p-2.5 overflow-auto whitespace-pre">{fileText}</pre>}
        </div>
      )}
    </aside>
  );
}

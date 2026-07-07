// 中栏 AI Chat（Spec v1 §3 核心）：三种消息类型（text / code / diff）+ 流式光标 + 自动滚动
// + 每条 AI 消息的操作条 [Apply Patch][Run][Explain][Revert] + 审批卡 + 计划清单 + 工具行折叠。
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { Check, ChevronRight, Send, Square, X, Wrench } from "lucide-react";
import clsx from "clsx";
import { useStore } from "@/store";
import { sendPrompt, interruptRun, respondApproval } from "@/lib/agentBridge";
import { rawApi } from "@/hooks/useAgentStream";
import { MESSAGE_ACTIONS, looksLikeDiff } from "@/agent-ui/messageTypes";
import type { Turn } from "@/types";

/** markdown → 安全 HTML（代码块交给 <pre>，配 Spec 的 #0A0E14 代码底色） */
function md(text: string): string {
  return DOMPurify.sanitize(marked.parse(text, { async: false }) as string);
}

/** diff 文本 → 着色行（+绿 −红 @@蓝） */
function DiffView({ text }: { text: string }) {
  return (
    <pre className="text-[11.5px] leading-[1.55] font-mono bg-codex-code rounded-md border border-white/[0.06] p-2.5 overflow-x-auto">
      {text.split("\n").map((l, i) => (
        <div key={i} className={clsx(
          l.startsWith("+") && !l.startsWith("+++") && "text-emerald-300 bg-emerald-500/[0.08]",
          l.startsWith("-") && !l.startsWith("---") && "text-red-300 bg-red-500/[0.08]",
          l.startsWith("@@") && "text-codex-accent",
          "px-1 whitespace-pre")}>{l || " "}</div>
      ))}
    </pre>
  );
}

/** 工具执行行：一行摘要 + 点击展开输出（diff 输出走 DiffView） */
function ToolRow({ t }: { t: Turn }) {
  const [open, setOpen] = useState(false);
  const isDiff = !!t.output && looksLikeDiff(t.output);
  return (
    <div className="my-1">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-[11.5px] font-mono text-codex-sub hover:text-codex-ink">
        <ChevronRight size={11} className={clsx("transition-transform", open && "rotate-90")} />
        <Wrench size={11} />
        {t.name}
        {t.ok === true && <Check size={11} className="text-emerald-400" />}
        {t.ok === false && <X size={11} className="text-red-400" />}
      </button>
      {open && t.output && (isDiff ? <DiffView text={t.output} /> : (
        <pre className="mt-1 text-[11px] font-mono text-codex-sub bg-codex-code rounded-md border border-white/[0.06] p-2 max-h-48 overflow-auto whitespace-pre-wrap">{t.output}</pre>
      ))}
    </div>
  );
}

/** AI 消息操作条（Spec §3：每条 AI message 必须可操作） */
function ActionBar({ t }: { t: Turn }) {
  const onAct = (id: string) => {
    if (id === "revert") { // Revert 走确定性的本地撤销栈，不经模型
      void rawApi()?.undoChange?.().then((r: { msg?: string } | null) => {
        useStore.getState().addTurn({ id: `rv-${Date.now()}`, kind: "notice", text: "↩ " + ((r && r.msg) || "没有可撤销的改动"), timestamp: Date.now() });
      });
      return;
    }
    const act = MESSAGE_ACTIONS.find((a) => a.id === id);
    if (act?.prompt) sendPrompt(act.prompt(t.text || ""));
  };
  return (
    <div className="flex gap-1.5 mt-1.5">
      {MESSAGE_ACTIONS.map((a) => (
        <button key={a.id} disabled={!a.enabled(t)} onClick={() => onAct(a.id)}
          className={clsx("text-[10.5px] font-mono px-2 py-[3px] rounded border transition-colors",
            a.enabled(t)
              ? "border-white/[0.12] text-codex-sub hover:text-codex-ink hover:border-codex-accent/60 hover:bg-codex-accent/10"
              : "border-white/[0.05] text-codex-mute cursor-not-allowed")}>
          [{a.label}]
        </button>
      ))}
    </div>
  );
}

export default function ChatPanel() {
  const turns = useStore((s) => s.turns);
  const aiStatus = useStore((s) => s.aiStatus);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const running = aiStatus === "thinking" || aiStatus === "executing";

  // 自动滚动：新回合/流式增量时贴底（Spec：auto scroll）
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns]);

  const submit = () => {
    const t = input.trim();
    if (!t) return;
    if (sendPrompt(t)) setInput("");
  };

  return (
    <section className="h-full flex flex-col bg-codex-bg">
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4">
        {turns.length === 0 && (
          <div className="text-[12.5px] text-codex-dim mt-10 text-center leading-relaxed">Codex IDE 视图就绪。<br />左侧选文件、下方下指令，右侧看执行。</div>
        )}
        {turns.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
            {t.kind === "user" && (
              <div className="flex justify-end my-2.5"><div className="max-w-[72%] bg-codex-panel border border-white/[0.07] rounded-xl px-3.5 py-2 text-[13px] text-codex-ink whitespace-pre-wrap">{t.text}</div></div>
            )}
            {t.kind === "assistant" && (
              <div className="my-2.5 text-[13.5px] leading-relaxed text-[#D1D5DB] codex-md">
                <div dangerouslySetInnerHTML={{ __html: md(t.text || "") }} />
                {/* 流式打字光标（Spec：streaming typing effect） */}
                {t.streaming && <span className="inline-block w-[7px] h-[15px] bg-codex-accent align-text-bottom animate-pulse ml-0.5" />}
                {!t.streaming && (t.text || "").length > 0 && <ActionBar t={t} />}
              </div>
            )}
            {t.kind === "tool" && <ToolRow t={t} />}
            {t.kind === "plan" && t.todos && (
              <div className="my-2 border border-white/[0.08] rounded-lg bg-codex-panel/60 px-3 py-2">
                <div className="text-[11px] tracking-wider text-codex-sub mb-1">PLAN</div>
                {t.todos.map((p) => (
                  <div key={p.id} className="text-[12px] font-mono flex items-center gap-2 py-[1px]">
                    <span className={p.status === "completed" ? "text-emerald-400" : p.status === "in_progress" ? "text-codex-accent" : "text-codex-mute"}>
                      {p.status === "completed" ? "[✔]" : p.status === "in_progress" ? "[⏳]" : "[ ]"}
                    </span>
                    <span className={p.status === "completed" ? "text-codex-dim line-through" : "text-[#D1D5DB]"}>{p.content}</span>
                  </div>
                ))}
              </div>
            )}
            {t.kind === "approval" && t.approval && (
              <div className="my-2 border border-amber-400/30 rounded-lg bg-codex-panel px-3 py-2.5">
                <div className="text-[12.5px] text-codex-ink mb-1.5">⚠ {t.approval.title || "需要确认"}</div>
                <pre className="text-[11px] font-mono text-codex-sub bg-codex-code rounded p-2 max-h-36 overflow-auto whitespace-pre-wrap">{(t.approval.detail || "").slice(0, 1500)}</pre>
                {!t.resolved ? (
                  <div className="flex gap-2 justify-end mt-2">
                    <button onClick={() => respondApproval(t.id, t.approval!, false)} className="text-[11px] px-3 py-1 rounded border border-red-400/40 text-red-300 hover:bg-red-500/10">拒绝</button>
                    <button onClick={() => respondApproval(t.id, t.approval!, true)} className="text-[11px] px-3 py-1 rounded border border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/10">允许</button>
                  </div>
                ) : (
                  <div className="text-[11px] text-codex-dim mt-1.5 text-right">{t.resolved === "approved" ? "✓ 已允许" : "✕ 已拒绝"}</div>
                )}
              </div>
            )}
            {t.kind === "notice" && (
              <div className={clsx("my-1.5 text-center text-[11.5px]", t.error ? "text-red-300" : "text-codex-dim")}>{t.text}</div>
            )}
          </motion.div>
        ))}
      </div>
      {/* 输入区：多行自适应 + 聚焦白环 + 运行中变停止（Spec §3 输入框） */}
      <div className="px-4 pb-3.5 pt-1">
        <div className="flex items-end gap-2 bg-codex-panel border border-white/[0.1] rounded-xl px-3 py-2 focus-within:border-codex-accent/50 focus-within:shadow-[0_0_0_1px_rgba(79,140,255,0.25)] transition-all">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
            rows={Math.min(6, Math.max(1, input.split("\n").length))}
            placeholder="下指令…（Enter 发送，Shift+Enter 换行；运行中会自动排队）"
            className="flex-1 bg-transparent resize-none outline-none text-[13px] text-codex-ink placeholder-codex-mute leading-relaxed"
          />
          {running ? (
            <button onClick={() => interruptRun()} className="w-8 h-8 rounded-lg bg-red-500/15 text-red-300 flex items-center justify-center hover:bg-red-500/25" title="停止"><Square size={13} /></button>
          ) : (
            <button onClick={submit} className="w-8 h-8 rounded-lg bg-codex-accent text-white flex items-center justify-center hover:bg-[#6BA1FF] disabled:opacity-40" disabled={!input.trim()} title="发送"><Send size={13} /></button>
          )}
        </div>
      </div>
    </section>
  );
}

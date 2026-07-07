import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { TerminalSquare, Send, Square, ChevronRight } from "lucide-react";
import { useStore } from "@/store";
import { STATUS_META, fmtTokens, shortPath } from "@/lib/status";
import Panel from "@/components/Panel";
import type { PermMode } from "@/types";

interface ConsolePanelProps {
  onSend: (message: string) => void;
  onStop: () => void;
}

const PERM_OPTIONS: { id: PermMode; label: string; hint: string }[] = [
  { id: "ask", label: "监督", hint: "所有改动执行前确认" },
  { id: "autoedit", label: "半自动", hint: "编辑自动放行，命令仍确认" },
  { id: "full", label: "自主", hint: "全部自动放行" },
];

/** AI 交互控制台：会话信息 + 思考流 + 输出流 + 指令输入 */
export default function ConsolePanel({ onSend, onStop }: ConsolePanelProps) {
  const { aiStatus, outputText, session, metrics, permMode, setPermMode, runStartedAt } = useStore();
  const busy = aiStatus === "thinking" || aiStatus === "executing";
  const meta = STATUS_META[aiStatus];

  return (
    <Panel
      title="AI INTERACTION CONSOLE"
      icon={<TerminalSquare size={11} className="text-[#00F0FF]" />}
      right={
        <span className="font-mono text-[9px]" style={{ color: meta.color }}>
          ● {meta.zh}
        </span>
      }
      bodyClassName="p-0 flex min-h-0"
      className="flex-1 min-h-0"
    >
      {/* 会话信息栏 */}
      <div className="w-40 shrink-0 border-r border-[#00F0FF]/10 p-2.5 hidden lg:flex flex-col gap-2 font-mono">
        <div className="text-[8px] tracking-[0.2em] text-[#00F0FF]/60">SESSION INFO</div>
        <Info k="MODEL" v={session.model.length > 18 ? session.model.slice(0, 17) + "…" : session.model} />
        <Info k="PROJECT" v={shortPath(session.cwd)} />
        <Info k="MESSAGES" v={String(session.messages)} />
        <Info k="TOKENS" v={`${fmtTokens(metrics.tokensUsed)} / ${fmtTokens(metrics.tokensTotal)}`} />
        <RunDuration startedAt={runStartedAt} />

        {/* 权限模式 */}
        <div className="mt-auto">
          <div className="text-[8px] tracking-[0.2em] text-[#5A6478] mb-1">EXEC MODE</div>
          <div className="flex flex-col gap-1">
            {PERM_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                title={opt.hint}
                onClick={() => setPermMode(opt.id)}
                className={`text-left px-2 py-1 rounded-sm border text-[10px] transition-all ${
                  permMode === opt.id
                    ? "border-[#F59E0B]/50 text-[#F59E0B] bg-[#F59E0B]/10"
                    : "border-[#00F0FF]/10 text-[#5A6478] hover:text-[#8892A4]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 思考流 + 输出 + 输入 */}
      <div className="flex-1 min-w-0 flex flex-col p-2.5 gap-2">
        <ThinkingArea />
        {outputText && <OutputArea />}
        <ConsoleInput busy={busy} onSend={onSend} onStop={onStop} />
      </div>
    </Panel>
  );
}

/** 思考流：`>` 前缀逐段展示，运行时带光标并自动吸底 */
function ThinkingArea() {
  const { thinkingChunks, aiStatus } = useStore();
  const busy = aiStatus === "thinking" || aiStatus === "executing";
  const ref = useRef<HTMLDivElement>(null);
  const lastLen = thinkingChunks.length > 0 ? thinkingChunks[thinkingChunks.length - 1]!.text.length : 0;

  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thinkingChunks.length, lastLen]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center gap-2 mb-1.5 shrink-0">
        <span className="font-mono text-[8px] tracking-[0.25em] text-[#A855F7]/80">▸ THINKING STREAM</span>
        {aiStatus === "thinking" && (
          <span className="w-1.5 h-1.5 rounded-full bg-[#A855F7] animate-pulse-purple" />
        )}
      </div>
      <div
        ref={ref}
        className="flex-1 min-h-0 overflow-y-auto rounded-sm border border-[#00F0FF]/10 bg-[#060A12]/80 p-2.5 font-mono text-[11px] leading-relaxed"
      >
        {thinkingChunks.length === 0 ? (
          <span className="text-[#5A6478] italic">// 等待任务输入，推理流将在此展示...</span>
        ) : (
          thinkingChunks.map((c) => (
            <div key={c.id} className="flex gap-1.5 mb-1">
              <ChevronRight size={11} className={`mt-[3px] shrink-0 ${c.done ? "text-[#5A6478]" : "text-[#A855F7]"}`} />
              <span className={`whitespace-pre-wrap break-words min-w-0 ${c.done ? "text-[#8892A4]" : "text-[#C9B8E8]"}`}>
                {c.text}
                {!c.done && busy && <span className="animate-cursor" />}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** 输出流：最终回答 */
function OutputArea() {
  const { outputText } = useStore();
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="shrink-0 max-h-[38%] flex flex-col"
    >
      <div className="font-mono text-[8px] tracking-[0.25em] text-[#00FF88]/80 mb-1.5">▸ OUTPUT</div>
      <div className="overflow-y-auto rounded-sm border border-[#00FF88]/20 bg-[#00FF88]/[0.04] p-2.5 font-mono text-[11px] leading-relaxed text-[#D8E4DC] whitespace-pre-wrap">
        {outputText}
      </div>
    </motion.div>
  );
}

/** 指令输入：busy 时变为红色停止按钮 */
function ConsoleInput({ busy, onSend, onStop }: { busy: boolean; onSend: (m: string) => void; onStop: () => void }) {
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!busy) inputRef.current?.focus();
  }, [busy]);

  const send = () => {
    const t = input.trim();
    if (!t || busy) return;
    onSend(t);
    setInput("");
  };

  return (
    <div
      className={`shrink-0 flex items-center gap-2 px-2.5 py-2 rounded-sm border transition-all duration-500 ${
        busy
          ? "border-[#A855F7]/35 shadow-[0_0_14px_rgba(168,85,247,0.12)]"
          : "border-[#00F0FF]/20 shadow-[0_0_10px_rgba(0,240,255,0.06)]"
      } bg-[#060A12]/80`}
    >
      <span className={`font-mono text-xs ${busy ? "text-[#A855F7]" : "text-[#00F0FF]"}`}>❯</span>
      <input
        ref={inputRef}
        data-testid="console-input"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") send();
        }}
        disabled={busy}
        placeholder={busy ? "AI 正在处理，可点击右侧停止..." : "输入任务指令，Enter 发送..."}
        className="flex-1 bg-transparent font-mono text-xs text-[#E8ECF1] placeholder-[#5A6478] outline-none disabled:opacity-60"
        spellCheck={false}
      />
      {busy ? (
        <motion.button
          onClick={onStop}
          data-testid="console-stop"
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
          title="停止当前任务"
          className="p-1.5 rounded-sm text-[#FF4473] border border-[#FF4473]/40 hover:bg-[#FF4473]/10 animate-pulse-red"
        >
          <Square size={12} />
        </motion.button>
      ) : (
        <motion.button
          onClick={send}
          data-testid="console-send"
          disabled={!input.trim()}
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
          className={`p-1.5 rounded-sm transition-colors ${
            input.trim()
              ? "text-[#00F0FF] border border-[#00F0FF]/40 hover:bg-[#00F0FF]/10"
              : "text-[#5A6478] border border-transparent"
          }`}
        >
          <Send size={12} />
        </motion.button>
      )}
    </div>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div className="leading-tight">
      <div className="text-[8px] tracking-[0.15em] text-[#5A6478]">{k}</div>
      <div className="text-[10px] text-[#B8C4D4] truncate" title={v}>{v}</div>
    </div>
  );
}

/** 运行计时：任务进行中每秒刷新 */
function RunDuration({ startedAt }: { startedAt: number | null }) {
  const [, force] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => force((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  const secs = startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0;
  const mm = String(Math.floor(secs / 60)).padStart(2, "0");
  const ss = String(secs % 60).padStart(2, "0");
  return <Info k="DURATION" v={startedAt ? `${mm}:${ss}` : "—"} />;
}

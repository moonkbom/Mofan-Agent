import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Wrench,
  Check,
  X,
  Circle,
  LoaderCircle,
  CheckCircle2,
  ListChecks,
  ShieldAlert,
  ShieldCheck,
  ArrowDown,
  Pencil,
  FileText,
  TerminalSquare,
  Search,
  Globe,
  Bot,
  Brain,
  Info,
  Undo2,
  FileDiff,
  ChevronDown,
} from "lucide-react";
import { useStore } from "@/store";
import { respondApproval, undoLastChange } from "@/lib/agentBridge";
import Markdown from "@/components/chat/Markdown";
import type { ApprovalRequest, Turn } from "@/types";

/** 对话线程：按回合渲染 + 自动吸底 + 悬浮滚到底按钮 */
export default function Thread() {
  const turns = useStore((s) => s.turns);
  const aiStatus = useStore((s) => s.aiStatus);
  const busy = aiStatus === "thinking" || aiStatus === "executing";
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(true);

  // 用户手动上滚时暂停吸底
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  const scrollDown = () => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const lastText = turns.length ? (turns[turns.length - 1]!.text ?? "") : "";
  useEffect(() => {
    const el = scrollRef.current;
    if (el && pinned) el.scrollTop = el.scrollHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turns.length, lastText.length, busy]);

  const last = turns[turns.length - 1];
  const showThinking = busy && !(last && last.kind === "assistant" && last.streaming && (last.text ?? "").length > 0);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div ref={scrollRef} onScroll={onScroll} className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-[780px] mx-auto px-6 py-6 space-y-4">
          {turns.map((t) => (
            <TurnView key={t.id} turn={t} />
          ))}
          {showThinking && (
            <div className="flex items-center gap-2 py-1">
              <span className="text-[13px] thinking-shimmer">
                {aiStatus === "executing" ? "执行工具…" : "思考中…"}
              </span>
            </div>
          )}
          <div className="h-2" />
        </div>
      </div>

      {/* 悬浮滚到底（Codex 式圆形按钮） */}
      {!pinned && (
        <motion.button
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          onClick={scrollDown}
          title="滚到底部"
          className="absolute left-1/2 -translate-x-1/2 bottom-3 w-9 h-9 rounded-full border border-[#00F0FF]/25 bg-[#0D1322]/90 backdrop-blur-xl text-[#8892A4] hover:text-[#00F0FF] flex items-center justify-center shadow-[0_4px_16px_rgba(0,0,0,0.4)] transition-colors"
        >
          <ArrowDown size={15} />
        </motion.button>
      )}
    </div>
  );
}

function TurnView({ turn }: { turn: Turn }) {
  switch (turn.kind) {
    case "user":
      return (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#00F0FF]/8 border border-[#00F0FF]/15 px-4 py-2.5 text-[14px] leading-relaxed text-[#E8ECF1] whitespace-pre-wrap break-words">
            {turn.text}
          </div>
        </motion.div>
      );
    case "assistant":
      return (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <Markdown text={turn.text ?? ""} />
          {turn.streaming && <span className="animate-cursor" />}
        </motion.div>
      );
    case "tool":
      return <ToolTurn turn={turn} />;
    case "plan":
      return <PlanTurn turn={turn} />;
    case "approval":
      return <ApprovalTurn turn={turn} />;
    case "files":
      return <FilesTurn turn={turn} />;
    case "meta":
      // 处理时长等元信息：左对齐灰字（Codex「已处理 1m 27s」）
      return <div className="text-[12px] text-[#5A6478] pt-1 pb-2">{turn.text}</div>;
    case "notice":
      // 系统提示：居中 + 两侧横线（Codex 「你已达到使用上限」样式）
      return (
        <div className="flex items-center gap-3 py-1">
          <span className={`flex-1 h-px ${turn.error ? "bg-[#FF4473]/20" : "bg-[#00F0FF]/10"}`} />
          <span className={`flex items-center gap-1.5 text-[12px] shrink min-w-0 ${turn.error ? "text-[#FF4473]" : "text-[#5A6478]"}`}>
            <Info size={12} className="shrink-0" />
            <span className="truncate">{turn.text}</span>
          </span>
          <span className={`flex-1 h-px ${turn.error ? "bg-[#FF4473]/20" : "bg-[#00F0FF]/10"}`} />
        </div>
      );
    default:
      return null;
  }
}

/** 工具动作 → 中文标签与图标（Codex 式「✎ 已编辑 …」极简行） */
function toolMeta(turn: Turn): { icon: React.ElementType; doing: string; done: string; subject: string } {
  const name = turn.name ?? "";
  const a = turn.args ?? {};
  const str = (k: string) => (typeof a[k] === "string" ? (a[k] as string) : "");
  const path = str("filePath") || str("path");
  if (["writeFile", "editFile", "multiEdit", "applyPatch", "editNotebook"].includes(name))
    return { icon: Pencil, doing: "正在编辑", done: "已编辑", subject: path };
  if (name === "readFile") return { icon: FileText, doing: "正在读取", done: "已读取", subject: path };
  if (name === "executeCommand" || name === "bgStart")
    return { icon: TerminalSquare, doing: "正在执行", done: "已执行", subject: str("command") };
  if (["grep", "glob", "listFiles", "searchFiles"].includes(name))
    return { icon: Search, doing: "正在搜索", done: "已搜索", subject: str("pattern") || str("query") || path };
  if (name === "webSearch") return { icon: Globe, doing: "正在搜索网页", done: "已搜索网页", subject: str("query") };
  if (name === "webFetch") return { icon: Globe, doing: "正在抓取", done: "已抓取", subject: str("url") };
  if (name === "delegate" || name === "delegateMany")
    return { icon: Bot, doing: "正在分派子任务", done: "已分派子任务", subject: str("agent") || str("name") };
  if (name === "remember") return { icon: Brain, doing: "正在写入记忆", done: "已写入记忆", subject: "" };
  return { icon: Wrench, doing: `正在调用 ${name}`, done: `已调用 ${name}`, subject: "" };
}

/** 工具回合：无边框极简行（对标 Codex），点击展开输出 */
function ToolTurn({ turn }: { turn: Turn }) {
  const [open, setOpen] = useState(false);
  const running = turn.ok === undefined;
  const failed = turn.ok === false;
  const meta = toolMeta(turn);
  const Icon = meta.icon;
  const subject = meta.subject.length > 64 ? meta.subject.slice(0, 63) + "…" : meta.subject;

  return (
    <div className="-my-1">
      <button
        onClick={() => setOpen((v) => !v)}
        title={open ? "收起输出" : "查看输出"}
        className="group inline-flex items-center gap-1.5 py-0.5 max-w-full text-left"
      >
        {running ? (
          <LoaderCircle size={12} className="shrink-0 animate-spin text-[#4A7BFF]" />
        ) : (
          <Icon size={12} className={`shrink-0 ${failed ? "text-[#FF4473]" : "text-[#5A6478]"}`} />
        )}
        <span className={`text-[12.5px] shrink-0 ${running ? "thinking-shimmer" : failed ? "text-[#FF4473]" : "text-[#8892A4]"}`}>
          {running ? meta.doing : failed ? `${meta.done.replace("已", "")}失败` : meta.done}
        </span>
        {subject && (
          <span className="font-mono text-[11.5px] text-[#5A6478] truncate group-hover:text-[#8892A4] transition-colors">
            {subject}
          </span>
        )}
      </button>
      {open && !running && (
        <pre className="mt-0.5 mb-1 ml-5 rounded-lg border border-[#00F0FF]/10 bg-[#060A12]/80 p-3 font-mono text-[11.5px] leading-relaxed text-[#8892A4] whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
          {turn.output || "（无输出）"}
        </pre>
      )}
    </div>
  );
}

/** 文件改动汇总卡（对标 Codex「已编辑 N 个文件」）：+/-统计、撤销、审核 diff */
function FilesTurn({ turn }: { turn: Turn }) {
  const files = turn.files ?? [];
  const [showAll, setShowAll] = useState(false);
  const [review, setReview] = useState(false);
  const adds = files.reduce((n, f) => n + f.adds, 0);
  const dels = files.reduce((n, f) => n + f.dels, 0);
  const shown = showAll ? files : files.slice(0, 3);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-[#00F0FF]/12 bg-[#0D1322]/60"
    >
      {/* 头部 */}
      <div className="flex items-center gap-3 px-3.5 py-3">
        <span className="w-9 h-9 rounded-lg bg-[#00F0FF]/8 border border-[#00F0FF]/15 flex items-center justify-center shrink-0">
          <FileDiff size={16} className="text-[#00F0FF]/80" />
        </span>
        <div className="flex-1 min-w-0 leading-tight">
          <div className="text-[13.5px] font-medium text-[#E8ECF1]">已编辑 {files.length} 个文件</div>
          <div className="font-mono text-[12px] mt-0.5">
            <span className="text-[#00FF88]">+{adds}</span> <span className="text-[#FF4473]">-{dels}</span>
          </div>
        </div>
        <button
          onClick={() => void undoLastChange()}
          title="撤销最近一次文件改动"
          className="shrink-0 flex items-center gap-1 text-[12.5px] text-[#C9D3E0] hover:text-[#F59E0B] px-2 py-1.5 rounded-lg transition-colors"
        >
          撤销 <Undo2 size={12} />
        </button>
        <button
          onClick={() => setReview((v) => !v)}
          className={`shrink-0 h-8 px-3.5 rounded-full border text-[12.5px] transition-colors ${
            review ? "border-[#00F0FF]/50 text-[#00F0FF] bg-[#00F0FF]/8" : "border-[#00F0FF]/20 text-[#C9D3E0] hover:border-[#00F0FF]/40"
          }`}
        >
          审核
        </button>
      </div>

      {/* 文件列表 */}
      <div className="border-t border-[#00F0FF]/8">
        {shown.map((f) => {
          const slash = f.path.lastIndexOf("/");
          const dir = slash >= 0 ? f.path.slice(0, slash + 1) : "";
          const base = slash >= 0 ? f.path.slice(slash + 1) : f.path;
          return (
            <div key={f.path}>
              <div className="flex items-center gap-3 px-3.5 py-2">
                <span className="flex-1 min-w-0 font-mono text-[12.5px] truncate" title={f.path}>
                  <span className="text-[#5A6478]">{dir}</span>
                  <span className="text-[#E8ECF1]">{base}</span>
                </span>
                <span className="shrink-0 font-mono text-[12px]">
                  <span className="text-[#00FF88]">+{f.adds}</span> <span className="text-[#FF4473]">-{f.dels}</span>
                </span>
              </div>
              {review && f.diff && (
                <pre className="mx-3.5 mb-2 rounded-lg border border-[#00F0FF]/10 bg-[#060A12]/80 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words max-h-56 overflow-y-auto">
                  {f.diff.split("\n").map((line, i) => (
                    <div
                      key={i}
                      className={
                        line.startsWith("+") && !line.startsWith("+++") ? "text-[#00FF88]"
                        : line.startsWith("-") && !line.startsWith("---") ? "text-[#FF4473]"
                        : line.startsWith("@@") ? "text-[#00F0FF]"
                        : "text-[#8892A4]"
                      }
                    >
                      {line || " "}
                    </div>
                  ))}
                </pre>
              )}
            </div>
          );
        })}
        {files.length > 3 && (
          <button
            onClick={() => setShowAll((v) => !v)}
            className="w-full flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] text-[#8892A4] hover:text-[#C9D3E0] transition-colors"
          >
            {showAll ? "收起" : `再显示 ${files.length - 3} 个文件`}
            <ChevronDown size={12} className={`transition-transform ${showAll ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
    </motion.div>
  );
}

/** 计划回合：任务清单卡 */
function PlanTurn({ turn }: { turn: Turn }) {
  const todos = turn.todos ?? [];
  const done = todos.filter((t) => t.status === "completed").length;
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-[#A855F7]/20 bg-[#A855F7]/[0.04] px-3.5 py-3"
    >
      <div className="flex items-center gap-2 mb-2">
        <ListChecks size={13} className="text-[#A855F7]" />
        <span className="text-[12px] text-[#C9D3E0]">任务计划</span>
        <span className="ml-auto font-mono text-[11px] text-[#A855F7]">{done}/{todos.length}</span>
      </div>
      <div className="space-y-1.5">
        {todos.map((t) => (
          <div key={t.id} className="flex items-center gap-2 text-[13px]">
            {t.status === "completed" ? (
              <CheckCircle2 size={13} className="shrink-0 text-[#00FF88]" />
            ) : t.status === "in_progress" ? (
              <LoaderCircle size={13} className="shrink-0 text-[#4A7BFF] animate-spin" />
            ) : (
              <Circle size={13} className="shrink-0 text-[#5A6478]" />
            )}
            <span className={t.status === "completed" ? "text-[#5A6478] line-through" : "text-[#C9D3E0]"}>
              {t.content}
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

/** 生成「始终允许」规则（与桌面端 main.js 约定一致） */
function alwaysRuleFor(req: ApprovalRequest): { rule: string; label: string } | null {
  const t = req.tool || "";
  const sub = (req.subject || "").trim();
  if ((t === "executeCommand" || t === "bgStart") && sub) {
    const first = sub.split(/\s+/)[0];
    if (!first || /[*?:]/.test(first)) return null;
    return { rule: `${t}:${first} *`, label: `始终允许 ${first}` };
  }
  if (t === "executeCommand" || t === "bgStart") return null;
  if (!t) return null;
  return { rule: t, label: "始终允许此工具" };
}

/** 审批回合：内联授权卡（Codex 风格 · 警戒配色） */
function ApprovalTurn({ turn }: { turn: Turn }) {
  const req = turn.approval!;
  const rule = alwaysRuleFor(req);
  const resolved = turn.resolved;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className={`rounded-xl border px-3.5 py-3 ${
        resolved ? "border-[#00F0FF]/10 bg-[#0D1322]/50" : "border-[#FF4473]/30 bg-[#FF4473]/[0.05] shadow-[0_0_18px_rgba(255,68,115,0.08)]"
      }`}
    >
      <div className="flex items-center gap-2">
        <ShieldAlert size={14} className={resolved ? "text-[#5A6478]" : "text-[#FF4473] animate-critical"} />
        <span className="text-[13px] text-[#E8ECF1]">{req.title || "需要你的确认"}</span>
        <span className="ml-auto font-mono text-[11px] text-[#5A6478]">{req.tool}</span>
      </div>
      {req.detail && (
        <pre className="mt-2 rounded-lg border border-[#00F0FF]/10 bg-[#060A12]/90 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words max-h-72 overflow-y-auto">
          {req.detail.split("\n").map((line, i) => (
            <div
              key={i}
              className={
                line.startsWith("+") ? "text-[#00FF88]"
                : line.startsWith("-") ? "text-[#FF4473]"
                : line.startsWith("@@") ? "text-[#00F0FF]"
                : "text-[#8892A4]"
              }
            >
              {line || " "}
            </div>
          ))}
        </pre>
      )}
      <div className="mt-2.5 flex items-center gap-2">
        {resolved ? (
          <span className={`text-[12px] flex items-center gap-1.5 ${resolved === "approved" ? "text-[#00FF88]" : "text-[#FF4473]"}`}>
            {resolved === "approved" ? <Check size={13} /> : <X size={13} />}
            {resolved === "approved" ? "已允许" : "已拒绝"}
          </span>
        ) : (
          <>
            <button
              onClick={() => respondApproval(turn.id, req, true)}
              className="h-8 px-4 rounded-lg border border-[#00F0FF]/50 text-[#00F0FF] text-[12.5px] flex items-center gap-1.5 hover:bg-[#00F0FF]/10 transition-colors"
            >
              <Check size={13} /> 允许
            </button>
            <button
              onClick={() => respondApproval(turn.id, req, false)}
              className="h-8 px-4 rounded-lg border border-[#FF4473]/40 text-[#FF4473] text-[12.5px] flex items-center gap-1.5 hover:bg-[#FF4473]/10 transition-colors"
            >
              <X size={13} /> 拒绝
            </button>
            {rule && (
              <button
                onClick={() => respondApproval(turn.id, req, true, rule.rule)}
                title={`写入白名单：${rule.rule}`}
                className="h-8 px-3.5 rounded-lg border border-[#00FF88]/30 text-[#00FF88] text-[12.5px] flex items-center gap-1.5 hover:bg-[#00FF88]/10 transition-colors ml-auto"
              >
                <ShieldCheck size={13} /> {rule.label}
              </button>
            )}
          </>
        )}
      </div>
    </motion.div>
  );
}

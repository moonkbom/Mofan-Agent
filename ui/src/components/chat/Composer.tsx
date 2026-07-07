import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Plus, Sparkles, ChevronDown, ArrowUp, Square, ShieldCheck, ShieldHalf, TriangleAlert, Check, FileCode2, Unplug } from "lucide-react";
import { useStore } from "@/store";
import { chooseModel, optimizeText, persistPermMode, fetchFiles } from "@/lib/agentBridge";
import { baseName } from "@/lib/platform";
import type { PermMode } from "@/types";

const PERM_META: Record<PermMode, { label: string; icon: React.ElementType; color: string; hint: string }> = {
  ask: { label: "监督", icon: ShieldCheck, color: "#00F0FF", hint: "所有改动执行前需要确认" },
  autoedit: { label: "半自动", icon: ShieldHalf, color: "#F59E0B", hint: "编辑自动放行，命令仍需确认" },
  full: { label: "完全访问", icon: TriangleAlert, color: "#FF9F45", hint: "全部自动放行（谨慎使用）" },
};

interface ComposerProps {
  onSend: (text: string) => void;
  onStop: () => void;
  autoFocus?: boolean;
  /** dock = 对话中停靠（占位符为「要求后续变更」） */
  variant?: "home" | "dock";
}

/** Codex 式输入卡：横幅位 + 多行输入 + 权限/优化/模型/发送 + 项目上下文条 */
export default function Composer({ onSend, onStop, autoFocus, variant = "home" }: ComposerProps) {
  const aiStatus = useStore((s) => s.aiStatus);
  const permMode = useStore((s) => s.permMode);
  const models = useStore((s) => s.models);
  const model = useStore((s) => s.session.model);
  const connected = useStore((s) => s.session.connected);
  const cwd = useStore((s) => s.session.cwd);
  const setView = useStore((s) => s.setView);
  const busy = aiStatus === "thinking" || aiStatus === "executing";

  const [text, setText] = useState("");
  const [optimizing, setOptimizing] = useState(false);
  const [menu, setMenu] = useState<"perm" | "model" | null>(null);
  // @文件自动补全：光标前的 @token → 项目文件搜索
  const [mention, setMention] = useState<{ query: string; pos: number } | null>(null);
  const [mentionItems, setMentionItems] = useState<string[]>([]);
  const [mentionIdx, setMentionIdx] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!mention) {
      setMentionItems([]);
      return;
    }
    const t = setTimeout(() => {
      void fetchFiles(mention.query).then((files) => {
        setMentionItems(files.slice(0, 8));
        setMentionIdx(0);
      });
    }, 120);
    return () => clearTimeout(t);
  }, [mention]);

  const detectMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const m = before.match(/@([^\s@]*)$/);
    setMention(m ? { query: m[1] ?? "", pos: caret } : null);
  };

  const pickMention = (path: string) => {
    if (!mention) return;
    const before = text.slice(0, mention.pos).replace(/@[^\s@]*$/, `@${path} `);
    const next = before + text.slice(mention.pos);
    setText(next);
    setMention(null);
    requestAnimationFrame(() => {
      const ta = taRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(before.length, before.length);
      }
    });
  };

  useEffect(() => {
    if (autoFocus) taRef.current?.focus();
  }, [autoFocus]);

  // 自适应高度：先归零再测量，避免继承上一次的高度
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "0px";
    ta.style.height = Math.min(Math.max(ta.scrollHeight, 42), 200) + "px";
  }, [text]);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText("");
    setMenu(null);
    setMention(null);
  };

  const optimize = async () => {
    const t = text.trim();
    if (!t || optimizing) return;
    setOptimizing(true);
    try {
      setText(await optimizeText(t));
    } finally {
      setOptimizing(false);
      taRef.current?.focus();
    }
  };

  const perm = PERM_META[permMode];
  const PermIcon = perm.icon;

  return (
    <div className="relative">
      {/* 横幅位：未连接时提示（对应 Codex 的额度横幅位置） */}
      {!connected && (
        <div className="mb-2.5 rounded-2xl border border-[#FF9F45]/30 bg-[#FF9F45]/[0.06] px-4 py-3 flex items-center gap-3">
          <Unplug size={16} className="text-[#FF9F45] shrink-0" />
          <div className="flex-1 min-w-0 leading-snug">
            <div className="text-[13px] text-[#E8ECF1]">未连接模型服务</div>
            <div className="text-[12px] text-[#8892A4]">配置接口地址后即可开始对话。</div>
          </div>
          <button
            onClick={() => setView("settings", "connection")}
            className="shrink-0 h-8 px-3.5 rounded-full bg-[#E8ECF1] text-[#0B0F1A] text-[12.5px] font-medium hover:brightness-90 transition-all"
          >
            打开设置
          </button>
        </div>
      )}

      <div className="composer-shell rounded-2xl border border-[#00F0FF]/18 bg-[#0D1322]/85 backdrop-blur-xl shadow-[0_0_18px_rgba(0,240,255,0.05)]">
        {/* @文件补全下拉 */}
        {mention && mentionItems.length > 0 && (
          <div className="absolute bottom-full left-3 mb-2 z-40 min-w-[300px] max-w-[420px] rounded-xl border border-[#00F0FF]/20 bg-[#0D1322]/95 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.5)] p-1.5">
            <div className="px-2 py-1 text-[10.5px] text-[#5A6478]">引用文件 · ↑↓ 选择 · Tab/Enter 补全</div>
            {mentionItems.map((f, i) => (
              <button
                key={f}
                onMouseDown={(e) => { e.preventDefault(); pickMention(f); }}
                onMouseEnter={() => setMentionIdx(i)}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg font-mono text-[12px] truncate transition-colors ${
                  i === mentionIdx ? "bg-[#00F0FF]/12 text-[#00F0FF]" : "text-[#C9D3E0]"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        )}

        <textarea
          ref={taRef}
          data-testid="composer-input"
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            detectMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onKeyDown={(e) => {
            if (mention && mentionItems.length > 0) {
              if (e.key === "ArrowDown") { e.preventDefault(); setMentionIdx((i) => (i + 1) % mentionItems.length); return; }
              if (e.key === "ArrowUp") { e.preventDefault(); setMentionIdx((i) => (i - 1 + mentionItems.length) % mentionItems.length); return; }
              if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); pickMention(mentionItems[mentionIdx]!); return; }
              if (e.key === "Escape") { e.preventDefault(); setMention(null); return; }
            }
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          onBlur={() => setTimeout(() => setMention(null), 150)}
          placeholder={variant === "dock" ? "要求后续变更" : "随心输入，@ 引用文件"}
          spellCheck={false}
          className="w-full bg-transparent resize-none outline-none px-4 pt-3.5 pb-1 text-[14px] leading-6 text-[#E8ECF1] placeholder-[#5A6478]"
        />

        {/* 工具条（对标 Codex：无边框按钮，右侧模型+发送） */}
        <div className="flex items-center gap-2.5 px-3.5 pb-2.5">
          <button
            title="引用文件：在输入框里用 @路径 引用项目文件"
            onClick={() => {
              setText((t) => (t.endsWith(" ") || t === "" ? t + "@" : t + " @"));
              taRef.current?.focus();
            }}
            className="shrink-0 text-[#8892A4] hover:text-[#00F0FF] transition-colors"
          >
            <Plus size={17} />
          </button>

          {/* 权限模式：纯彩色文字 + 图标 + 箭头 */}
          <button
            onClick={() => setMenu(menu === "perm" ? null : "perm")}
            title={perm.hint}
            style={{ color: perm.color }}
            className="shrink-0 flex items-center gap-1 text-[13px] hover:brightness-125 transition-all"
          >
            <PermIcon size={14} />
            {perm.label}
            <ChevronDown size={12} className="opacity-70" />
          </button>

          {/* 优化：图标按钮 */}
          <button
            onClick={() => void optimize()}
            title="把大白话优化成结构化提示词"
            disabled={!text.trim() || optimizing}
            className="shrink-0 text-[#A855F7]/80 hover:text-[#A855F7] transition-colors disabled:opacity-35"
          >
            <Sparkles size={15} className={optimizing ? "animate-spin" : ""} />
          </button>

          <div className="flex-1" />

          {/* 模型选择：灰字 + 箭头 */}
          <button
            onClick={() => setMenu(menu === "model" ? null : "model")}
            title={connected ? `切换模型（当前 ${model}）` : "未连接模型服务"}
            className="shrink-0 flex items-center gap-1 text-[#8892A4] hover:text-[#C9D3E0] transition-colors max-w-[200px]"
          >
            <span className="truncate font-mono text-[12.5px]">{shortModel(model)}</span>
            <ChevronDown size={12} className="opacity-70 shrink-0" />
          </button>

          {/* 发送 / 停止：圆形按钮 */}
          {busy ? (
            <motion.button
              data-testid="composer-stop"
              onClick={onStop}
              whileTap={{ scale: 0.9 }}
              title="停止当前任务"
              className="shrink-0 w-8 h-8 rounded-full bg-[#FF4473]/15 border border-[#FF4473]/50 text-[#FF4473] flex items-center justify-center animate-pulse-red"
            >
              <Square size={12} fill="currentColor" />
            </motion.button>
          ) : (
            <motion.button
              data-testid="composer-send"
              onClick={send}
              disabled={!text.trim()}
              whileTap={{ scale: 0.9 }}
              title="发送"
              className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                text.trim()
                  ? "bg-[#00F0FF] text-[#06121a] shadow-[0_0_14px_rgba(0,240,255,0.45)]"
                  : "bg-[#1A2234]/80 text-[#5A6478]"
              }`}
            >
              <ArrowUp size={15} strokeWidth={2.5} />
            </motion.button>
          )}
        </div>

        {/* 项目上下文条（Codex：输入卡底部的 project chip） */}
        {cwd && cwd !== "~" && (
          <div className="border-t border-[#00F0FF]/8 px-3 py-1.5">
            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11.5px] text-[#8892A4] bg-[#00F0FF]/5" title={cwd}>
              <FileCode2 size={12} className="text-[#00F0FF]/70" />
              {baseName(cwd)}
            </span>
          </div>
        )}
      </div>

      {/* 弹出菜单 */}
      {menu === "perm" && (
        <Menu onClose={() => setMenu(null)}>
          {(Object.keys(PERM_META) as PermMode[]).map((m) => {
            const meta = PERM_META[m];
            const Icon = meta.icon;
            return (
              <MenuItem
                key={m}
                onClick={() => {
                  persistPermMode(m);
                  setMenu(null);
                }}
              >
                <Icon size={14} style={{ color: meta.color }} />
                <span className="flex-1">
                  <span className="text-[#E8ECF1]">{meta.label}</span>
                  <span className="block text-[11px] text-[#5A6478]">{meta.hint}</span>
                </span>
                {permMode === m && <Check size={13} className="text-[#00F0FF]" />}
              </MenuItem>
            );
          })}
        </Menu>
      )}
      {menu === "model" && (
        <Menu onClose={() => setMenu(null)} align="right">
          {(models.length ? models : [model]).map((m) => (
            <MenuItem
              key={m}
              onClick={() => {
                void chooseModel(m);
                setMenu(null);
              }}
            >
              <span className="flex-1 font-mono text-[12px] text-[#C9D3E0] truncate">{m}</span>
              {m === model && <Check size={13} className="text-[#00F0FF] shrink-0" />}
            </MenuItem>
          ))}
        </Menu>
      )}

      {/* 提示行 */}
      <div className="mt-2 text-center text-[11px] text-[#5A6478]">
        本地模型 · 数据不出机 · Enter 发送，Shift+Enter 换行
      </div>
    </div>
  );
}

/** 模型显示名缩短：本地模型名往往很长，取关键段 */
function shortModel(m: string): string {
  if (m.length <= 22) return m;
  return m.slice(0, 12) + "…" + m.slice(-8);
}

function Menu({ children, onClose, align }: { children: React.ReactNode; onClose: () => void; align?: "right" }) {
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className={`absolute bottom-full mb-2 z-40 min-w-[240px] max-w-[320px] rounded-xl border border-[#00F0FF]/20 bg-[#0D1322]/95 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.5)] p-1.5 ${align === "right" ? "right-0" : "left-2"}`}
      >
        {children}
      </motion.div>
    </>
  );
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-left hover:bg-[#00F0FF]/8 transition-colors"
    >
      {children}
    </button>
  );
}

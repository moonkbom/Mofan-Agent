import { motion, AnimatePresence } from "framer-motion";
import { ShieldAlert, Check, X, ShieldCheck } from "lucide-react";
import { useStore } from "@/store";
import { respondApprovalById } from "@/lib/agentBridge";
import type { ApprovalRequest } from "@/types";

/** 生成「始终允许」规则（与旧桌面界面 alwaysRuleFor 逻辑一致） */
function alwaysRuleFor(req: ApprovalRequest): { rule: string; label: string } | null {
  const t = req.tool || "";
  const sub = (req.subject || "").trim();
  if ((t === "executeCommand" || t === "bgStart") && sub) {
    const first = sub.split(/\s+/)[0];
    if (!first || /[*?:]/.test(first)) return null;
    return { rule: `${t}:${first} *`, label: `始终允许 ${first} 命令` };
  }
  if (t === "executeCommand" || t === "bgStart") return null;
  if (!t) return null;
  return { rule: t, label: "始终允许此工具" };
}

/** 执行确认弹窗：AI 请求写文件 / 执行命令时的授权卡（红色警戒样式） */
export default function ApprovalModal() {
  const { approval } = useStore();
  const rule = approval ? alwaysRuleFor(approval) : null;

  return (
    <AnimatePresence>
      {approval && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#05070D]/70 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.92, y: 16 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="hud-panel hud-panel--red w-[560px] max-w-[90vw] max-h-[76vh] flex flex-col"
          >
            <header className="hud-title !border-[#FF4473]/25" style={{ background: "linear-gradient(90deg, rgba(255,68,115,0.12), transparent 60%)" }}>
              <ShieldAlert size={12} className="text-[#FF4473] animate-critical" />
              <span className="text-[#FF9FB6]">AWAITING AUTHORIZATION</span>
              <span className="ml-auto font-mono text-[9px] text-[#FF4473]">{approval.tool}</span>
            </header>

            <div className="p-4 flex-1 min-h-0 flex flex-col gap-3">
              <div className="font-mono text-xs text-[#E8ECF1]">
                {approval.title || "AI 请求执行以下操作，需要你的确认："}
              </div>
              {approval.detail && (
                <pre className="flex-1 min-h-0 overflow-auto rounded-sm border border-[#FF4473]/15 bg-[#060A12]/90 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                  {approval.detail.split("\n").map((line, i) => (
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

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => respondApprovalById(approval.id, false)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-sm border border-[#FF4473]/50 text-[#FF4473] font-mono text-xs hover:bg-[#FF4473]/10 transition-colors"
                >
                  <X size={12} /> 拒绝
                </button>
                <button
                  onClick={() => respondApprovalById(approval.id, true)}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-sm border border-[#00F0FF]/50 text-[#00F0FF] font-mono text-xs hover:bg-[#00F0FF]/10 transition-colors animate-pulse-glow"
                >
                  <Check size={12} /> 允许本次
                </button>
                {rule && (
                  <button
                    onClick={() => respondApprovalById(approval.id, true, rule.rule)}
                    title={`写入白名单规则：${rule.rule}`}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-sm border border-[#00FF88]/40 text-[#00FF88] font-mono text-xs hover:bg-[#00FF88]/10 transition-colors ml-auto"
                  >
                    <ShieldCheck size={12} /> {rule.label}
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

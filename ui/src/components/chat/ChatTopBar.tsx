import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { PanelLeft, PanelRight, Activity, Undo2, MoreHorizontal, FileDown, Folder, TerminalSquare, Code2, MessageSquareText } from "lucide-react";
import { useStore } from "@/store";
import { STATUS_META } from "@/lib/status";
import { baseName, isMacDesktop } from "@/lib/platform";
import { fetchUndoCount, undoLastChange, exportConversationMd, openProjectIn } from "@/lib/agentBridge";

/** 细顶栏：侧栏开关 + 当前项目/对话标题 + 状态 + HUD 面板开关 */
export default function ChatTopBar() {
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const toggleSidebar = useStore((s) => s.toggleSidebar);
  const hudOpen = useStore((s) => s.hudOpen);
  const toggleHud = useStore((s) => s.toggleHud);
  const workOpen = useStore((s) => s.workOpen);
  const workTab = useStore((s) => s.workTab);
  const openWork = useStore((s) => s.openWork);
  const closeWork = useStore((s) => s.closeWork);
  const session = useStore((s) => s.session);
  const aiStatus = useStore((s) => s.aiStatus);
  const activeConv = useStore((s) => s.activeConv);
  const convs = useStore((s) => s.convs);

  const meta = STATUS_META[aiStatus];
  const convTitle = convs.find((c) => c.id === activeConv)?.title;
  const needPad = isMacDesktop() && !sidebarOpen;

  // 可撤销改动数：任务结束回到待命时刷新
  const [undoN, setUndoN] = useState(0);
  useEffect(() => {
    if (aiStatus === "idle") void fetchUndoCount().then(setUndoN);
  }, [aiStatus]);

  return (
    <header
      className={`h-11 shrink-0 flex items-center gap-2 px-2.5 border-b border-[#00F0FF]/8 ${needPad ? "pl-[84px]" : ""}`}
      style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
    >
      <IconBtn onClick={toggleSidebar} title="侧栏" active={false}>
        <PanelLeft size={15} />
      </IconBtn>

      {/* 标题区（Codex：会话图标 + 标题 + ⋯ 紧随其后） */}
      <div className="flex items-center gap-2 min-w-0 text-[13px]">
        {convTitle ? (
          <>
            <MessageSquareText size={14} className="text-[#8892A4] shrink-0" />
            <span className="text-[#E8ECF1] truncate">{convTitle}</span>
          </>
        ) : (
          <span className="text-[#8892A4] truncate">{baseName(session.cwd) || "未选择项目"}</span>
        )}
      </div>
      <MoreMenu />

      <div className="flex items-center gap-1.5 ml-1 shrink-0">
        <span
          className={`w-1.5 h-1.5 rounded-full ${aiStatus !== "idle" ? "animate-pulse" : ""}`}
          style={{ background: meta.color, boxShadow: `0 0 6px ${meta.color}` }}
        />
        <span className="text-[11px] font-mono" style={{ color: meta.color }}>
          {meta.zh}
        </span>
      </div>

      <div className="flex-1" />

      {undoN > 0 && (
        <button
          onClick={() => void undoLastChange().then(setUndoN)}
          title={`撤销 Agent 的上次文件改动（可撤销 ${undoN} 次）`}
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="relative w-8 h-8 rounded-lg flex items-center justify-center text-[#F59E0B] hover:bg-[#F59E0B]/10 transition-colors"
        >
          <Undo2 size={15} />
          <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-0.5 rounded-full bg-[#F59E0B] text-[#0B0F1A] text-[9px] font-bold flex items-center justify-center">
            {undoN > 9 ? "9+" : undoN}
          </span>
        </button>
      )}

      <IconBtn
        onClick={() => (workOpen ? closeWork() : openWork(workTab))}
        title="工作面板（文件 ⌘P / 浏览器 ⌘T / 终端）"
        active={workOpen}
      >
        <PanelRight size={15} />
      </IconBtn>
      <IconBtn onClick={toggleHud} title="系统面板（监控 / 工具 / 日志）" active={hudOpen}>
        <Activity size={15} />
      </IconBtn>
    </header>
  );
}

/** ⋯ 更多菜单：导出对话 / 在外部应用打开项目 */
function MoreMenu() {
  const [open, setOpen] = useState(false);
  const turns = useStore((s) => s.turns);

  const items: { icon: React.ElementType; label: string; onClick: () => void; disabled?: boolean }[] = [
    { icon: FileDown, label: "导出对话为 Markdown", onClick: () => void exportConversationMd(), disabled: turns.length === 0 },
    { icon: Folder, label: "在访达中打开项目", onClick: () => openProjectIn("finder") },
    { icon: TerminalSquare, label: "在终端中打开项目", onClick: () => openProjectIn("terminal") },
    { icon: Code2, label: "在 VS Code 中打开项目", onClick: () => openProjectIn("vscode") },
  ];

  return (
    <div className="relative" style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}>
      <IconBtn onClick={() => setOpen((v) => !v)} title="更多" active={open}>
        <MoreHorizontal size={15} />
      </IconBtn>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="absolute right-0 top-full mt-1.5 z-40 min-w-[230px] rounded-xl border border-[#00F0FF]/20 bg-[#0D1322]/95 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.5)] p-1.5"
            >
              {items.map(({ icon: Icon, label, onClick, disabled }) => (
                <button
                  key={label}
                  disabled={disabled}
                  onClick={() => { onClick(); setOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-[#C9D3E0] hover:bg-[#00F0FF]/8 transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  <Icon size={14} className="text-[#8892A4]" />
                  <span className="flex-1 text-left">{label}</span>
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function IconBtn({
  children,
  onClick,
  title,
  active,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  active: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
        active ? "text-[#00F0FF] bg-[#00F0FF]/10" : "text-[#8892A4] hover:text-[#C9D3E0] hover:bg-[#00F0FF]/5"
      }`}
    >
      {children}
    </button>
  );
}

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  SquarePen,
  Search,
  Clock3,
  AtSign,
  NotebookText,
  Trash2,
  Settings,
  Plus,
  User,
  Gauge,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  Pencil,
  GitFork,
} from "lucide-react";
import { useStore } from "@/store";
import { STATUS_META, fmtTokens } from "@/lib/status";
import { baseName, fmtRelTime, isMacDesktop } from "@/lib/platform";
import {
  newConversation,
  openConversation,
  removeSession,
  openProjectDir,
  pickFolder,
  renameConversation,
  forkConversation,
} from "@/lib/agentBridge";

/** 左侧栏（Codex 结构）：新对话/搜索/已安排/插件 · 项目+嵌套对话 · 底部账户行 */
export default function Sidebar() {
  const convs = useStore((s) => s.convs);
  const projects = useStore((s) => s.projects);
  const activeConv = useStore((s) => s.activeConv);
  const session = useStore((s) => s.session);
  const view = useStore((s) => s.view);
  const settingsPage = useStore((s) => s.settingsPage);
  const setView = useStore((s) => s.setView);

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  // 重命名：正在编辑的会话 id 与草稿标题
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);

  const shownConvs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return convs;
    return convs.filter((c) => c.title.toLowerCase().includes(q));
  }, [convs, query]);

  const goChat = () => setView("chat");

  return (
    <motion.aside
      initial={{ x: -30, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="w-[260px] shrink-0 h-full flex flex-col bg-[#0D1322]/85 backdrop-blur-xl border-r border-[#00F0FF]/10"
    >
      {/* macOS 红绿灯占位 + 历史箭头（对标 Codex 顶排）+ 拖拽区 */}
      <div
        className={`shrink-0 flex items-center justify-end gap-1 px-3 ${isMacDesktop() ? "h-11" : "h-9"}`}
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      >
        <button
          onClick={() => setView("chat")}
          disabled={view === "chat"}
          title="返回对话"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          className="p-1 rounded text-[#8892A4] hover:text-[#C9D3E0] disabled:opacity-30 transition-colors"
        >
          <ChevronLeft size={16} />
        </button>
        <button disabled title="前进" className="p-1 rounded text-[#8892A4] opacity-30">
          <ArrowRight size={14} />
        </button>
      </div>

      {/* 主导航 */}
      <div className="px-2 space-y-0.5">
        <NavBtn icon={<SquarePen size={15} />} label="新对话" onClick={() => { goChat(); void newConversation(); }} />
        <NavBtn icon={<Search size={15} />} label="搜索" onClick={() => setSearching((v) => !v)} active={searching} />
        <NavBtn icon={<Clock3 size={15} />} label="已安排" onClick={() => setView("scheduled")} active={view === "scheduled"} />
        <NavBtn
          icon={<AtSign size={15} />}
          label="插件"
          onClick={() => setView("settings", "mcp")}
          active={view === "settings" && (settingsPage === "mcp" || settingsPage === "skills")}
        />
      </div>

      {searching && (
        <div className="px-3 pt-2">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索对话…"
            className="w-full h-8 px-2.5 rounded-lg bg-[#060A12]/80 border border-[#00F0FF]/15 text-[13px] text-[#E8ECF1] placeholder-[#5A6478] outline-none focus:border-[#00F0FF]/40"
          />
        </div>
      )}

      {/* 项目 + 嵌套对话 */}
      <div className="mt-5 px-4 flex items-center justify-between">
        <span className="text-[11px] text-[#5A6478]">项目</span>
        <button
          onClick={() => void pickFolder()}
          title="打开文件夹"
          className="p-1 rounded text-[#5A6478] hover:text-[#00F0FF] hover:bg-[#00F0FF]/8 transition-colors"
        >
          <Plus size={13} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2 mt-1">
        {projects.length === 0 ? (
          <div className="px-2.5 py-1.5 text-[12px] text-[#5A6478]">选择一个文件夹开始</div>
        ) : (
          projects.slice(0, 6).map((dir) => {
            const active = session.cwd === dir;
            return (
              <div key={dir}>
                <NavBtn
                  icon={<NotebookText size={15} className={active ? "text-[#00F0FF]" : ""} />}
                  label={baseName(dir)}
                  title={dir}
                  active={active && view === "chat" && !activeConv}
                  onClick={() => { goChat(); void openProjectDir(dir); }}
                />
                {/* 当前项目的对话嵌套在项目下（带相对时间，纯缩进无竖线，对标 Codex） */}
                {active && (
                  <div className="ml-5 my-0.5 space-y-0.5">
                    {shownConvs.length === 0 ? (
                      <div className="px-2 py-1 text-[12px] text-[#5A6478]">{query ? "没有匹配的对话" : "暂无对话"}</div>
                    ) : (
                      shownConvs.map((c) => {
                        const on = c.id === activeConv && view === "chat";
                        if (editing?.id === c.id) {
                          const commit = () => {
                            if (editing.title.trim() && editing.title.trim() !== c.title) {
                              void renameConversation(c.id, editing.title);
                            }
                            setEditing(null);
                          };
                          return (
                            <input
                              key={c.id}
                              autoFocus
                              value={editing.title}
                              onChange={(e) => setEditing({ id: c.id, title: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commit();
                                if (e.key === "Escape") setEditing(null);
                              }}
                              onBlur={commit}
                              className="w-full h-7 px-2 rounded-lg bg-[#060A12]/90 border border-[#00F0FF]/40 text-[12.5px] text-[#E8ECF1] outline-none"
                            />
                          );
                        }
                        return (
                          <div
                            key={c.id}
                            className={`group relative flex items-center rounded-lg transition-colors ${
                              on ? "bg-[#00F0FF]/10" : "hover:bg-[#00F0FF]/5"
                            }`}
                          >
                            <button
                              onClick={() => { goChat(); void openConversation(c.id); }}
                              className={`flex-1 min-w-0 text-left px-2 py-[6px] text-[12.5px] truncate ${on ? "text-[#E8ECF1]" : "text-[#8892A4]"}`}
                              title={c.title}
                            >
                              {c.title}
                            </button>
                            <span className="shrink-0 pr-1.5 text-[10.5px] text-[#5A6478] group-hover:hidden">
                              {fmtRelTime(c.updatedAt)}
                            </span>
                            <span className="hidden group-hover:flex items-center shrink-0">
                              <button
                                onClick={() => setEditing({ id: c.id, title: c.title })}
                                title="重命名"
                                className="p-1 rounded text-[#5A6478] hover:text-[#00F0FF] transition-colors"
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                onClick={() => { goChat(); void forkConversation(c.id); }}
                                title="分叉：复制这段对话另开一条"
                                className="p-1 rounded text-[#5A6478] hover:text-[#A855F7] transition-colors"
                              >
                                <GitFork size={12} />
                              </button>
                              <button
                                onClick={() => void removeSession(c.id)}
                                title="删除对话"
                                className="p-1 mr-0.5 rounded text-[#5A6478] hover:text-[#FF4473] transition-colors"
                              >
                                <Trash2 size={12} />
                              </button>
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* 对话（无项目归属的聊天，对标 Codex 分区） */}
        <div className="mt-5 px-2 text-[11px] text-[#5A6478]">对话</div>
        <div className="px-2 py-1.5 text-[12px] text-[#5A6478]/70">暂无聊天</div>
      </div>

      {/* 底部账户行 + 弹出菜单 */}
      <AccountRow />
    </motion.aside>
  );
}

/** 账户行：点击弹出 个人资料/设置/剩余用量 菜单（Codex 式） */
function AccountRow() {
  const session = useStore((s) => s.session);
  const aiStatus = useStore((s) => s.aiStatus);
  const metrics = useStore((s) => s.metrics);
  const setView = useStore((s) => s.setView);
  const [open, setOpen] = useState(false);
  const meta = STATUS_META[aiStatus];
  const pct = Math.min(100, Math.round((metrics.tokensUsed / Math.max(1, metrics.tokensTotal)) * 100));

  return (
    <div className="relative shrink-0 border-t border-[#00F0FF]/10">
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              className="absolute bottom-full left-2 right-2 mb-2 z-40 rounded-xl border border-[#00F0FF]/20 bg-[#0D1322]/95 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.5)] p-1.5"
            >
              <div className="px-2.5 py-2 text-[12px] text-[#5A6478] border-b border-[#00F0FF]/10 mb-1 truncate">
                本地账户 · {session.connected ? "已连接" : "未连接"}
              </div>
              <MenuBtn icon={<User size={14} />} label="个人资料" hint="建设中" onClick={() => setOpen(false)} />
              <MenuBtn
                icon={<Settings size={14} />}
                label="设置"
                hint="⌘,"
                onClick={() => { setView("settings", "general"); setOpen(false); }}
              />
              <div className="px-2.5 py-2 flex items-center gap-2.5">
                <Gauge size={14} className="text-[#5A6478] shrink-0" />
                <span className="text-[13px] text-[#C9D3E0] flex-1">上下文用量</span>
                <span className="font-mono text-[11px]" style={{ color: pct > 80 ? "#FF4473" : "#00F0FF" }}>
                  {pct}% · {fmtTokens(metrics.tokensUsed)}
                </span>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2.5 px-4 py-3 hover:bg-[#00F0FF]/5 transition-colors text-left"
      >
        {/* 状态环头像 */}
        <span className="relative w-8 h-8 shrink-0 rounded-full flex items-center justify-center border" style={{ borderColor: `${meta.color}55`, background: `${meta.color}0d` }}>
          <span className="text-[11px] font-medium" style={{ color: meta.color }}>本</span>
          <span
            className={`absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0D1322] ${aiStatus !== "idle" ? "animate-pulse" : ""}`}
            style={{ background: meta.color }}
          />
        </span>
        <span className="min-w-0 leading-tight flex-1">
          <span className="block text-[13px] text-[#E8ECF1]">本地账户</span>
          <span className="block text-[11px] text-[#5A6478] truncate" title={session.model}>
            {session.connected ? "本地版" : "未连接"}
          </span>
        </span>
        <ChevronRight size={13} className={`text-[#5A6478] transition-transform ${open ? "-rotate-90" : ""}`} />
      </button>
    </div>
  );
}

function MenuBtn({ icon, label, hint, onClick }: { icon: React.ReactNode; label: string; hint?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] text-[#C9D3E0] hover:bg-[#00F0FF]/8 transition-colors"
    >
      <span className="text-[#8892A4]">{icon}</span>
      <span className="flex-1 text-left">{label}</span>
      {hint && <span className="text-[10.5px] text-[#5A6478]">{hint}</span>}
    </button>
  );
}

function NavBtn({
  icon,
  label,
  onClick,
  active,
  title,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`w-full flex items-center gap-2.5 px-2.5 py-[7px] rounded-lg text-[13px] transition-colors ${
        active ? "bg-[#00F0FF]/10 text-[#E8ECF1]" : "text-[#8892A4] hover:bg-[#00F0FF]/5 hover:text-[#C9D3E0]"
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="truncate flex-1 text-left">{label}</span>
    </button>
  );
}

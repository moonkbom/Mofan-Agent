// Top Bar（Spec v1 §4）：项目名 | Git 分支 | 运行状态 | Agent 模式。
// 视觉：#111827 玻璃面板、柔和下边框、低对比专业工具感。
import { useEffect, useState } from "react";
import { GitBranch, Folder, ArrowLeft } from "lucide-react";
import { useStore } from "@/store";
import { fetchGitStatus } from "@/lib/agentBridge";

export default function TopBar() {
  const session = useStore((s) => s.session);
  const aiStatus = useStore((s) => s.aiStatus);
  const permMode = useStore((s) => s.permMode);
  const [branch, setBranch] = useState<string>("");

  // Git 分支：进入时取一次，之后 20s 轻刷（对标 Codex 顶栏 branch 显示）
  useEffect(() => {
    let alive = true;
    const load = () => void fetchGitStatus().then((g) => { if (alive && g.ok) setBranch(g.branch); });
    load();
    const t = setInterval(load, 20000);
    return () => { alive = false; clearInterval(t); };
  }, [session.cwd]);

  const project = (session.cwd || "").split("/").filter(Boolean).pop() || "未选择项目";
  const running = aiStatus === "thinking" || aiStatus === "executing";

  return (
    <header className="h-10 flex items-center gap-3 px-3 bg-codex-panel/90 border-b border-white/[0.08] select-none">
      {/* 返回 HUD（hash 切换，无 Router） */}
      <button
        onClick={() => { window.location.hash = ""; }}
        className="flex items-center gap-1 text-[11px] text-codex-sub hover:text-codex-ink transition-colors"
        title="返回 HUD 视图"
      >
        <ArrowLeft size={12} /> HUD
      </button>
      <span className="w-px h-4 bg-white/[0.08]" />
      {/* 项目名 */}
      <span className="flex items-center gap-1.5 text-[12.5px] text-codex-ink">
        <Folder size={13} className="text-codex-sub" /> {project}
      </span>
      {/* Git 分支 */}
      {branch && (
        <span className="flex items-center gap-1 text-[12px] text-codex-sub">
          <GitBranch size={12} /> {branch}
        </span>
      )}
      <div className="flex-1" />
      {/* 运行状态：● RUNNING / IDLE（绿点脉冲 = 运行中） */}
      <span className="flex items-center gap-1.5 text-[11px] tracking-wide font-mono">
        <span className={running ? "w-2 h-2 rounded-full bg-emerald-400 animate-pulse" : "w-2 h-2 rounded-full bg-[#4B5563]"} />
        <span className={running ? "text-emerald-300" : "text-codex-sub"}>{running ? "RUNNING" : "IDLE"}</span>
      </span>
      {/* Agent 权限模式 */}
      <span className="text-[11px] font-mono text-codex-sub">
        Agent: <span className="text-codex-accent">{permMode === "full" ? "FULL" : permMode === "autoedit" ? "AUTO-EDIT" : "ASK"}</span>
      </span>
    </header>
  );
}

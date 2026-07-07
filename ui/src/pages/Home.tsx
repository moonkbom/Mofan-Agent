import { useEffect } from "react";
import { motion } from "framer-motion";
import { FolderTree, Bug, Hammer, Lightbulb } from "lucide-react";
import GridOverlay from "@/components/GridOverlay";
import ParticleCanvas from "@/components/ParticleCanvas";
import Sidebar from "@/components/chat/Sidebar";
import ChatTopBar from "@/components/chat/ChatTopBar";
import Thread from "@/components/chat/Thread";
import Composer from "@/components/chat/Composer";
import HudDrawer from "@/components/chat/HudDrawer";
import WorkPanel from "@/components/chat/WorkPanel";
import SettingsView from "@/components/chat/SettingsView";
import ScheduledView from "@/components/chat/ScheduledView";
import { useStore } from "@/store";
import { useAgent } from "@/hooks/useAgent";
import { useMetricsPulse } from "@/hooks/useMetricsPulse";
import { baseName } from "@/lib/platform";

const SUGGESTIONS = [
  { icon: FolderTree, color: "#00F0FF", label: "看看项目结构", desc: "了解各部分是干什么的", prompt: "看看这个项目的整体结构，给我讲讲各部分是干什么的" },
  { icon: Bug, color: "#FF4473", label: "帮我修一个 bug", desc: "描述问题，让 AI 定位修复", prompt: "帮我修一个 bug：" },
  { icon: Hammer, color: "#F59E0B", label: "写一个小工具", desc: "从零生成一个实用脚本", prompt: "帮我写一个小工具：" },
  { icon: Lightbulb, color: "#00FF88", label: "解释一段代码", desc: "用 @ 引用文件来提问", prompt: "解释一下这段代码：@" },
];

export default function Home() {
  const { run, stop } = useAgent();
  useMetricsPulse();
  const turns = useStore((s) => s.turns);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const hudOpen = useStore((s) => s.hudOpen);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const workOpen = useStore((s) => s.workOpen);
  const openWork = useStore((s) => s.openWork);
  const fx = useStore((s) => s.fx);

  // 快捷键：⌘, 设置 · ⌘P 文件 · ⌘T 浏览器
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key === ",") {
        e.preventDefault();
        setView("settings", "general");
      } else if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        setView("chat");
        openWork("files");
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        setView("chat");
        openWork("browser");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setView, openWork]);

  const empty = turns.length === 0;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0B0F1A] flex">
      {fx.grid && <GridOverlay />}

      {sidebarOpen && (
        <div className="relative z-10 h-full">
          <Sidebar />
        </div>
      )}

      <div className="relative z-10 flex-1 min-w-0 h-full flex flex-col">
        {view === "chat" && <ChatTopBar />}

        {view === "settings" ? (
          <SettingsView />
        ) : view === "scheduled" ? (
          <ScheduledView />
        ) : empty ? (
          <EmptyState onSend={run} onStop={stop} />
        ) : (
          <>
            <Thread />
            <div className="shrink-0 px-6 pb-4">
              <div className="max-w-[780px] mx-auto">
                <Composer onSend={run} onStop={stop} variant="dock" />
              </div>
            </div>
          </>
        )}
      </div>

      {workOpen && view === "chat" && (
        <div className="relative z-10 h-full">
          <WorkPanel />
        </div>
      )}
      {hudOpen && view === "chat" && (
        <div className="relative z-10 h-full">
          <HudDrawer />
        </div>
      )}
    </div>
  );
}

/** 空态：居中问候 + 输入卡 + 建议卡（Codex 式三列卡片） */
function EmptyState({ onSend, onStop }: { onSend: (t: string) => void; onStop: () => void }) {
  const cwd = useStore((s) => s.session.cwd);
  const project = baseName(cwd);

  const pick = (prompt: string) => {
    if (prompt.endsWith("：") || prompt.endsWith("@")) {
      const ta = document.querySelector<HTMLTextAreaElement>('[data-testid="composer-input"]');
      if (ta) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
        setter?.call(ta, prompt);
        ta.dispatchEvent(new Event("input", { bubbles: true }));
        ta.focus();
      }
    } else {
      onSend(prompt);
    }
  };

  const particles = useStore((s) => s.fx.particles);

  return (
    <div className="relative flex-1 min-h-0 flex flex-col items-center justify-center px-6 overflow-y-auto">
      {particles && <ParticleCanvas />}
      <div className="relative w-full max-w-[720px] py-8">
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="text-center text-[26px] font-medium text-[#E8ECF1] mb-7"
        >
          我们应该在{" "}
          <span className="text-[#00F0FF] text-glow-cyan">{project && project !== "~" ? project : "这个项目"}</span>{" "}
          中做些什么？
        </motion.h1>

        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.08 }}>
          <Composer onSend={onSend} onStop={onStop} autoFocus />
        </motion.div>

        {/* 建议卡：Codex 式（图标在上 + 标题 + 描述） */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.16 }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-7"
        >
          {SUGGESTIONS.map(({ icon: Icon, color, label, desc, prompt }) => (
            <button
              key={label}
              onClick={() => pick(prompt)}
              className="flex flex-col items-start gap-2 px-4 py-3.5 rounded-xl border border-[#00F0FF]/12 bg-[#0D1322]/60 hover:border-[#00F0FF]/35 hover:shadow-[0_0_16px_rgba(0,240,255,0.08)] transition-all text-left"
            >
              <Icon size={17} style={{ color }} />
              <span className="text-[13px] text-[#E8ECF1] font-medium">{label}</span>
              <span className="text-[11.5px] text-[#5A6478] leading-snug">{desc}</span>
            </button>
          ))}
        </motion.div>
      </div>
    </div>
  );
}

// Codex IDE 页面（Codex UI Design Spec v1 §1 总体布局，1:1）：
// TopBar / FileExplorer / ChatPanel / ExecutionPanel / StatusBar 五区网格。
// 视觉基调：#0B0F17 主底、#111827 玻璃面板、rgba(255,255,255,.08) 柔边、#4F8CFF 点缀、无重阴影。
import { motion } from "framer-motion";
import { useState } from "react";
import TopBar from "@/components/codex/TopBar";
import StatusBar from "@/components/codex/StatusBar";
import FileExplorer from "@/components/codex/FileExplorer";
import ChatPanel from "@/components/codex/ChatPanel";
import ExecutionPanel from "@/components/codex/ExecutionPanel";
import { useAgentStream } from "@/hooks/useAgentStream";

export default function CodexIDE() {
  useAgentStream(); // 初始化真实 Agent 数据流（事件桥）
  const [activeFile, setActiveFile] = useState("");

  return (
    <div className="h-screen w-screen flex flex-col bg-codex-bg text-codex-ink overflow-hidden">
      <TopBar />
      <div className="flex-1 grid grid-cols-[232px_minmax(0,1fr)_340px] min-h-0">
        {/* 左栏滑入（Spec §6 panel slide in） */}
        <motion.div initial={{ x: -16, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.22, ease: "easeOut" }} className="min-h-0">
          <FileExplorer activeFile={activeFile} onPick={setActiveFile} />
        </motion.div>
        <ChatPanel />
        {/* 右栏滑入 */}
        <motion.div initial={{ x: 16, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.22, ease: "easeOut" }} className="min-h-0">
          <ExecutionPanel activeFile={activeFile} />
        </motion.div>
      </div>
      <StatusBar />
    </div>
  );
}

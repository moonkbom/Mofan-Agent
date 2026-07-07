import { useEffect, useState } from "react";
import Home from "@/pages/Home";
import CodexIDE from "@/pages/CodexIDE";
import ErrorBoundary from "@/components/ErrorBoundary";

// 单页 HUD：不使用 Router，保证 Electron 以 file:// 直接加载也能工作。
// 视图切换用 hash：#codex 进入 Codex IDE 三栏视图（TopBar/文件树/聊天/执行面板/状态栏）。
const isCodexHash = () => window.location.hash.replace(/^#\/?/, "") === "codex";

export default function App() {
  const [codex, setCodex] = useState(isCodexHash());
  useEffect(() => {
    const onHash = () => setCodex(isCodexHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return <ErrorBoundary>{codex ? <CodexIDE /> : <Home />}</ErrorBoundary>;
}

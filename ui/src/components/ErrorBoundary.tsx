import { Component, type ReactNode } from "react";

interface State {
  error: Error | null;
}

/** 全局错误边界：渲染崩溃时显示错误详情而不是黑屏 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error("[ErrorBoundary]", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="w-screen h-screen bg-[#0B0F1A] flex items-center justify-center p-8">
        <div className="max-w-[560px] w-full rounded-2xl border border-[#FF4473]/30 bg-[#0D1322]/90 p-6">
          <div className="text-[15px] text-[#FF4473] mb-2">界面渲染出错了</div>
          <pre className="rounded-lg border border-[#00F0FF]/10 bg-[#060A12]/90 p-3 font-mono text-[11.5px] leading-relaxed text-[#8892A4] whitespace-pre-wrap max-h-60 overflow-auto">
            {String(this.state.error?.stack || this.state.error)}
          </pre>
          <div className="mt-4 flex items-center gap-2">
            <button
              onClick={() => window.location.reload()}
              className="h-9 px-4 rounded-lg bg-[#00F0FF] text-[#06121a] text-[13px] font-medium hover:brightness-110 transition-all"
            >
              重新载入
            </button>
            <span className="text-[12px] text-[#5A6478]">仍不行可在菜单「视图 → 切换界面」暂回经典界面，并把上面报错发给我</span>
          </div>
        </div>
      </div>
    );
  }
}

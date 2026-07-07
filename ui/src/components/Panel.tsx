import type { ReactNode } from "react";

interface PanelProps {
  title: string;
  icon?: ReactNode;
  right?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

/** 切角玻璃面板：所有 HUD 卡片的统一外壳（标题条 + 角标记 + 发光边框） */
export default function Panel({ title, icon, right, className, bodyClassName, children }: PanelProps) {
  return (
    <section className={`hud-panel flex flex-col min-h-0 ${className ?? ""}`}>
      <header className="hud-title">
        {icon ?? <span className="w-1.5 h-1.5 rounded-full bg-[#00F0FF]/60 shadow-[0_0_6px_#00F0FF]" />}
        <span className="truncate">{title}</span>
        {right && <span className="ml-auto flex items-center gap-2 shrink-0">{right}</span>}
      </header>
      <div className={`flex-1 min-h-0 relative ${bodyClassName ?? "p-2"}`}>{children}</div>
    </section>
  );
}

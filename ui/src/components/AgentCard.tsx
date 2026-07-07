import { Bot, FileCode2, TerminalSquare, Globe, Database, Wrench } from "lucide-react";
import { useStore } from "@/store";
import { STATUS_META } from "@/lib/status";
import Panel from "@/components/Panel";

const CAPABILITIES = [
  { icon: FileCode2, title: "文件读写" },
  { icon: TerminalSquare, title: "命令执行" },
  { icon: Globe, title: "联网搜索" },
  { icon: Database, title: "长期记忆" },
  { icon: Wrench, title: "MCP 工具" },
];

/** 当前 Agent 卡片：头像 + 状态 + 能力 + 工具成功率 */
export default function AgentCard() {
  const { aiStatus, toolCalls, session } = useStore();
  const meta = STATUS_META[aiStatus];

  const done = toolCalls.filter((c) => c.status === "success" || c.status === "error");
  const ok = toolCalls.filter((c) => c.status === "success").length;
  const perf = done.length === 0 ? 100 : Math.round((ok / done.length) * 1000) / 10;

  return (
    <Panel title="ACTIVE AGENT" icon={<Bot size={11} className="text-[#00F0FF]" />} bodyClassName="p-2.5" className="shrink-0">
      <div className="flex items-center gap-2.5">
        {/* 头像：六边形边框 + 状态色 */}
        <div className="relative w-11 h-11 shrink-0 flex items-center justify-center" style={{ color: meta.color }}>
          <svg viewBox="0 0 44 44" className="absolute inset-0 animate-spin-slower">
            <polygon
              points="22,2 39,12 39,32 22,42 5,32 5,12"
              fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.7"
              style={{ filter: "drop-shadow(0 0 4px currentColor)" }}
            />
          </svg>
          <Bot size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-display text-[11px] tracking-[0.15em] text-[#E8ECF1] truncate" title={session.model}>
            {session.model}
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <i className="w-1.5 h-1.5 rounded-full" style={{ background: meta.color, boxShadow: `0 0 6px ${meta.color}` }} />
            <span className="font-mono text-[9px]" style={{ color: meta.color }}>{meta.label}</span>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-mono text-[8px] tracking-[0.15em] text-[#5A6478]">PERF</div>
          <div className="font-display text-sm text-[#00FF88]" style={{ textShadow: "0 0 8px rgba(0,255,136,0.4)" }}>
            {perf}%
          </div>
        </div>
      </div>

      {/* 能力图标 */}
      <div className="flex items-center gap-1.5 mt-2.5 pt-2 border-t border-[#00F0FF]/10">
        <span className="font-mono text-[8px] tracking-[0.15em] text-[#5A6478] mr-auto">CAPABILITIES</span>
        {CAPABILITIES.map(({ icon: Icon, title }) => (
          <span
            key={title}
            title={title}
            className="w-6 h-6 rounded-sm border border-[#00F0FF]/15 bg-[#00F0FF]/5 flex items-center justify-center text-[#00F0FF]/70 hover-glow"
          >
            <Icon size={11} />
          </span>
        ))}
      </div>
    </Panel>
  );
}

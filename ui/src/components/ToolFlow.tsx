import { motion } from "framer-motion";
import { Workflow, User, Search, Boxes, Sparkles, MessageSquareText, Wrench } from "lucide-react";
import { useStore } from "@/store";
import Panel from "@/components/Panel";

type Stage = "request" | "analysis" | "tools" | "synthesis" | "response";

/** 工具执行流程：请求 → 意图分析 → 工具层 → 综合 → 回复，节点随执行阶段点亮 */
export default function ToolFlow() {
  const { aiStatus, toolCalls, outputText, thinkingChunks } = useStore();

  const stage: Stage =
    aiStatus === "executing"
      ? "tools"
      : aiStatus === "thinking"
        ? toolCalls.length > 0
          ? "synthesis"
          : thinkingChunks.length > 0
            ? "analysis"
            : "request"
        : outputText
          ? "response"
          : "request";

  const running = aiStatus === "thinking" || aiStatus === "executing";
  // 最近调用的工具（去重取后 3 个）
  const recent = [...new Map(toolCalls.map((c) => [c.name, c])).values()].slice(-3);

  return (
    <Panel
      title="TOOL EXECUTION"
      icon={<Workflow size={11} className="text-[#4A7BFF]" />}
      right={
        toolCalls.length > 0 ? (
          <span className="font-mono text-[9px] text-[#4A7BFF]">{toolCalls.length} CALLS</span>
        ) : undefined
      }
      bodyClassName="p-3 flex flex-col items-center justify-between overflow-hidden"
      className="w-60 shrink-0 hidden xl:flex"
    >
      <FlowNode icon={User} label="USER REQUEST" state={nodeState("request", stage, running)} />
      <Connector active={running} />
      <FlowNode icon={Search} label="INTENT ANALYSIS" state={nodeState("analysis", stage, running)} />
      <Connector active={running && (stage === "tools" || stage === "synthesis")} />

      {/* 工具层：最近使用的工具节点 */}
      <div className="w-full flex items-center justify-center gap-1.5">
        {recent.length === 0 ? (
          <FlowNode icon={Boxes} label="TOOL LAYER" state={nodeState("tools", stage, running)} small />
        ) : (
          recent.map((c) => (
            <FlowNode
              key={c.id}
              icon={Wrench}
              label={c.name.length > 9 ? c.name.slice(0, 8) + "…" : c.name}
              state={
                c.status === "running"
                  ? "active"
                  : c.status === "error"
                    ? "error"
                    : stage === "tools" || stage === "synthesis" || stage === "response"
                      ? "done"
                      : "pending"
              }
              small
            />
          ))
        )}
      </div>

      <Connector active={running && stage === "synthesis"} />
      <FlowNode icon={Sparkles} label="SYNTHESIS" state={nodeState("synthesis", stage, running)} />
      <Connector active={stage === "response" && running} />
      <FlowNode icon={MessageSquareText} label="RESPONSE" state={nodeState("response", stage, running)} />
    </Panel>
  );
}

const STAGE_ORDER: Stage[] = ["request", "analysis", "tools", "synthesis", "response"];

function nodeState(node: Stage, current: Stage, running: boolean): "pending" | "active" | "done" | "error" {
  const ni = STAGE_ORDER.indexOf(node);
  const ci = STAGE_ORDER.indexOf(current);
  if (ni < ci || (!running && current === "response" && ni <= ci)) return "done";
  if (ni === ci) return running ? "active" : "done";
  return "pending";
}

const NODE_STYLE = {
  pending: { border: "rgba(90,100,120,0.35)", color: "#5A6478", bg: "transparent", glow: "none" },
  active: { border: "#00F0FF", color: "#00F0FF", bg: "rgba(0,240,255,0.08)", glow: "0 0 14px rgba(0,240,255,0.35)" },
  done: { border: "rgba(0,255,136,0.5)", color: "#00FF88", bg: "rgba(0,255,136,0.05)", glow: "none" },
  error: { border: "#FF4473", color: "#FF4473", bg: "rgba(255,68,115,0.08)", glow: "0 0 14px rgba(255,68,115,0.35)" },
} as const;

function FlowNode({
  icon: Icon,
  label,
  state,
  small,
}: {
  icon: React.ElementType;
  label: string;
  state: keyof typeof NODE_STYLE;
  small?: boolean;
}) {
  const st = NODE_STYLE[state];
  return (
    <motion.div
      animate={state === "active" ? { boxShadow: [st.glow, "0 0 22px rgba(0,240,255,0.5)", st.glow] } : {}}
      transition={{ repeat: Infinity, duration: 1.6 }}
      className={`flex items-center gap-1.5 rounded-sm border font-mono tracking-wider shrink-0 ${
        small ? "px-1.5 py-1 text-[8px]" : "px-3 py-1.5 text-[9px] w-full justify-center"
      }`}
      style={{ borderColor: st.border, color: st.color, background: st.bg, boxShadow: st.glow }}
    >
      <Icon size={small ? 9 : 11} className={state === "active" ? "animate-status-glow" : ""} />
      <span className="truncate">{label}</span>
    </motion.div>
  );
}

/** 节点间连线：激活时虚线流动 */
function Connector({ active }: { active: boolean }) {
  return (
    <svg width="2" height="18" className="shrink-0">
      <line
        x1="1" y1="0" x2="1" y2="18"
        stroke={active ? "#00F0FF" : "rgba(90,100,120,0.35)"}
        strokeWidth="1.5"
        className={active ? "animate-dash-flow" : ""}
        style={active ? { filter: "drop-shadow(0 0 3px #00F0FF)" } : undefined}
      />
    </svg>
  );
}

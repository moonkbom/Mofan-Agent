import { useStore } from "@/store";
import { motion, AnimatePresence } from "framer-motion";
import { Wrench, CheckCircle2, XCircle, Loader2, Clock } from "lucide-react";

const statusIcons: Record<string, React.ElementType> = {
  pending: Clock,
  running: Loader2,
  success: CheckCircle2,
  error: XCircle,
};

const statusColors: Record<string, string> = {
  pending: "text-[#5A6478]",
  running: "text-[#4A7BFF]",
  success: "text-[#00FF88]",
  error: "text-[#FF4473]",
};

const statusBg: Record<string, string> = {
  pending: "bg-[#5A6478]/10 border-[#5A6478]/20",
  running: "bg-[#4A7BFF]/10 border-[#4A7BFF]/20",
  success: "bg-[#00FF88]/10 border-[#00FF88]/20",
  error: "bg-[#FF4473]/10 border-[#FF4473]/20",
};

export default function ToolCallPanel() {
  const { toolCalls } = useStore();

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.3 }}
      className="flex flex-col min-h-0 flex-1"
    >
      <div className="flex items-center gap-2 mb-2 shrink-0">
        <Wrench size={12} className="text-[#4A7BFF]" />
        <span className="font-display text-[10px] tracking-wider text-[#8892A4]">
          工具调用
        </span>
        {toolCalls.length > 0 && (
          <span className="font-mono text-[10px] text-[#4A7BFF]">
            {toolCalls.length}
          </span>
        )}
      </div>
      <div className="glow-border rounded-lg bg-[#0B0F1A]/60 flex-1 min-h-[120px] overflow-y-auto">
        {toolCalls.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <span className="font-mono text-[10px] text-[#5A6478]">
              等待工具调用...
            </span>
          </div>
        ) : (
          <AnimatePresence>
            <div className="p-2 space-y-1.5">
              {toolCalls.map((call) => {
                const Icon = statusIcons[call.status] || Clock;
                return (
                  <motion.div
                    key={call.id}
                    initial={{ opacity: 0, x: 20, scale: 0.95 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    transition={{ duration: 0.3 }}
                    className={`rounded border px-2.5 py-2 ${statusBg[call.status]}`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Icon
                          size={12}
                          className={`shrink-0 ${statusColors[call.status]} ${
                            call.status === "running" ? "animate-spin" : ""
                          }`}
                        />
                        <span className="font-mono text-[11px] text-[#E8ECF1] truncate">
                          {call.name}
                        </span>
                      </div>
                      {call.duration !== undefined && (
                        <span className="font-mono text-[9px] text-[#5A6478] shrink-0 ml-2">
                          {call.duration}ms
                        </span>
                      )}
                    </div>
                    {/* 工具参数预览 */}
                    {call.args && Object.keys(call.args).length > 0 && (
                      <div className="mt-1 text-[9px] font-mono text-[#5A6478] truncate">
                        {Object.entries(call.args)
                          .slice(0, 2)
                          .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
                          .join(", ")}
                      </div>
                    )}
                    {/* 工具输出 */}
                    {call.output && call.status === "success" && (
                      <div className="mt-1 text-[9px] font-mono text-[#00FF88]/70 line-clamp-2">
                        {call.output}
                      </div>
                    )}
                    {call.output && call.status === "error" && (
                      <div className="mt-1 text-[9px] font-mono text-[#FF4473]/70 line-clamp-2">
                        {call.output}
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </AnimatePresence>
        )}
      </div>
    </motion.div>
  );
}
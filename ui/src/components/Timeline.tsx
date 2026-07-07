import { useStore } from "@/store";
import { motion, AnimatePresence } from "framer-motion";
import { GitBranch, Brain, Wrench, MessageSquare, AlertTriangle } from "lucide-react";

const typeConfig: Record<
  string,
  { icon: React.ElementType; color: string; lineColor: string }
> = {
  thinking: {
    icon: Brain,
    color: "text-[#A855F7]",
    lineColor: "border-[#A855F7]/30",
  },
  tool_call: {
    icon: Wrench,
    color: "text-[#4A7BFF]",
    lineColor: "border-[#4A7BFF]/30",
  },
  output: {
    icon: MessageSquare,
    color: "text-[#00FF88]",
    lineColor: "border-[#00FF88]/30",
  },
  error: {
    icon: AlertTriangle,
    color: "text-[#FF4473]",
    lineColor: "border-[#FF4473]/30",
  },
};

export default function Timeline() {
  const { timeline } = useStore();

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.6 }}
      className="flex flex-col min-h-0 flex-1"
    >
      <div className="flex items-center gap-2 mb-2 shrink-0">
        <GitBranch size={12} className="text-[#00F0FF]" />
        <span className="font-display text-[10px] tracking-wider text-[#8892A4]">
          执行流程
        </span>
      </div>
      <div className="glow-border rounded-lg bg-[#0B0F1A]/60 flex-1 min-h-[120px] overflow-y-auto">
        {timeline.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <span className="font-mono text-[10px] text-[#5A6478]">
              等待执行...
            </span>
          </div>
        ) : (
          <div className="p-3">
            <AnimatePresence>
              {timeline.map((node, index) => {
                const config = typeConfig[node.type] || typeConfig.output;
                const Icon = config.icon;
                return (
                  <motion.div
                    key={node.id}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    transition={{ duration: 0.3 }}
                    className="relative flex gap-3"
                  >
                    {/* 时间线连接线 */}
                    <div className="flex flex-col items-center">
                      <div
                        className={`w-5 h-5 rounded-full border-2 ${config.lineColor} flex items-center justify-center bg-[#0B0F1A]`}
                      >
                        <Icon size={10} className={config.color} />
                      </div>
                      {index < timeline.length - 1 && (
                        <div className="w-px flex-1 min-h-[16px] bg-gradient-to-b from-[#00F0FF]/20 to-transparent" />
                      )}
                    </div>

                    {/* 内容 */}
                    <div className="pb-3 flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] text-[#E8ECF1] truncate">
                          {node.label}
                        </span>
                        <span className="font-mono text-[9px] text-[#5A6478] shrink-0 ml-2">
                          {new Date(node.timestamp).toLocaleTimeString(
                            "zh-CN",
                            { hour: "2-digit", minute: "2-digit", second: "2-digit" }
                          )}
                        </span>
                      </div>
                      {node.duration !== undefined && (
                        <span className="font-mono text-[9px] text-[#5A6478]">
                          耗时 {node.duration}ms
                        </span>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </motion.div>
  );
}
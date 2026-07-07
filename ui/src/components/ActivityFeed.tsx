import { motion, AnimatePresence } from "framer-motion";
import { History, Wrench, MessageSquareText, Info, AlertTriangle } from "lucide-react";
import { useStore } from "@/store";
import Panel from "@/components/Panel";

const KIND_META = {
  tool: { icon: Wrench, color: "#4A7BFF" },
  output: { icon: MessageSquareText, color: "#00FF88" },
  system: { icon: Info, color: "#00F0FF" },
  error: { icon: AlertTriangle, color: "#FF4473" },
} as const;

/** 最近活动：工具完成 / 任务完成 / 异常等事件的时间线摘要 */
export default function ActivityFeed() {
  const { activity } = useStore();

  return (
    <Panel
      title="RECENT ACTIVITY"
      icon={<History size={11} className="text-[#00FF88]" />}
      bodyClassName="p-1.5 overflow-y-auto"
      className="flex-1 min-h-0"
    >
      {activity.length === 0 ? (
        <div className="h-full flex items-center justify-center font-mono text-[10px] text-[#5A6478]">
          NO RECENT EVENTS
        </div>
      ) : (
        <AnimatePresence initial={false}>
          <div className="space-y-0.5">
            {activity.map((item) => {
              const meta = KIND_META[item.kind];
              const Icon = meta.icon;
              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex gap-2 px-1.5 py-1 rounded-sm hover:bg-[#00F0FF]/5 transition-colors"
                >
                  <span
                    className="w-5 h-5 rounded-sm border flex items-center justify-center shrink-0 mt-0.5"
                    style={{ borderColor: `${meta.color}33`, color: meta.color, background: `${meta.color}0d` }}
                  >
                    <Icon size={10} />
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[10px] text-[#C4CEDC] truncate">{item.title}</span>
                      <span className="font-mono text-[8px] text-[#5A6478] shrink-0 tabular-nums">
                        {new Date(item.timestamp).toLocaleTimeString("zh-CN", { hour12: false })}
                      </span>
                    </div>
                    {item.detail && (
                      <div className="font-mono text-[9px] text-[#5A6478] truncate">{item.detail}</div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </AnimatePresence>
      )}
    </Panel>
  );
}

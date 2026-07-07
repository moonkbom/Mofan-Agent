import { motion, AnimatePresence } from "framer-motion";
import { ListChecks, Circle, LoaderCircle, CheckCircle2 } from "lucide-react";
import { useStore } from "@/store";
import Panel from "@/components/Panel";

const STATE = {
  pending: { icon: Circle, color: "#5A6478", bar: 0 },
  in_progress: { icon: LoaderCircle, color: "#4A7BFF", bar: 55 },
  completed: { icon: CheckCircle2, color: "#00FF88", bar: 100 },
} as const;

/** 任务队列：updatePlan 工具维护的待办清单实时投影 */
export default function TaskQueue() {
  const { plan } = useStore();
  const doneCount = plan.filter((p) => p.status === "completed").length;

  return (
    <Panel
      title="TASK QUEUE"
      icon={<ListChecks size={11} className="text-[#A855F7]" />}
      right={
        plan.length > 0 ? (
          <span className="font-mono text-[9px] text-[#A855F7]">{doneCount}/{plan.length}</span>
        ) : undefined
      }
      bodyClassName="p-1.5 overflow-y-auto"
      className="flex-1 min-h-0"
    >
      {plan.length === 0 ? (
        <div className="h-full flex items-center justify-center font-mono text-[10px] text-[#5A6478]">
          NO ACTIVE PLAN
        </div>
      ) : (
        <AnimatePresence>
          <div className="space-y-1">
            {plan.map((item) => {
              const st = STATE[item.status];
              const Icon = st.icon;
              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="rounded-sm border px-2 py-1.5"
                  style={{ borderColor: `${st.color}33`, background: `${st.color}0a` }}
                >
                  <div className="flex items-center gap-1.5">
                    <Icon
                      size={11}
                      style={{ color: st.color }}
                      className={item.status === "in_progress" ? "animate-spin shrink-0" : "shrink-0"}
                    />
                    <span
                      className={`font-mono text-[10px] leading-snug min-w-0 ${
                        item.status === "completed" ? "text-[#5A6478] line-through" : "text-[#C4CEDC]"
                      }`}
                    >
                      {item.content}
                    </span>
                  </div>
                  {/* 进度条 */}
                  <div className="h-[2px] mt-1.5 rounded-full bg-[#00F0FF]/8 overflow-hidden">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: st.color, boxShadow: `0 0 4px ${st.color}` }}
                      animate={{ width: `${st.bar}%` }}
                      transition={{ duration: 0.6, ease: "easeOut" }}
                    />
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

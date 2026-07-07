import { useStore } from "@/store";
import { motion, AnimatePresence } from "framer-motion";
import { ScrollText } from "lucide-react";
import { useRef, useEffect } from "react";

const levelColors: Record<string, string> = {
  info: "text-[#00F0FF]/70",
  warn: "text-[#F59E0B]/70",
  error: "text-[#FF4473]/70",
  debug: "text-[#5A6478]/70",
};

const levelLabels: Record<string, string> = {
  info: "INFO",
  warn: "WARN",
  error: "ERR",
  debug: "DBG",
};

export default function LogStream() {
  const { logs } = useStore();
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs.length]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 0.4 }}
      className="flex flex-col min-h-0 flex-1"
    >
      <div className="flex items-center gap-2 mb-2 shrink-0">
        <ScrollText size={12} className="text-[#A855F7]" />
        <span className="font-display text-[10px] tracking-wider text-[#8892A4]">
          系统日志
        </span>
        {logs.length > 0 && (
          <span className="font-mono text-[10px] text-[#A855F7]">
            {logs.length}
          </span>
        )}
      </div>
      <div className="glow-border rounded-lg bg-[#0B0F1A]/60 flex-1 min-h-[120px] overflow-hidden">
        <div
          ref={scrollRef}
          className="h-full overflow-y-auto p-2 font-mono text-[10px] leading-relaxed"
        >
          {logs.length === 0 ? (
            <div className="h-full flex items-center justify-center">
              <span className="text-[#5A6478]">等待日志...</span>
            </div>
          ) : (
            <AnimatePresence>
              {logs.map((log) => (
                <motion.div
                  key={log.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2 }}
                  className="flex gap-2 py-0.5"
                >
                  <span className="text-[#5A6478] shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString("zh-CN", {
                      hour12: false,
                    })}
                  </span>
                  <span className={`shrink-0 ${levelColors[log.level]}`}>
                    [{levelLabels[log.level]}]
                  </span>
                  <span className="text-[#8892A4] truncate">{log.message}</span>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>
      </div>
    </motion.div>
  );
}
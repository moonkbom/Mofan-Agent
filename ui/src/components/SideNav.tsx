import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Bot,
  Wrench,
  ListChecks,
  Database,
  ScrollText,
  Settings,
  Compass,
} from "lucide-react";
import { useStore } from "@/store";
import type { NavItem } from "@/types";
import Panel from "@/components/Panel";
import SystemMonitor from "@/components/SystemMonitor";

const NAV_ITEMS: { id: NavItem; icon: React.ElementType; label: string }[] = [
  { id: "dashboard", icon: LayoutDashboard, label: "DASHBOARD" },
  { id: "agents", icon: Bot, label: "AGENTS" },
  { id: "tools", icon: Wrench, label: "TOOLS" },
  { id: "tasks", icon: ListChecks, label: "TASKS" },
  { id: "memory", icon: Database, label: "MEMORY" },
  { id: "logs", icon: ScrollText, label: "LOGS" },
  { id: "settings", icon: Settings, label: "SETTINGS" },
];

export default function SideNav() {
  const { activeNav, setNav } = useStore();

  return (
    <motion.aside
      initial={{ x: -60, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.5, ease: "easeOut", delay: 0.1 }}
      className="w-52 shrink-0 flex flex-col gap-3 min-h-0"
    >
      <Panel
        title="MAIN NAVIGATION"
        icon={<Compass size={11} className="text-[#00F0FF]" />}
        bodyClassName="p-1.5"
        className="shrink-0"
      >
        <nav className="flex flex-col gap-0.5">
          {NAV_ITEMS.map(({ id, icon: Icon, label }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                onClick={() => setNav(id)}
                className={`relative flex items-center gap-2.5 px-2.5 py-[7px] rounded-sm font-display text-[10px] tracking-[0.18em] transition-all duration-200 group ${
                  active
                    ? "text-[#00F0FF] bg-[#00F0FF]/10"
                    : "text-[#5A6478] hover:text-[#9fb4c8] hover:bg-[#00F0FF]/5"
                }`}
              >
                {/* 激活指示条 */}
                {active && (
                  <motion.span
                    layoutId="nav-indicator"
                    className="absolute left-0 top-1 bottom-1 w-[2px] bg-[#00F0FF] shadow-[0_0_8px_#00F0FF]"
                  />
                )}
                <Icon size={13} className={active ? "text-glow-cyan" : ""} />
                <span>{label}</span>
                {active && <span className="ml-auto w-1 h-1 rounded-full bg-[#00F0FF] animate-pulse-glow" />}
              </button>
            );
          })}
        </nav>
      </Panel>

      <SystemMonitor />
    </motion.aside>
  );
}

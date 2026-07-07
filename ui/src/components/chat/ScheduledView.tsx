import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Clock3, Play, Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import {
  fetchScheduled,
  runScheduledTask,
  saveScheduledTask,
  deleteScheduledTask,
  type ScheduledTask,
  type ScheduleSpec,
} from "@/lib/agentBridge";

function schedDesc(s?: ScheduleSpec): string {
  if (!s) return "";
  if (s.type === "daily") return `每天 ${s.time ?? "09:00"}`;
  if (s.type === "interval") return `每隔 ${s.minutes ?? 60} 分钟`;
  return `一次 ${s.at ? new Date(s.at).toLocaleString("zh-CN", { hour12: false }) : ""}`;
}

const EMPTY_DRAFT: ScheduledTask = { prompt: "", schedule: { type: "daily", time: "09:00" }, enabled: true };

/** 已安排：定时任务的新建 / 编辑 / 删除 / 启停 / 立即运行 */
export default function ScheduledView() {
  const [list, setList] = useState<ScheduledTask[] | null>(null);
  const [running, setRunning] = useState<string | null>(null);
  const [draft, setDraft] = useState<ScheduledTask | null>(null);

  const load = useCallback(() => void fetchScheduled().then(setList), []);
  useEffect(load, [load]);

  const save = async () => {
    if (!draft || !draft.prompt.trim()) return;
    await saveScheduledTask(draft);
    setDraft(null);
    load();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex-1 min-h-0 overflow-y-auto"
    >
      <div className="max-w-[720px] mx-auto px-8 py-8">
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h1 className="text-[20px] font-medium text-[#E8ECF1] flex items-center gap-2.5">
              <Clock3 size={18} className="text-[#00F0FF]" /> 已安排
            </h1>
            <p className="mt-1 text-[13px] text-[#8892A4]">按计划自动运行的任务，结果会以通知提醒并存为会话。</p>
          </div>
          <button
            onClick={() => setDraft({ ...EMPTY_DRAFT })}
            className="shrink-0 h-9 px-4 rounded-lg bg-[#00F0FF] text-[#06121a] text-[13px] font-medium flex items-center gap-1.5 hover:brightness-110 transition-all"
          >
            <Plus size={14} /> 新建任务
          </button>
        </div>

        {/* 新建 / 编辑表单 */}
        {draft && (
          <div className="mb-5 rounded-xl border border-[#00F0FF]/25 bg-[#0D1322]/70 p-4 space-y-3.5">
            <div className="text-[13.5px] text-[#E8ECF1]">{draft.id ? "编辑任务" : "新建任务"}</div>
            <textarea
              value={draft.prompt}
              onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
              placeholder="要定时执行的指令，例如：检查项目里的 TODO 并汇总"
              rows={2}
              spellCheck={false}
              className="w-full rounded-lg border border-[#00F0FF]/15 bg-[#060A12]/80 p-3 text-[13px] text-[#E8ECF1] placeholder-[#5A6478] outline-none focus:border-[#00F0FF]/40 resize-y"
            />

            {/* 频率 */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-lg border border-[#00F0FF]/15 p-0.5">
                {([
                  ["daily", "每天"],
                  ["interval", "每隔"],
                  ["once", "一次"],
                ] as const).map(([t, label]) => (
                  <button
                    key={t}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        schedule:
                          t === "daily"
                            ? { type: "daily", time: draft.schedule.time ?? "09:00" }
                            : t === "interval"
                              ? { type: "interval", minutes: draft.schedule.minutes ?? 60 }
                              : { type: "once", at: draft.schedule.at ?? new Date(Date.now() + 3600e3).toISOString().slice(0, 16) },
                      })
                    }
                    className={`px-3.5 py-1.5 rounded-md text-[12.5px] transition-colors ${
                      draft.schedule.type === t ? "bg-[#00F0FF]/15 text-[#00F0FF]" : "text-[#8892A4] hover:text-[#C9D3E0]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {draft.schedule.type === "daily" && (
                <input
                  type="time"
                  value={draft.schedule.time ?? "09:00"}
                  onChange={(e) => setDraft({ ...draft, schedule: { type: "daily", time: e.target.value } })}
                  className="ipt !w-32 !h-8"
                />
              )}
              {draft.schedule.type === "interval" && (
                <span className="flex items-center gap-1.5 text-[12.5px] text-[#8892A4]">
                  <input
                    type="number"
                    min={1}
                    value={draft.schedule.minutes ?? 60}
                    onChange={(e) => setDraft({ ...draft, schedule: { type: "interval", minutes: parseInt(e.target.value, 10) || 60 } })}
                    className="ipt !w-20 !h-8 font-mono"
                  />
                  分钟
                </span>
              )}
              {draft.schedule.type === "once" && (
                <input
                  type="datetime-local"
                  value={(draft.schedule.at ?? "").slice(0, 16)}
                  onChange={(e) => setDraft({ ...draft, schedule: { type: "once", at: e.target.value } })}
                  className="ipt !w-52 !h-8"
                />
              )}
            </div>

            <div className="flex items-center gap-2">
              <button onClick={() => void save()} disabled={!draft.prompt.trim()} className="h-8 px-4 rounded-lg bg-[#00F0FF] text-[#06121a] text-[12.5px] font-medium hover:brightness-110 transition-all disabled:opacity-50">
                保存
              </button>
              <button onClick={() => setDraft(null)} className="h-8 px-3.5 rounded-lg text-[12.5px] text-[#8892A4] hover:bg-[#00F0FF]/5 transition-colors">
                取消
              </button>
            </div>
          </div>
        )}

        {list === null ? (
          <div className="text-[13px] text-[#5A6478]">加载中…</div>
        ) : list.length === 0 && !draft ? (
          <div className="rounded-xl border border-[#00F0FF]/12 bg-[#0D1322]/60 px-5 py-10 text-center text-[13px] text-[#5A6478]">
            还没有定时任务，点右上角「新建任务」创建一个
          </div>
        ) : (
          <div className="space-y-2.5">
            {list.map((t) => (
              <div key={t.id} className={`rounded-xl border px-4 py-3.5 flex items-center gap-3 transition-opacity ${t.enabled === false ? "border-[#00F0FF]/8 opacity-55" : "border-[#00F0FF]/12"} bg-[#0D1322]/60`}>
                {/* 启停开关 */}
                <button
                  onClick={() => { void saveScheduledTask({ ...t, enabled: t.enabled === false }).then(load); }}
                  title={t.enabled === false ? "点击启用" : "点击停用"}
                  className={`shrink-0 w-8 h-[18px] rounded-full border relative transition-colors ${
                    t.enabled !== false ? "bg-[#00F0FF]/25 border-[#00F0FF]/50" : "bg-transparent border-[#5A6478]/50"
                  }`}
                >
                  <span
                    className="absolute top-[2px] w-3 h-3 rounded-full transition-all"
                    style={{ left: t.enabled !== false ? "16px" : "2px", background: t.enabled !== false ? "#00F0FF" : "#5A6478" }}
                  />
                </button>

                <div className="flex-1 min-w-0">
                  <div className="text-[13.5px] text-[#E8ECF1] truncate">{t.prompt}</div>
                  <div className="mt-0.5 text-[12px] text-[#5A6478]">
                    {schedDesc(t.schedule)}
                    {t.lastResult ? ` · 上次：${t.lastResult.slice(0, 48)}` : ""}
                  </div>
                </div>

                <IconAct title="编辑" onClick={() => setDraft({ ...t })}><Pencil size={13} /></IconAct>
                <IconAct
                  title="立即运行"
                  onClick={() => {
                    setRunning(t.id!);
                    void runScheduledTask(t.id!).then(() => { setRunning(null); load(); });
                  }}
                >
                  {running === t.id ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                </IconAct>
                <IconAct title="删除" danger onClick={() => void deleteScheduledTask(t.id!).then(load)}><Trash2 size={13} /></IconAct>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}

function IconAct({ children, onClick, title, danger }: { children: React.ReactNode; onClick: () => void; title: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`shrink-0 p-2 rounded-lg transition-colors ${
        danger ? "text-[#5A6478] hover:text-[#FF4473] hover:bg-[#FF4473]/8" : "text-[#8892A4] hover:text-[#00F0FF] hover:bg-[#00F0FF]/8"
      }`}
    >
      {children}
    </button>
  );
}

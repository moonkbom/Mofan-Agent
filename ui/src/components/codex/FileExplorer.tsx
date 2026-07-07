// 左栏 File Explorer（Spec v1 §3）：VSCode 式文件树。
// 要求逐条落实：hover 高亮 / 文件图标 / 文件夹折叠动画（framer-motion）/ 选中文件左侧蓝色发光条。
import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight, FileText, Folder, FolderOpen, RefreshCw } from "lucide-react";
import { rawApi } from "@/hooks/useAgentStream";
import clsx from "clsx";

interface Node { name: string; path: string; children?: Node[] }

/** 把核心 listTree 的缩进文本解析为嵌套树（2 空格 = 一层，目录以 / 结尾） */
function parseTree(text: string): Node[] {
  const root: Node[] = [];
  const stack: Node[][] = [root];
  for (const line of text.split("\n")) {
    const m = line.match(/^(\s*)(.*)$/);
    if (!m || !m[2] || m[2].startsWith("…")) continue;
    const depth = Math.floor(m[1].length / 2);
    const isDir = m[2].endsWith("/");
    const name = isDir ? m[2].slice(0, -1) : m[2];
    stack.length = depth + 1; // 回退到当前层
    const parentPath = depth === 0 ? "" : pathOfLevel(stack, depth);
    const node: Node = { name, path: parentPath + name + (isDir ? "/" : ""), children: isDir ? [] : undefined };
    (stack[depth] ?? root).push(node);
    if (isDir && node.children) stack[depth + 1] = node.children;
  }
  return root;
}
function pathOfLevel(stack: Node[][], depth: number): string {
  // 当前层的父路径 = 上一层最后一个目录节点的 path
  const parentSiblings = stack[depth - 1];
  const last = parentSiblings && parentSiblings[parentSiblings.length - 1];
  return last ? last.path : "";
}

function Row({ node, depth, active, onPick }: { node: Node; depth: number; active: string; onPick: (p: string) => void }) {
  const [open, setOpen] = useState(depth === 0); // 第一层默认展开，子层折叠（VSCode 习惯）
  const isDir = !!node.children;
  const selected = active === node.path;
  return (
    <div>
      <div
        onClick={() => (isDir ? setOpen(!open) : onPick(node.path))}
        style={{ paddingLeft: 8 + depth * 14 }}
        className={clsx(
          "flex items-center gap-1.5 h-[24px] cursor-pointer text-[12.5px] transition-colors relative",
          "hover:bg-white/[0.05]", // hover 高亮
          selected ? "text-codex-ink bg-codex-accent/10" : "text-codex-sub",
        )}
      >
        {/* 选中文件：左侧蓝色发光条（active file glow line） */}
        {selected && <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-codex-accent shadow-[0_0_6px_#4F8CFF]" />}
        {isDir ? (
          <>
            <ChevronRight size={12} className={clsx("transition-transform", open && "rotate-90")} />
            {open ? <FolderOpen size={13} className="text-codex-accent/80" /> : <Folder size={13} className="text-codex-dim" />}
          </>
        ) : (
          <FileText size={13} className="ml-[14px] text-codex-dim" />
        )}
        <span className="truncate">{node.name}</span>
      </div>
      {/* 文件夹折叠动画：高度 + 透明度过渡 */}
      <AnimatePresence initial={false}>
        {isDir && open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="overflow-hidden"
          >
            {node.children!.map((c) => (
              <Row key={c.path} node={c} depth={depth + 1} active={active} onPick={onPick} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function FileExplorer({ activeFile, onPick }: { activeFile: string; onPick: (p: string) => void }) {
  const [treeText, setTreeText] = useState("");
  const load = () => void rawApi()?.listTree?.().then((t: string) => setTreeText(t || ""));
  useEffect(() => { load(); }, []);
  const nodes = useMemo(() => parseTree(treeText), [treeText]);

  return (
    <aside className="h-full flex flex-col bg-codex-panel/70 border-r border-white/[0.08]">
      <div className="h-8 flex items-center justify-between px-3 text-[11px] tracking-wider text-codex-sub border-b border-white/[0.06]">
        EXPLORER
        <button onClick={load} className="hover:text-codex-ink transition-colors" title="刷新文件树"><RefreshCw size={11} /></button>
      </div>
      <div className="flex-1 overflow-y-auto py-1">
        {nodes.length === 0 ? (
          <div className="px-3 py-6 text-[12px] text-codex-dim leading-relaxed">未读取到文件树。<br />在 HUD 视图选择项目后回来刷新。</div>
        ) : (
          nodes.map((n) => <Row key={n.path} node={n} depth={0} active={activeFile} onPick={onPick} />)
        )}
      </div>
    </aside>
  );
}

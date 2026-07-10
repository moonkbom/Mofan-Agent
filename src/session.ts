// 会话持久化：每个项目（工作目录）下可有多条命名会话，支持续接/分叉/搜索。
// 默认存于 ~/.agent/sessions/<cwd 哈希>/<会话 id>.json（可用 AGENT_SESSION_DIR 覆盖基目录）。

import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import * as crypto from "node:crypto";
import type { LLMContent } from "./llm.js";

function baseDir(): string {
  return process.env.AGENT_SESSION_DIR || path.join(os.homedir(), ".agent", "sessions");
}
function projectDir(cwd: string): string {
  const hash = crypto.createHash("sha1").update(cwd).digest("hex").slice(0, 16);
  return path.join(baseDir(), hash);
}
function sessionFile(cwd: string, id: string): string {
  return path.join(projectDir(cwd), `${id}.json`);
}

export interface SavedSession {
  id: string;
  cwd: string;
  title: string;
  updatedAt: string;
  history: LLMContent[];
  /** 被上下文压缩归档的早期原文（展示/存档用；恢复时不进 LLM 上下文）。 */
  archive?: LLMContent[];
}

export interface SessionMeta {
  id: string;
  title: string;
  updatedAt: string;
  count: number;
}

/** 生成一个新的会话 id。 */
export function newSessionId(): string {
  return `${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** 从历史里推导一个标题（首条用户消息前若干字）。 */
function deriveTitle(history: LLMContent[]): string {
  const first = history.find(
    (c) => c.role === "user" && (c.parts ?? []).some((p) => typeof p.text === "string"),
  );
  const text =
    first?.parts?.map((p) => (typeof p.text === "string" ? p.text : "")).join("") ?? "";
  return text.replace(/\s+/g, " ").trim().slice(0, 40) || "会话";
}

/** 保存/更新一条会话；空历史不写。未给 title/archive 时沿用旧值（archive 绝不因一次未传而丢）。 */
export async function saveSession(
  cwd: string,
  id: string,
  history: LLMContent[],
  title?: string,
  archive?: LLMContent[],
): Promise<void> {
  if (history.length === 0) return;
  const dir = projectDir(cwd);
  await fs.mkdir(dir, { recursive: true });
  let finalTitle = title;
  let finalArchive = archive;
  if (!finalTitle || finalArchive === undefined) {
    try {
      const prev = JSON.parse(await fs.readFile(sessionFile(cwd, id), "utf-8")) as SavedSession;
      if (!finalTitle) finalTitle = prev.title;
      if (finalArchive === undefined) finalArchive = prev.archive;
    } catch {
      /* 无旧文件 */
    }
  }
  if (!finalTitle) finalTitle = deriveTitle(history);
  const data: SavedSession = {
    id, cwd, title: finalTitle, updatedAt: new Date().toISOString(), history,
    ...(finalArchive && finalArchive.length > 0 ? { archive: finalArchive } : {}),
  };
  await fs.writeFile(sessionFile(cwd, id), JSON.stringify(data), "utf-8");
}

/** 重命名会话（改标题，历史不变）。成功返回 true。 */
export async function renameSession(cwd: string, id: string, title: string): Promise<boolean> {
  const t = title.trim();
  if (!t) return false;
  try {
    const data = JSON.parse(await fs.readFile(sessionFile(cwd, id), "utf-8")) as SavedSession;
    data.title = t.slice(0, 80);
    await fs.writeFile(sessionFile(cwd, id), JSON.stringify(data), "utf-8");
    return true;
  } catch {
    return false;
  }
}

/** 删除会话文件。成功（或本就不存在）返回 true。 */
export async function deleteSession(cwd: string, id: string): Promise<boolean> {
  try {
    await fs.unlink(sessionFile(cwd, id));
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === "ENOENT";
  }
}

/** 删除一个项目的全部会话（整个项目目录），供删除项目时联动清理。 */
export async function deleteProjectSessions(cwd: string): Promise<boolean> {
  try {
    await fs.rm(projectDir(cwd), { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

/** 读取指定会话；不存在返回 null。 */
export async function loadSession(cwd: string, id: string): Promise<SavedSession | null> {
  try {
    const data = JSON.parse(await fs.readFile(sessionFile(cwd, id), "utf-8")) as SavedSession;
    if (Array.isArray(data.history) && data.history.length > 0) return data;
    return null;
  } catch {
    return null;
  }
}

/** 列出本项目的会话（按更新时间倒序）。 */
export async function listSessions(cwd: string): Promise<SessionMeta[]> {
  let files: string[];
  try {
    files = await fs.readdir(projectDir(cwd));
  } catch {
    return [];
  }
  const metas: SessionMeta[] = [];
  for (const f of files) {
    if (!f.endsWith(".json")) continue;
    try {
      const d = JSON.parse(await fs.readFile(path.join(projectDir(cwd), f), "utf-8")) as SavedSession;
      metas.push({
        id: d.id,
        title: d.title || d.id,
        updatedAt: d.updatedAt || "",
        count: Array.isArray(d.history) ? d.history.length : 0,
      });
    } catch {
      /* 跳过坏文件 */
    }
  }
  return metas.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** 本项目最近一次会话。 */
export async function latestSession(cwd: string): Promise<SavedSession | null> {
  const metas = await listSessions(cwd);
  const first = metas[0];
  return first ? loadSession(cwd, first.id) : null;
}

/** 在本项目会话里搜索文本，返回命中的会话与片段。 */
// 搜索索引：按项目缓存每个会话的 (mtime, 标题, 纯文本正文)。查询时只重读有变化的文件，
// 会话多了也不会每敲一次键就全量读盘；纯文本 blob 也让搜索摘要不再带 JSON 噪音。
interface SearchIndexEntry {
  mtime: number;
  title: string;
  blob: string;
}
const searchIndex = new Map<string, Map<string, SearchIndexEntry>>();

function historyBlob(history: LLMContent[]): string {
  const parts: string[] = [];
  for (const c of history) {
    for (const p of c.parts ?? []) if (typeof p.text === "string" && p.text) parts.push(p.text);
  }
  return parts.join("\n");
}

export async function searchSessions(
  cwd: string,
  query: string,
): Promise<Array<{ id: string; title: string; snippet: string }>> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const dir = projectDir(cwd);
  let files: string[] = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json"));
  } catch {
    return []; // 目录不存在 = 没有会话
  }
  let idx = searchIndex.get(dir);
  if (!idx) {
    idx = new Map();
    searchIndex.set(dir, idx);
  }
  const seen = new Set<string>();
  for (const f of files) {
    const id = f.slice(0, -5);
    seen.add(id);
    try {
      const st = await fs.stat(path.join(dir, f));
      const cached = idx.get(id);
      if (!cached || cached.mtime !== st.mtimeMs) {
        const s = JSON.parse(await fs.readFile(path.join(dir, f), "utf-8")) as SavedSession;
        idx.set(id, { mtime: st.mtimeMs, title: s.title || "对话", blob: historyBlob(s.history ?? []) });
      }
    } catch {
      idx.delete(id); // 读失败/损坏：从索引剔除，下次再试
    }
  }
  for (const k of [...idx.keys()]) if (!seen.has(k)) idx.delete(k); // 已删除的会话出索引

  const out: Array<{ id: string; title: string; snippet: string; mtime: number }> = [];
  for (const [id, e] of idx) {
    const hay = `${e.title}\n${e.blob}`;
    const pos = hay.toLowerCase().indexOf(q);
    if (pos >= 0) {
      const snippet = hay.slice(Math.max(0, pos - 30), pos + 60).replace(/\s+/g, " ").trim();
      out.push({ id, title: e.title, snippet, mtime: e.mtime });
    }
  }
  out.sort((a, b) => b.mtime - a.mtime); // 新的在前，与会话列表一致
  return out.map(({ id, title, snippet }) => ({ id, title, snippet }));
}

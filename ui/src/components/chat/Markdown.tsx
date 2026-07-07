import { useCallback, useMemo } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";

// 代码块渲染成 Codex 样式：语言头 + 复制按钮（点击事件用容器委托处理）
const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

marked.use({
  gfm: true,
  breaks: true,
  renderer: {
    code({ text, lang }: { text: string; lang?: string }) {
      const language = (lang || "").split(/\s+/)[0] || "code";
      return `<div class="codeblock"><div class="cb-head"><span>${escapeHtml(language)}</span><button class="cb-copy" type="button">复制</button></div><pre><code>${escapeHtml(text)}</code></pre></div>`;
    },
  },
});

/** assistant 消息的 Markdown 渲染（marked + DOMPurify 消毒 + 代码块复制） */
export default function Markdown({ text }: { text: string }) {
  const html = useMemo(() => {
    try {
      return DOMPurify.sanitize(marked.parse(text, { async: false }) as string);
    } catch {
      return DOMPurify.sanitize(text);
    }
  }, [text]);

  const onClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".cb-copy");
    if (!btn) return;
    const pre = btn.closest(".codeblock")?.querySelector("pre");
    if (!pre) return;
    void navigator.clipboard.writeText(pre.textContent ?? "").then(() => {
      const old = btn.textContent;
      btn.textContent = "已复制";
      setTimeout(() => { btn.textContent = old; }, 1200);
    });
  }, []);

  return <div className="md" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}

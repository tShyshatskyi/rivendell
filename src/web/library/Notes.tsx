// The tutor's lesson notes, written in simple Markdown: headings, bullet and numbered lists, paragraphs, **bold**
// and `code` (inline, through Rich). Enough for a summary; no HTML is ever injected.
import type { ReactNode } from "react";
import { Rich } from "../chat/Chat";

export function Notes({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) out.push(<p key={out.length}><Rich text={para.join(" ")} /></p>);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map((t, i) => (
      <li key={i}>
        <Rich text={t} />
      </li>
    ));
    out.push(list.ordered ? <ol key={out.length}>{items}</ol> : <ul key={out.length}>{items}</ul>);
    list = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const num = /^\d+[.)]\s+(.*)$/.exec(line);
    if (!line) {
      flushPara();
      flushList();
    } else if (h) {
      flushPara();
      flushList();
      out.push(h[1].length <= 2 ? <h4 key={out.length}><Rich text={h[2]} /></h4> : <h5 key={out.length}><Rich text={h[2]} /></h5>);
    } else if (bullet || num) {
      flushPara();
      const ordered = !!num;
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? num)![1]);
    } else if (list && /^\s{2,}/.test(raw)) {
      // a wrapped list item
      list.items[list.items.length - 1] += " " + line;
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return <div className="notes">{out}</div>;
}

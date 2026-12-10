import { Fragment, type ReactNode } from "react";
import { safeUrl } from "@/lib/blocks";

/**
 * Texto con formato sencillo, sin HTML (seguro):
 *   ## Título        - viñeta        1. lista numerada
 *   **negritas**     *cursiva*       [texto](https://enlace)      https://enlaces-sueltos
 * Línea en blanco = párrafo nuevo.
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: ReactNode[] = [];
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushPara = () => {
    if (para.length) {
      out.push(
        <p key={out.length}>
          {para.map((l, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {inline(l)}
            </Fragment>
          ))}
        </p>,
      );
      para = [];
    }
  };
  const flushList = () => {
    if (list) {
      const items = list.items.map((it, i) => <li key={i}>{inline(it)}</li>);
      out.push(
        list.ordered ? (
          <ol key={out.length} className="list-decimal space-y-1 pl-6">{items}</ol>
        ) : (
          <ul key={out.length} className="list-disc space-y-1 pl-6">{items}</ul>
        ),
      );
      list = null;
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = line.match(/^#{1,3}\s+(.*)$/);
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (!line.trim()) {
      flushPara();
      flushList();
    } else if (h) {
      flushPara();
      flushList();
      out.push(
        <h3 key={out.length} className="text-lg font-semibold text-ink">
          {inline(h[1])}
        </h3>,
      );
    } else if (ul || ol) {
      flushPara();
      const ordered = !!ol;
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((ul ?? ol)![1]);
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return <div className={`space-y-3 leading-relaxed ${className ?? ""}`}>{out}</div>;
}

const INLINE = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s<]+[^\s<.,;:!?)]|(?<![\w*])\*[^*\s][^*]*\*(?!\w)|(?<!\w)_[^_\s][^_]*_(?!\w))/g;

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const tok = m[0];
    if (m.index! > last) parts.push(text.slice(last, m.index));
    if (tok.startsWith("**")) parts.push(<strong key={parts.length}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("[")) {
      const [, label, href] = tok.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)!;
      parts.push(<Link key={parts.length} href={href}>{label}</Link>);
    } else if (tok.startsWith("http")) parts.push(<Link key={parts.length} href={tok}>{tok}</Link>);
    else parts.push(<em key={parts.length}>{tok.slice(1, -1)}</em>);
    last = m.index! + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  const url = safeUrl(href);
  if (!url) return <>{children}</>;
  const external = !url.startsWith("/");
  return (
    <a href={url} className="link break-words" {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
      {children}
    </a>
  );
}

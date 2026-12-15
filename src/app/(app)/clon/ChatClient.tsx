"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";

type Msg = { id: string; role: "user" | "assistant"; content: string };
type Blocked = null | "free_used" | "free_limit" | "membership";

const BLOCK_TEXT: Record<Exclude<Blocked, null>, string> = {
  free_used: "Ya usaste tu consulta gratuita.",
  free_limit: "Terminó tu consulta gratuita.",
  membership: "Tu membresía no está vigente.",
};

export function ChatClient(props: {
  conversationId: string | null;
  initialMessages: Msg[];
  welcome: string;
  blocked: Blocked;
  membershipHref: string | null;
  freeLeft: number | null;
}) {
  const router = useRouter();
  const [convId, setConvId] = useState(props.conversationId);
  const [messages, setMessages] = useState<Msg[]>(props.initialMessages);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(props.initialMessages.at(-1)?.role === "user");
  const [blocked, setBlocked] = useState<Blocked>(props.blocked);
  const [freeLeft, setFreeLeft] = useState(props.freeLeft);
  const [status, setStatus] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function send(retry = false) {
    const text = input.trim();
    if (busy || (!retry && !text)) return;
    setError(null);
    setCanRetry(false);
    setBusy(true);
    const replyId = `a-${Date.now()}`;
    if (!retry) {
      setMessages((m) => [...m, { id: `u-${Date.now()}`, role: "user", content: text }]);
      setInput("");
    }
    let finished = false;
    let newConv = convId;
    try {
      const res = await fetch("/api/clon/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId, message: retry ? undefined : text, retry }),
      });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
        if (!retry) {
          setMessages((m) => m.slice(0, -1)); // el mensaje no se guardó
          setInput(text);
        }
        if (data.code === "free_used" || data.code === "free_limit" || data.code === "membership") setBlocked(data.code);
        else setError(data.error ?? "No se pudo enviar. Intenta de nuevo.");
        if (data.code === "terms" || data.code === "auth") router.refresh();
        return;
      }
      if (!retry && freeLeft !== null) setFreeLeft(freeLeft - 1);
      setMessages((m) => [...m, { id: replyId, role: "assistant", content: "" }]);
      const setReply = (fn: (s: string) => string) =>
        setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, content: fn(x.content) } : x)));

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as { t?: string; s?: string; replace?: string; done?: boolean; error?: string; conversationId?: string };
          if (ev.s) setStatus(ev.s);
          if (ev.conversationId) newConv = ev.conversationId;
          if (ev.t) setReply((s) => s + ev.t);
          if (ev.replace !== undefined) setReply(() => ev.replace!);
          if (ev.done) finished = true;
          if (ev.error) setError(ev.error);
        }
      }
    } catch {
      setError("Se perdió la conexión.");
    } finally {
      setBusy(false);
      setStatus(null);
    }

    if (!finished) {
      setMessages((m) => m.filter((x) => !(x.id === replyId)));
      setError((e) => e ?? "La respuesta se interrumpió.");
      setCanRetry(true);
    }
    if (newConv && newConv !== convId) {
      setConvId(newConv);
      if (finished) router.replace(`/clon?c=${newConv}`);
    } else {
      router.refresh();
    }
    if (finished && freeLeft !== null && freeLeft - (retry ? 0 : 1) <= 0) setBlocked("free_limit");
  }

  return (
    <section className="card flex min-h-[70vh] flex-col p-0">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/5 px-5 py-3">
        <div>
          <h1 className="font-semibold">Pregúntale a Erik (Clon IA de Erik Arias)</h1>
          <p className="text-xs text-black/50">Inteligencia artificial entrenada con las enseñanzas de Erik · no sustituye atención médica</p>
        </div>
        {freeLeft !== null && !blocked && <span className="text-xs text-black/50">Mensajes gratis: {Math.max(0, freeLeft)}</span>}
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
        <Bubble role="assistant" content={props.welcome} />
        {messages.map((m) => (
          <Bubble key={m.id} role={m.role} content={m.content} typing={busy && m.role === "assistant" && !m.content} status={status} />
        ))}
        {busy && messages.at(-1)?.role === "user" && <Bubble role="assistant" content="" typing status={status} />}
        {error && (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {error}{" "}
            {canRetry && (
              <button onClick={() => send(true)} className="font-medium underline" disabled={busy}>
                Reintentar
              </button>
            )}
          </div>
        )}
        <div ref={bottom} />
      </div>

      {blocked ? (
        <div className="space-y-2 border-t border-black/5 bg-brand-soft px-5 py-4 text-sm">
          <p className="font-medium text-brand">{BLOCK_TEXT[blocked]}</p>
          <p className="text-black/70">Para seguir consultando en Pregúntale a Erik sin límite, activa la membresía.</p>
          {props.membershipHref ? (
            <a href={props.membershipHref} className="btn-primary">Obtener la membresía</a>
          ) : (
            <p className="text-black/60">Escríbenos para activarla.</p>
          )}
        </div>
      ) : (
        <form
          className="flex items-end gap-2 border-t border-black/5 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            maxLength={4000}
            placeholder="Escribe tu pregunta… (Enter para enviar)"
            className="input min-h-[3rem] flex-1 resize-y"
            disabled={busy}
          />
          <button className="btn-primary" disabled={busy || !input.trim()}>
            {busy ? "…" : "Enviar"}
          </button>
        </form>
      )}
    </section>
  );
}

function Bubble({ role, content, typing, status }: { role: "user" | "assistant"; content: string; typing?: boolean; status?: string | null }) {
  const mine = role === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${mine ? "bg-brand text-white" : "bg-black/[0.04] text-ink"}`}>
        {typing && !content ? <span className="animate-pulse text-black/50">{status || "Erik está escribiendo…"}</span> : <RichText text={content} />}
      </div>
    </div>
  );
}

/** Formato sencillo: párrafos, listas con "-" y **negritas**. */
function RichText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
          return (
            <ul key={i} className="my-1 list-disc space-y-0.5 pl-5">
              {lines.map((l, j) => (
                <li key={j}><Inline text={l.replace(/^\s*([-*•]|\d+\.)\s+/, "")} /></li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i} className="my-1 whitespace-pre-wrap">
            <Inline text={b.replace(/^#+\s*/gm, "")} />
          </p>
        );
      })}
    </>
  );
}

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

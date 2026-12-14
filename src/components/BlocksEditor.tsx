"use client";

import { useRef, useState } from "react";
import { BLOCK_LABEL, emptyBlock, type Block, type BlockType } from "@/lib/blocks";
import { uploadFile } from "@/lib/storage/upload";

type Item = { key: number; block: Block };
let seq = 0;

/**
 * Editor de contenido por bloques. Va dentro de un <form>: guarda todo en un campo oculto (JSON) con el nombre `name`.
 */
export function BlocksEditor({ name, initial, types }: { name: string; initial: Block[]; types?: BlockType[] }) {
  const [items, setItems] = useState<Item[]>(() => (initial ?? []).map((block) => ({ key: seq++, block })));
  const available = types ?? (Object.keys(BLOCK_LABEL) as BlockType[]);

  const update = (key: number, block: Block) => setItems((xs) => xs.map((x) => (x.key === key ? { key, block } : x)));
  const remove = (key: number) => setItems((xs) => xs.filter((x) => x.key !== key));
  const move = (key: number, dir: -1 | 1) =>
    setItems((xs) => {
      const i = xs.findIndex((x) => x.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= xs.length) return xs;
      const copy = [...xs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  const add = (type: BlockType) => setItems((xs) => [...xs, { key: seq++, block: emptyBlock(type) }]);

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={JSON.stringify(items.map((x) => x.block))} />
      {items.length === 0 && <p className="rounded-lg border border-dashed border-black/15 p-4 text-sm text-black/50">Todavía no hay contenido. Agrega un bloque abajo.</p>}
      {items.map((x, i) => (
        <div key={x.key} className="rounded-lg border border-black/10 bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-black/5 px-3 py-2">
            <span className="text-xs font-semibold tracking-wide text-black/60 uppercase">{BLOCK_LABEL[x.block.type]}</span>
            <span className="flex gap-1 text-xs">
              <button type="button" onClick={() => move(x.key, -1)} disabled={i === 0} className="rounded px-2 py-1 hover:bg-black/5 disabled:opacity-30" title="Subir">↑</button>
              <button type="button" onClick={() => move(x.key, 1)} disabled={i === items.length - 1} className="rounded px-2 py-1 hover:bg-black/5 disabled:opacity-30" title="Bajar">↓</button>
              <button type="button" onClick={() => remove(x.key)} className="rounded px-2 py-1 text-red-700 hover:bg-red-50" title="Quitar">Quitar</button>
            </span>
          </div>
          <div className="space-y-2 p-3">
            <BlockFields block={x.block} onChange={(b) => update(x.key, b)} />
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-black/50">Agregar:</span>
        {available.map((t) => (
          <button key={t} type="button" onClick={() => add(t)} className="rounded-full border border-black/10 bg-white px-3 py-1 text-xs hover:border-brand hover:text-brand">
            + {BLOCK_LABEL[t]}
          </button>
        ))}
      </div>
    </div>
  );
}

function BlockFields({ block: b, onChange }: { block: Block; onChange: (b: Block) => void }) {
  switch (b.type) {
    case "text":
      return (
        <>
          <textarea value={b.text} onChange={(e) => onChange({ ...b, text: e.target.value })} rows={6} className="input" placeholder="Escribe aquí…" />
          <p className="text-xs text-black/45">
            Formato: <code>## Título</code> · <code>- viñeta</code> · <code>**negritas**</code> · <code>*cursiva*</code> · <code>[texto](https://enlace)</code>
          </p>
        </>
      );
    case "image":
      return (
        <>
          <ImageInput value={b.url} onChange={(url) => onChange({ ...b, url })} />
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={b.caption ?? ""} onChange={(e) => onChange({ ...b, caption: e.target.value })} className="input" placeholder="Pie de foto (opcional)" />
            <input value={b.link ?? ""} onChange={(e) => onChange({ ...b, link: e.target.value })} className="input" placeholder="Al hacer clic, abrir… (opcional)" />
          </div>
        </>
      );
    case "video":
      return <input value={b.url} onChange={(e) => onChange({ ...b, url: e.target.value })} className="input" placeholder="Enlace de YouTube (https://youtu.be/…)" />;
    case "button":
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={b.label} onChange={(e) => onChange({ ...b, label: e.target.value })} className="input" placeholder="Texto del botón" />
          <input value={b.url} onChange={(e) => onChange({ ...b, url: e.target.value })} className="input" placeholder="https://… (o #pagar para ir al pago)" />
        </div>
      );
    case "list":
      return (
        <>
          <input value={b.title ?? ""} onChange={(e) => onChange({ ...b, title: e.target.value })} className="input" placeholder="Título (p. ej. “Qué vas a aprender”)" />
          <textarea
            value={b.items.join("\n")}
            onChange={(e) => onChange({ ...b, items: e.target.value.split("\n") })}
            rows={5}
            className="input"
            placeholder={"Un punto por línea\nOtro punto"}
          />
        </>
      );
    case "testimonials":
      return (
        <Repeater
          items={b.items}
          onChange={(items) => onChange({ ...b, items })}
          empty={{ name: "", text: "" }}
          addLabel="+ Otro testimonio"
          render={(t, set) => (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={t.name} onChange={(e) => set({ ...t, name: e.target.value })} className="input" placeholder="Nombre (p. ej. “María, CDMX”)" />
                <ImageInput value={t.photo ?? ""} onChange={(photo) => set({ ...t, photo })} compact />
              </div>
              <textarea value={t.text} onChange={(e) => set({ ...t, text: e.target.value })} rows={3} className="input" placeholder="Lo que dijo" />
            </>
          )}
        />
      );
    case "faq":
      return (
        <Repeater
          items={b.items}
          onChange={(items) => onChange({ ...b, items })}
          empty={{ q: "", a: "" }}
          addLabel="+ Otra pregunta"
          render={(f, set) => (
            <>
              <input value={f.q} onChange={(e) => set({ ...f, q: e.target.value })} className="input" placeholder="Pregunta" />
              <textarea value={f.a} onChange={(e) => set({ ...f, a: e.target.value })} rows={3} className="input" placeholder="Respuesta" />
            </>
          )}
        />
      );
  }
}

function Repeater<T>({
  items,
  onChange,
  empty,
  addLabel,
  render,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  empty: T;
  addLabel: string;
  render: (item: T, set: (v: T) => void) => React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={i} className="space-y-2 rounded-lg bg-black/[0.02] p-2">
          {render(it, (v) => onChange(items.map((x, j) => (j === i ? v : x))))}
          {items.length > 1 && (
            <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-xs text-red-700 hover:underline">
              Quitar
            </button>
          )}
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, { ...empty }])} className="text-xs font-medium text-brand hover:underline">
        {addLabel}
      </button>
    </div>
  );
}

/** Imagen: subir desde la computadora o pegar un enlace. */
export function ImageInput({
  value,
  onChange,
  compact,
  aspect,
}: {
  value: string;
  onChange: (url: string) => void;
  compact?: boolean;
  aspect?: "video" | "square";
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setErr(null);
    setBusy(true);
    try {
      const { publicUrl } = await uploadFile("publico", file);
      if (publicUrl) onChange(publicUrl);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      {value && !compact && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={value}
          alt=""
          className={
            aspect === "video"
              ? "aspect-video w-full max-w-md rounded-lg border border-black/10 object-cover"
              : aspect === "square"
                ? "aspect-square w-40 rounded-lg border border-black/10 object-cover"
                : "max-h-48 rounded-lg border border-black/10 object-contain"
          }
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {value && compact && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-9 w-9 rounded-full object-cover" />
        )}
        <button type="button" onClick={() => ref.current?.click()} disabled={busy} className="btn-secondary py-1.5 text-xs">
          {busy ? "Subiendo…" : value ? "Cambiar imagen" : compact ? "Subir foto" : "Subir imagen"}
        </button>
        {value && (
          <button type="button" onClick={() => onChange("")} className="text-xs text-black/50 hover:underline">
            Quitar
          </button>
        )}
        <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
      {!compact && (
        <input value={value} onChange={(e) => onChange(e.target.value)} className="input text-xs" placeholder="…o pega el enlace de una imagen" />
      )}
      {err && <p className="text-xs text-red-700">{err}</p>}
    </div>
  );
}

/** Campo de imagen para un formulario normal (guarda la URL en un campo oculto). */
export function ImageField({ name, initial, aspect }: { name: string; initial: string | null; aspect?: "video" | "square" }) {
  const [url, setUrl] = useState(initial ?? "");
  return (
    <>
      <input type="hidden" name={name} value={url} />
      <ImageInput value={url} onChange={setUrl} aspect={aspect} />
    </>
  );
}

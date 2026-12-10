import type { Block } from "@/lib/blocks";
import { parseYouTubeId } from "@/lib/youtube";
import { RichText } from "./RichText";

/** Muestra contenido por bloques (página de venta, bienvenidas). */
export function BlocksView({ blocks, className }: { blocks: Block[]; className?: string }) {
  if (!blocks?.length) return null;
  return (
    <div className={`space-y-6 ${className ?? ""}`}>
      {blocks.map((b, i) => (
        <BlockView key={i} block={b} />
      ))}
    </div>
  );
}

function BlockView({ block: b }: { block: Block }) {
  switch (b.type) {
    case "text":
      return <RichText text={b.text} className="text-black/80" />;

    case "image": {
      // eslint-disable-next-line @next/next/no-img-element
      const img = <img src={b.url} alt={b.caption ?? ""} loading="lazy" className="w-full rounded-xl object-cover" />;
      return (
        <figure className="space-y-2">
          {b.link ? (
            <a href={b.link} target={b.link.startsWith("/") ? undefined : "_blank"} rel="noreferrer">
              {img}
            </a>
          ) : (
            img
          )}
          {b.caption && <figcaption className="text-center text-sm text-black/50">{b.caption}</figcaption>}
        </figure>
      );
    }

    case "video": {
      const id = parseYouTubeId(b.url);
      if (!id) return null;
      return (
        <div className="aspect-video overflow-hidden rounded-xl bg-black">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`}
            title="Video"
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            loading="lazy"
          />
        </div>
      );
    }

    case "button":
      return (
        <div>
          <a
            href={b.url}
            className="btn-primary px-6 py-3 text-base"
            {...(b.url.startsWith("/") || b.url.startsWith("#") ? {} : { target: "_blank", rel: "noreferrer" })}
          >
            {b.label}
          </a>
        </div>
      );

    case "list":
      return (
        <div className="rounded-xl border border-brand/15 bg-brand-soft/60 p-5">
          {b.title && <h3 className="mb-3 text-lg font-semibold text-ink">{b.title}</h3>}
          <ul className="space-y-2">
            {b.items.map((it, i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent text-xs text-white">✓</span>
                <span className="text-black/80">{it}</span>
              </li>
            ))}
          </ul>
        </div>
      );

    case "testimonials":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          {b.items.map((t, i) => (
            <figure key={i} className="card space-y-3">
              <blockquote className="text-black/75">“{t.text}”</blockquote>
              {(t.name || t.photo) && (
                <figcaption className="flex items-center gap-3 text-sm font-medium">
                  {t.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t.photo} alt="" className="h-10 w-10 rounded-full object-cover" loading="lazy" />
                  )}
                  {t.name}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      );

    case "faq":
      return (
        <div className="space-y-2">
          <h3 className="text-lg font-semibold text-ink">Preguntas frecuentes</h3>
          {b.items.map((f, i) => (
            <details key={i} className="card py-3">
              <summary className="flex items-center justify-between gap-3 font-medium">
                {f.q}
                <span className="text-black/40">+</span>
              </summary>
              <RichText text={f.a} className="mt-2 text-sm text-black/70" />
            </details>
          ))}
        </div>
      );
  }
}

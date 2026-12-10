/**
 * Contenido por bloques: páginas de venta, bienvenidas (general, por curso y por módulo).
 * Se guarda como JSON en la base de datos; aquí se define y se valida.
 */

export type Block =
  | { type: "text"; text: string }
  | { type: "image"; url: string; caption?: string; link?: string }
  | { type: "video"; url: string }
  | { type: "button"; label: string; url: string }
  | { type: "list"; title?: string; items: string[] }
  | { type: "testimonials"; items: { name: string; text: string; photo?: string }[] }
  | { type: "faq"; items: { q: string; a: string }[] };

export type BlockType = Block["type"];

export const BLOCK_LABEL: Record<BlockType, string> = {
  text: "Texto",
  image: "Imagen",
  video: "Video de YouTube",
  button: "Botón / enlace",
  list: "Lista (temario, qué incluye…)",
  testimonials: "Testimonios",
  faq: "Preguntas frecuentes",
};

export function emptyBlock(type: BlockType): Block {
  switch (type) {
    case "text":
      return { type, text: "" };
    case "image":
      return { type, url: "" };
    case "video":
      return { type, url: "" };
    case "button":
      return { type, label: "", url: "" };
    case "list":
      return { type, title: "", items: [""] };
    case "testimonials":
      return { type, items: [{ name: "", text: "" }] };
    case "faq":
      return { type, items: [{ q: "", a: "" }] };
  }
}

const s = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max).trim() : "");

/** Solo enlaces http(s), mailto, tel o rutas internas ("/..."). */
export function safeUrl(v: unknown): string {
  const u = s(v, 2000);
  if (!u) return "";
  if (u.startsWith("/") && !u.startsWith("//")) return u;
  if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)) return `https://${u}`;
  return "";
}

/** Convierte lo que venga (JSON del formulario o de la base) en bloques válidos; descarta lo vacío. */
export function parseBlocks(input: unknown): Block[] {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input || "[]");
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const out: Block[] = [];
  for (const b of raw.slice(0, 60)) {
    if (!b || typeof b !== "object") continue;
    const o = b as Record<string, unknown>;
    switch (o.type) {
      case "text": {
        const text = s(o.text, 20000);
        if (text) out.push({ type: "text", text });
        break;
      }
      case "image": {
        const url = safeUrl(o.url);
        if (url) out.push({ type: "image", url, caption: s(o.caption, 300) || undefined, link: safeUrl(o.link) || undefined });
        break;
      }
      case "video": {
        const url = safeUrl(o.url);
        if (url) out.push({ type: "video", url });
        break;
      }
      case "button": {
        const label = s(o.label, 120);
        const url = safeUrl(o.url);
        if (label && url) out.push({ type: "button", label, url });
        break;
      }
      case "list": {
        const items = (Array.isArray(o.items) ? o.items : []).map((i) => s(i, 500)).filter(Boolean).slice(0, 50);
        if (items.length) out.push({ type: "list", title: s(o.title, 200) || undefined, items });
        break;
      }
      case "testimonials": {
        const items = (Array.isArray(o.items) ? o.items : [])
          .map((i) => {
            const t = (i ?? {}) as Record<string, unknown>;
            return { name: s(t.name, 120), text: s(t.text, 2000), photo: safeUrl(t.photo) || undefined };
          })
          .filter((t) => t.text)
          .slice(0, 30);
        if (items.length) out.push({ type: "testimonials", items });
        break;
      }
      case "faq": {
        const items = (Array.isArray(o.items) ? o.items : [])
          .map((i) => {
            const t = (i ?? {}) as Record<string, unknown>;
            return { q: s(t.q, 300), a: s(t.a, 4000) };
          })
          .filter((t) => t.q && t.a)
          .slice(0, 40);
        if (items.length) out.push({ type: "faq", items });
        break;
      }
    }
  }
  return out;
}

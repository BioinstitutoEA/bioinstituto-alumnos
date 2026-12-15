/**
 * Convierte el texto de un documento en fichas para el buscador del clon.
 * Se usa en el navegador (al subir material desde Admin → Clon de Erik), así que no depende del servidor.
 */

export type Chunk = { heading: string; content: string };

/** Tamaño objetivo de cada ficha, en caracteres (~500 tokens). */
const TARGET = 1800;
const MIN = 500;
const MAX = 2600;

/** Quita marcas de tiempo y numeración de subtítulos (.srt / .vtt). */
export function cleanSubtitles(text: string) {
  return text
    .replace(/^WEBVTT.*$/m, "")
    .replace(/^\d+\s*$/gm, "")
    .replace(/^\d{1,2}:\d{2}(:\d{2})?[.,]\d{3}\s*-->.*$/gm, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{2,}/g, "\n");
}

/** Une renglones cortados del PDF, quita guiones de fin de línea y espacios repetidos. */
export function normalizeText(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/­/g, "")
    .replace(/([a-záéíóúñü])-\n([a-záéíóúñü])/g, "$1$2")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** ¿Parece un título? (p. ej. "ESTÓMAGO Y GASTRITIS", "Capítulo 3. El miedo", "## Clase 2") */
function looksLikeHeading(line: string) {
  const l = line.trim();
  if (l.length < 3 || l.length > 90) return false;
  if (/^#{1,4}\s/.test(l)) return true;
  if (/^(cap[ií]tulo|clase|m[oó]dulo|tema|lecci[oó]n|parte)\b/i.test(l) && !/[.,;]$/.test(l)) return true;
  const letters = l.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, "");
  if (letters.length < 4) return false;
  const upper = letters.replace(/[^A-ZÁÉÍÓÚÑÜ]/g, "").length;
  // Entrada de diccionario en mayúsculas, aunque siga texto en el mismo renglón ("ESPOLÓN CALCÁNEO — Dolor en…")
  const lead = l.split(/\s[—–-]\s/)[0];
  const leadLetters = lead.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, "");
  if (leadLetters.length >= 4 && leadLetters === leadLetters.toUpperCase() && lead.length <= 70) return true;
  return upper / letters.length > 0.8;
}

function headingOf(line: string) {
  return line.replace(/^#+\s*/, "").split(/\s[—–-]\s/)[0].trim().slice(0, 120);
}

/**
 * Parte el texto en fichas de ~1800 caracteres, cortando de preferencia en títulos y párrafos.
 * Cada ficha recuerda el último título visto, para que el buscador sepa de qué trata.
 */
export function chunkText(raw: string, fallbackHeading = ""): Chunk[] {
  const text = normalizeText(raw);
  if (!text) return [];
  const lines = text.split("\n");
  const chunks: Chunk[] = [];
  let heading = fallbackHeading;
  let buf: string[] = [];
  let size = 0;
  let bufHeading = heading;

  const flush = () => {
    const content = buf.join("\n").trim();
    if (content) chunks.push({ heading: bufHeading, content });
    buf = [];
    size = 0;
    bufHeading = heading;
  };

  for (const line of lines) {
    if (looksLikeHeading(line)) {
      if (size >= MIN) {
        heading = headingOf(line);
        flush();
      } else {
        heading = headingOf(line);
        if (!size) bufHeading = heading;
      }
    }
    // Renglones larguísimos (texto sin saltos): se cortan por oraciones.
    const pieces = line.length > MAX ? line.match(/[^.!?]+[.!?]+\s*|[^.!?]+$/g) ?? [line] : [line];
    for (const p of pieces) {
      if (size + p.length > MAX && size >= MIN) flush();
      buf.push(p);
      size += p.length + 1;
      if (size >= TARGET && (line === "" || /[.!?:"”)]$/.test(p.trim()))) flush();
    }
  }
  flush();
  return chunks.filter((c) => !looksLikeIndex(c.content));
}

/** Páginas de índice ("PIEL — COMEZONES, 565 · PIEL - DERMATITIS, 566…"): estorban en la búsqueda. */
function looksLikeIndex(content: string) {
  const refs = content.match(/[,.]\s*\d{1,4}\b/g)?.length ?? 0;
  const words = content.split(/\s+/).length;
  return refs >= 8 && refs / words > 0.06;
}

const TIMESTAMP = /^\d{1,2}:\d{2}(:\d{2})?[.,]\d{3}\s*-->/m;
const ERIK = /^erik\b/i;

/**
 * Prepara una transcripción de Zoom (con o sin marcas de tiempo, "Nombre: texto").
 * - Quita marcas de tiempo y une los renglones seguidos de la misma persona.
 * - Erik queda como "Erik"; cualquier otra persona queda como "Consultante" (o "Participante 2, 3…"),
 *   y su nombre se borra también dentro del texto.
 * - needsAnonymization: true si habla alguien que no es Erik (sesiones, clases con alumnos). Esos textos
 *   pasan además por la IA para quitar datos personales antes de guardarse.
 */
export function prepareTranscript(raw: string) {
  const text = TIMESTAMP.test(raw) || /^WEBVTT/.test(raw.trim()) ? cleanSubtitles(raw) : raw;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const speakerLine = /^\s*([A-ZÁÉÍÓÚÑÜ][\wÁÉÍÓÚÑÜáéíóúñü.'’ -]{0,40}?)\s*:\s+(.*)$/;
  const counts = new Map<string, number>();
  for (const l of lines) {
    const m = l.match(speakerLine);
    if (m) counts.set(m[1].trim(), (counts.get(m[1].trim()) ?? 0) + 1);
  }
  // Solo cuenta como transcripción con personas si los "Nombre:" se repiten (no un "Nota: …" suelto).
  const speakers = [...counts.entries()].filter(([, n]) => n >= 3).map(([s]) => s);
  const others = speakers.filter((s) => !ERIK.test(s));
  if (!speakers.length || !others.length) return { text, needsAnonymization: false, names: [] as string[] };

  const label = new Map<string, string>();
  others
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
    .forEach((s, i) => label.set(s, i === 0 ? "Consultante" : `Participante ${i + 1}`));
  // Nombres sueltos para borrarlos del texto ("Keiny", "María López" → "María", "López").
  const names = [...new Set(others.flatMap((s) => [s, ...s.split(/\s+/)]).filter((n) => n.length >= 3 && !/^(participante|usuario|invitado|zoom|iphone)$/i.test(n)))];

  const out: string[] = [];
  let last = "";
  for (const l of lines) {
    const m = l.match(speakerLine);
    const who = m && speakers.includes(m[1].trim()) ? (ERIK.test(m[1].trim()) ? "Erik" : label.get(m[1].trim())!) : null;
    const said = (m && who ? m[2] : l).trim();
    if (!said) continue;
    if (who && who === last) out[out.length - 1] += ` ${said}`;
    else if (who) {
      out.push(`${who}: ${said}`);
      last = who;
    } else if (out.length) out[out.length - 1] += ` ${said}`;
    else out.push(said);
  }
  return { text: scrubNames(out.join("\n\n"), names), needsAnonymization: true, names };
}

/** Reemplaza nombres por "[consultante]" como palabra completa (también con acentos: "Ángela", "Iñaki"). */
export function scrubNames(text: string, names: string[]) {
  return [...names]
    .sort((a, b) => b.length - a.length)
    .reduce((acc, n) => acc.replace(new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "giu"), "[consultante]"), text);
}

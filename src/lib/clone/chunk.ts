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

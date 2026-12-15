"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { chunkText, prepareTranscript, scrubNames, type Chunk } from "@/lib/clone/chunk";
import { baseName, INTERNAL_NAME, TIERS } from "@/lib/clone/tiers";
import { abortLibraryDocument, addLibraryChunks, finishLibraryDocument, startLibraryDocument } from "./library-actions";

const ACCEPT = ".pdf,.txt,.md,.markdown,.srt,.vtt";
const BATCH = 150;
/** Las transcripciones con consultantes se anonimizan en el servidor, de 8 en 8 fichas. */
const ANON_BATCH = 8;

async function readFileText(file: File) {
  if (/\.pdf$/i.test(file.name)) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: false });
    return { text: (text as string[]).join("\n\n"), needsAnonymization: false, names: [] as string[] };
  }
  return prepareTranscript(await file.text());
}


export function LibraryImporter() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [tier, setTier] = useState(2);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [progress, setProgress] = useState<string | null>(null);

  const accepted = files.filter((f) => !INTERNAL_NAME.test(f.name));

  async function importOne(file: File, title: string) {
    let docTitle = title;
    setProgress(`Leyendo “${file.name}”…`);
    const { text, needsAnonymization, names } = await readFileText(file);
    if (needsAnonymization) docTitle = scrubNames(docTitle, names);
    const chunks: Chunk[] = chunkText(text, docTitle);
    const batch = needsAnonymization ? ANON_BATCH : BATCH;
    if (!chunks.length) throw new Error(`“${file.name}” no tiene texto que se pueda leer (¿es un PDF escaneado?).`);
    const start = await startLibraryDocument({ title: docTitle, tier, sourceName: needsAnonymization ? docTitle : file.name, chars: text.length });
    if (start.error || !start.id) throw new Error(start.error || "No se pudo crear el documento.");
    try {
      for (let i = 0; i < chunks.length; i += batch) {
        setProgress(
          `${needsAnonymization ? "Quitando datos de consultantes y subiendo" : "Subiendo"} “${docTitle}”: ${Math.min(i + batch, chunks.length)} de ${chunks.length} fichas…`,
        );
        const r = await addLibraryChunks(start.id, i, chunks.slice(i, i + batch), needsAnonymization ? names : null);
        if (r.error) throw new Error(r.error);
      }
      const done = await finishLibraryDocument(start.id);
      if (done.error) throw new Error(done.error);
    } catch (e) {
      await abortLibraryDocument(start.id);
      throw e;
    }
    return chunks.length;
  }

  async function run() {
    if (!accepted.length) return;
    setBusy(true);
    setLog([]);
    for (const f of accepted) {
      const docTitle = accepted.length === 1 && title.trim() ? title.trim() : baseName(f.name);
      try {
        const n = await importOne(f, docTitle);
        setLog((l) => [...l, `✓ ${docTitle}: ${n} fichas`]);
      } catch (e) {
        setLog((l) => [...l, `✗ ${f.name}: ${(e as Error).message || "no se pudo subir"}`]);
      }
    }
    setProgress(null);
    setBusy(false);
    setFiles([]);
    setTitle("");
    router.refresh();
  }

  return (
    <div className="space-y-3 rounded-lg border border-black/10 p-3">
      <div>
        <p className="text-sm font-medium">Agregar a la biblioteca (libros, diccionarios, transcripciones)</p>
        <p className="text-xs text-black/50">
          Se parte en fichas y el clon busca solo lo que necesita en cada pregunta, así que puede ser material muy grande. PDF con texto, .txt, .md,
          .srt o .vtt. Puedes elegir muchos archivos a la vez (por ejemplo, toda la carpeta de transcripciones).
        </p>
      </div>
      <input
        type="file"
        multiple
        accept={ACCEPT}
        disabled={busy}
        className="text-sm"
        onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
      />
      {accepted.length === 1 && (
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="input" placeholder={`Título (si no: “${baseName(accepted[0].name)}”)`} disabled={busy} />
      )}
      <div>
        <label className="label">¿Qué tipo de fuente es?</label>
        <select value={tier} onChange={(e) => setTier(Number(e.target.value))} className="input" disabled={busy}>
          {TIERS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label} · {t.hint}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-black/50">
        Las sesiones y clases donde hablan consultantes o alumnos se guardan sin sus nombres ni datos personales: el clon aprende cómo llevas la
        consulta, no la historia de la persona.
      </p>
      <button type="button" className="btn-primary" disabled={busy || !accepted.length} onClick={run}>
        {busy ? "Subiendo…" : accepted.length > 1 ? `Subir ${accepted.length} archivos` : "Subir"}
      </button>
      {progress && <p className="animate-pulse text-xs text-black/60">{progress} No cierres esta página.</p>}
      {log.length > 0 && (
        <ul className="max-h-48 overflow-y-auto text-xs text-black/70">
          {log.map((l, i) => (
            <li key={i} className={l.startsWith("✗") ? "text-red-700" : ""}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

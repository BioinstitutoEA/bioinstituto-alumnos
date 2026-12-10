"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { uploadFile } from "@/lib/storage/upload";
import { addMaterial } from "../salon-actions";

/** Sube uno o varios archivos para los alumnos (directo al almacenamiento privado). */
export function MaterialUploader({ courseId, modules }: { courseId: string; modules: { id: string; title: string }[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [visibleFrom, setVisibleFrom] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);

  async function submit() {
    const files = Array.from(fileRef.current?.files ?? []);
    if (!files.length) return setMsg({ error: "Elige uno o varios archivos." });
    setMsg(null);
    let done = 0;
    for (const file of files) {
      setBusy(`Subiendo ${done + 1} de ${files.length}: ${file.name}…`);
      try {
        const { path } = await uploadFile("materiales", file, courseId);
        const r = await addMaterial(courseId, {
          title: files.length === 1 && title ? title : file.name.replace(/\.[^.]+$/, ""),
          moduleId: moduleId || null,
          path,
          fileName: file.name,
          size: file.size,
          mime: file.type,
          visibleFrom,
        });
        if (r?.error) throw new Error(r.error);
        done++;
      } catch (e) {
        setMsg({ error: (e as Error).message });
        break;
      }
    }
    setBusy(null);
    if (done) {
      setMsg((m) => m ?? { ok: `${done} archivo(s) agregado(s).` });
      setTitle("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    }
  }

  return (
    <div className="grid gap-3 rounded-lg border border-black/10 p-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label">Archivos (PDF, Word, audio, presentaciones… hasta 50 MB cada uno)</label>
        <input ref={fileRef} type="file" multiple className="text-sm" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Nombre que verán los alumnos (si subes uno solo)</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="input" placeholder="p. ej. Manual del módulo 1" />
      </div>
      <div>
        <label className="label">Módulo</label>
        <select value={moduleId} onChange={(e) => setModuleId(e.target.value)} className="input">
          <option value="">— Material general del curso —</option>
          {modules.map((m) => (
            <option key={m.id} value={m.id}>{m.title}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Visible a partir de (opcional)</label>
        <input type="datetime-local" value={visibleFrom} onChange={(e) => setVisibleFrom(e.target.value)} className="input" />
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="button" onClick={submit} disabled={!!busy} className="btn-primary">
          {busy ? "Subiendo…" : "Subir material"}
        </button>
        {busy && <span className="text-xs text-black/60">{busy}</span>}
      </div>
      {msg?.error && <p className="text-sm text-red-700 sm:col-span-2">{msg.error}</p>}
      {msg?.ok && <p className="text-sm text-emerald-700 sm:col-span-2">{msg.ok}</p>}
    </div>
  );
}

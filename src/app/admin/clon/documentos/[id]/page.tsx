import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CloneDocument } from "@/lib/types";
import { Badge } from "@/components/Badge";
import { TIERS } from "@/lib/clone/tiers";
import { deleteCloneDocument, toggleCloneDocument, updateCloneDocument } from "../../actions";
import { setDocumentTier } from "../../library-actions";

export const metadata = { title: "Material del clon" };

export default async function CloneDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const admin = createAdminClient();
  const { data: doc } = await admin.from("clone_documents").select("*").eq("id", id).maybeSingle<CloneDocument>();
  if (!doc) notFound();
  if (doc.mode === "search") {
    const [{ count }, { data: sample }] = await Promise.all([
      admin.from("clone_chunks").select("id", { count: "exact", head: true }).eq("document_id", id),
      admin.from("clone_chunks").select("position, heading, content").eq("document_id", id).order("position").limit(5),
    ]);
    return (
      <div className="space-y-4">
        <Link href="/admin/clon" className="link text-sm">← Clon de Erik</Link>
        <section className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="h2">{doc.title}</h1>
            <form action={toggleCloneDocument.bind(null, doc.id, !doc.enabled)}>
              <button className="text-xs"><Badge tone={doc.enabled ? "ok" : "muted"}>{doc.enabled ? "Activo" : "Apagado"}</Badge></button>
            </form>
          </div>
          <p className="text-sm text-black/60">
            En la biblioteca: {(count ?? 0).toLocaleString("es-MX")} fichas · {doc.chars.toLocaleString("es-MX")} caracteres
            {doc.source_name ? ` · archivo “${doc.source_name}”` : ""}. Para corregirlo, elimínalo y vuelve a subir el archivo.
          </p>
          <form action={setDocumentTier.bind(null, doc.id)} className="flex flex-wrap items-end gap-2">
            <div>
              <label className="label">Tipo de fuente</label>
              <select name="tier" defaultValue={doc.tier} className="input">
                {TIERS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <button className="btn-secondary">Guardar</button>
          </form>
          <div className="space-y-2">
            <p className="text-sm font-medium">Primeras fichas</p>
            {(sample ?? []).map((c) => (
              <div key={c.position} className="rounded border border-black/10 p-2 text-xs">
                {c.heading && <div className="font-medium">{c.heading}</div>}
                <div className="whitespace-pre-wrap text-black/70">{c.content.slice(0, 400)}{c.content.length > 400 ? "…" : ""}</div>
              </div>
            ))}
          </div>
          <form action={deleteCloneDocument.bind(null, doc.id)}>
            <ConfirmButton message={`¿Eliminar “${doc.title}” de la biblioteca? El clon dejará de usarlo.`}>Eliminar</ConfirmButton>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Link href="/admin/clon" className="link text-sm">← Clon de Erik</Link>
      <section className="card space-y-4">
        <h1 className="h2">Editar material</h1>
        <ActionForm action={updateCloneDocument.bind(null, doc.id)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
            <div>
              <label className="label">Título</label>
              <input name="title" defaultValue={doc.title} className="input" required />
            </div>
            <div>
              <label className="label">Orden</label>
              <input type="number" name="position" min={0} defaultValue={doc.position} className="input" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="enabled" defaultChecked={doc.enabled} /> Activo (el clon lo usa)
          </label>
          <div>
            <label className="label">Texto</label>
            <textarea name="content" rows={24} defaultValue={doc.content} className="input font-mono text-xs" />
          </div>
          <div>
            <label className="label">…o reemplazarlo con un archivo (.txt, .md, .srt, .vtt)</label>
            <input type="file" name="file" accept=".txt,.md,.markdown,.srt,.vtt,text/plain" className="text-sm" />
          </div>
          <button className="btn-primary">Guardar</button>
        </ActionForm>
        <form action={deleteCloneDocument.bind(null, doc.id)}>
          <ConfirmButton message={`¿Eliminar “${doc.title}”? El clon dejará de usar este material.`}>Eliminar</ConfirmButton>
        </form>
      </section>
    </div>
  );
}

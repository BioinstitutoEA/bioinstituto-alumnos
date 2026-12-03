import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CloneDocument } from "@/lib/types";
import { deleteCloneDocument, updateCloneDocument } from "../../actions";

export const metadata = { title: "Material del clon" };

export default async function CloneDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const { data: doc } = await createAdminClient().from("clone_documents").select("*").eq("id", id).maybeSingle<CloneDocument>();
  if (!doc) notFound();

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

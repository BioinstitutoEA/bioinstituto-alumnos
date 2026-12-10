import { ActionForm } from "@/components/ActionForm";
import { BlocksEditor } from "@/components/BlocksEditor";
import { requireAdmin } from "@/lib/auth";
import type { Block } from "@/lib/blocks";
import { saveSiteWelcome } from "../cursos/salon-actions";

export const metadata = { title: "Bienvenida general" };

export default async function SiteWelcomePage() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("site_settings").select("welcome_blocks").eq("id", 1).maybeSingle<{ welcome_blocks: Block[] }>();
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="h1">Bienvenida general</h1>
        <p className="text-sm text-black/60">
          Aparece arriba en la página de inicio de <strong>todos</strong> los alumnos: un mensaje tuyo, avisos, imágenes, un video, enlaces a tus redes…
          Cada curso tiene además su propia bienvenida (en el curso → Salón del curso).
        </p>
      </div>
      {error && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Falta correr el SQL 0003 en Supabase para usar esta sección.</p>}
      <section className="card">
        <ActionForm action={saveSiteWelcome} className="space-y-4">
          <BlocksEditor name="welcome_blocks" initial={data?.welcome_blocks ?? []} types={["text", "image", "video", "button", "list"]} />
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-primary">Guardar</button>
            <a href="/" target="_blank" className="link text-sm">Ver como alumno ↗</a>
          </div>
        </ActionForm>
      </section>
    </div>
  );
}

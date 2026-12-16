import { ActionForm } from "@/components/ActionForm";
import { BlocksEditor } from "@/components/BlocksEditor";
import { requireAdmin } from "@/lib/auth";
import type { Block } from "@/lib/blocks";
import { saveSiteWelcome, saveStudentPerks } from "../cursos/salon-actions";

export const metadata = { title: "Bienvenida general" };

export default async function SiteWelcomePage() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("site_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle<{ welcome_blocks: Block[]; student_code?: string; student_percent?: number; events_url?: string }>();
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
      <section className="card space-y-3">
        <div>
          <h2 className="h2">Próximos eventos y código de alumno</h2>
          <p className="text-sm text-black/60">
            Siempre visible en el inicio de todos los alumnos. El código vale en cualquier curso o evento de la página de inscripción de la
            plataforma (se escribe con o sin espacios). Si vendes en erikarias.com, crea ahí también el mismo código.
          </p>
        </div>
        <ActionForm action={saveStudentPerks} className="grid gap-3 sm:grid-cols-[1fr_120px]">
          <div>
            <label className="label">Código de descuento de alumno</label>
            <input name="student_code" defaultValue={data?.student_code ?? "SOY EL ARTE DE SANAR"} className="input" />
          </div>
          <div>
            <label className="label">Descuento (%)</label>
            <input type="number" name="student_percent" min={0} max={100} defaultValue={data?.student_percent ?? 10} className="input" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">El botón “Próximos eventos” lleva a…</label>
            <input name="events_url" defaultValue={data?.events_url ?? "https://linktr.ee/erikarias"} className="input" placeholder="https://linktr.ee/erikarias" />
          </div>
          <div className="sm:col-span-2">
            <button className="btn-primary">Guardar</button>
          </div>
        </ActionForm>
      </section>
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

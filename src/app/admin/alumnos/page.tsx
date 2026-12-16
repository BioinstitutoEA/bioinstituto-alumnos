import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { requireAdmin } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import type { Profile } from "@/lib/types";
import { createStudent } from "../actions";
import { EnrollmentFields } from "../EnrollmentFields";

export const metadata = { title: "Alumnos" };

type Row = Profile & { enrollments: { id: string; enrollment_active: boolean }[] };

export default async function StudentsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { supabase } = await requireAdmin();
  const { q = "" } = await searchParams;

  let query = supabase
    .from("profiles")
    .select("*, enrollments(id, enrollment_active)")
    .order("created_at", { ascending: false })
    .limit(200);
  const term = q.trim().replace(/[%,()]/g, " ");
  if (term) query = query.or(`email.ilike.%${term}%,full_name.ilike.%${term}%,phone.ilike.%${term}%`);

  const [{ data }, { data: courses }] = await Promise.all([
    query,
    supabase.from("courses").select("id, title").order("title"),
  ]);
  const rows = (data ?? []) as Row[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="h1">Alumnos</h1>
          <a href="/admin/exportar" className="btn-secondary">Descargar todos (Excel / Wix)</a>
        </div>
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="Buscar por nombre, correo o teléfono" className="input w-72" />
          <button className="btn-secondary">Buscar</button>
        </form>
      </div>

      <details className="card">
        <summary className="flex items-center justify-between">
          <span className="h2">+ Agregar alumno</span>
          <span className="text-xs text-black/50">Correo para crear su contraseña, o su correo como contraseña</span>
        </summary>
        <ActionForm action={createStudent} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Correo *</label>
            <input name="email" type="email" required className="input" />
          </div>
          <div>
            <label className="label">Nombre completo *</label>
            <input name="full_name" required className="input" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Teléfono / WhatsApp</label>
            <input name="phone" className="input" />
          </div>
          <fieldset className="space-y-2 rounded-lg border border-black/10 p-3 sm:col-span-2">
            <legend className="px-1 text-xs text-black/60">¿Cómo entrará por primera vez?</legend>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="access_mode" value="invite" defaultChecked className="mt-1" />
              <span><b>Enviarle un correo</b> para que cree su contraseña.</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="access_mode" value="email" className="mt-1" />
              <span>
                <b>Su contraseña será su mismo correo</b> (no se envía correo). Tú le avisas; dentro de la plataforma verá un aviso para cambiarla
                cuando quiera.
              </span>
            </label>
            <p className="text-xs text-black/50">Si el correo ya tenía cuenta, su contraseña no cambia.</p>
          </fieldset>
          <EnrollmentFields courses={courses ?? []} />
          <div className="sm:col-span-2">
            <button className="btn-primary">Crear alumno</button>
          </div>
        </ActionForm>
      </details>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr><th>Nombre</th><th>Correo</th><th>Teléfono</th><th>Cursos activos</th><th>Última visita</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/admin/alumnos/${r.id}`} className="link font-medium">{r.full_name || "(sin nombre)"}</Link>
                  {r.role === "admin" && <span className="ml-2 text-xs text-brand">admin</span>}
                </td>
                <td>{r.email}</td>
                <td>{r.phone ?? "—"}</td>
                <td>{r.enrollments.filter((e) => e.enrollment_active).length} / {r.enrollments.length}</td>
                <td>{r.last_seen_at ? fmtDate(r.last_seen_at, true) : "Nunca"}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="text-black/50">Sin resultados.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

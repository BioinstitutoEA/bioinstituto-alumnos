import Link from "next/link";
import { Badge } from "@/components/Badge";
import { accessInfo } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import type { Course, CourseLive, Enrollment } from "@/lib/types";

export const metadata = { title: "Mis cursos" };

type Row = Enrollment & { course: Course };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ bienvenida?: string }> }) {
  const { supabase, profile } = await requireUser();
  const { bienvenida } = await searchParams;

  const { data } = await supabase
    .from("enrollments")
    .select("*, enrollment_active, course:courses(*)")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as Row[];

  const activeIds = rows.filter((r) => r.enrollment_active).map((r) => r.course_id);
  const [{ data: lessons }, { data: progress }, { data: lives }] = await Promise.all([
    supabase.from("lessons").select("id, course_id").in("course_id", activeIds),
    supabase.from("lesson_progress").select("lesson_id").eq("user_id", profile.id),
    supabase.from("course_live").select("*").in("course_id", activeIds),
  ]);
  const done = new Set((progress ?? []).map((p) => p.lesson_id));
  const liveBy = new Map((lives as CourseLive[] | null ?? []).map((l) => [l.course_id, l]));

  const firstName = profile.full_name.split(" ")[0];

  return (
    <div className="space-y-6">
      {bienvenida && (
        <div className="card border-emerald-200 bg-emerald-50 text-sm text-emerald-900">
          ¡Listo! Tu contraseña quedó guardada. Bienvenido(a) a la plataforma.
        </div>
      )}
      <div>
        <h1 className="h1">Hola{firstName ? `, ${firstName}` : ""}</h1>
        <p className="text-sm text-black/60">Estos son tus cursos en Bioinstituto.</p>
      </div>

      {rows.length === 0 && (
        <div className="card text-sm text-black/70">
          Aún no tienes cursos asignados. Si ya realizaste tu pago, escríbenos para activar tu acceso.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => {
          const info = accessInfo(r);
          const courseLessons = (lessons ?? []).filter((l) => l.course_id === r.course_id);
          const seen = courseLessons.filter((l) => done.has(l.id)).length;
          const live = liveBy.get(r.course_id);
          return (
            <div key={r.id} className="card flex flex-col gap-3 p-0">
              <div
                className="h-28 rounded-t-xl bg-gradient-to-br from-brand to-accent bg-cover bg-center"
                style={r.course.cover_url ? { backgroundImage: `url(${r.course.cover_url})` } : undefined}
              />
              <div className="flex flex-1 flex-col gap-3 px-5 pb-5">
                <div className="flex flex-wrap gap-2">
                  <Badge tone={info.tone}>{info.label}</Badge>
                  <Badge>{r.course.modality === "live" ? "En vivo" : "Grabado"}</Badge>
                </div>
                <h2 className="h2">{r.course.title}</h2>
                {r.course.short_description && <p className="text-sm text-black/60">{r.course.short_description}</p>}
                {info.active && courseLessons.length > 0 && (
                  <div>
                    <div className="mb-1 text-xs text-black/50">{seen} de {courseLessons.length} clases vistas</div>
                    <div className="h-1.5 rounded-full bg-black/5">
                      <div className="h-1.5 rounded-full bg-accent" style={{ width: `${(seen / courseLessons.length) * 100}%` }} />
                    </div>
                  </div>
                )}
                {info.active && live?.next_session_at && new Date(live.next_session_at) > new Date() && (
                  <p className="text-sm text-black/70">Próxima sesión: <strong>{fmtDate(live.next_session_at, true)}</strong></p>
                )}
                <div className="mt-auto pt-2">
                  {info.active ? (
                    <Link href={`/cursos/${r.course.slug}`} className="btn-primary w-full">Entrar al curso</Link>
                  ) : r.course.renew_url && r.status === "active" ? (
                    <a href={r.course.renew_url} className="btn-primary w-full" target="_blank" rel="noreferrer">Pagar mensualidad</a>
                  ) : (
                    <Link href={`/cursos/${r.course.slug}`} className="btn-secondary w-full">Ver detalles</Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

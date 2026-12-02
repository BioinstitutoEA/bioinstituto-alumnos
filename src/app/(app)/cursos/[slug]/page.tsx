import Link from "next/link";
import { Badge } from "@/components/Badge";
import { accessInfo, renewHref } from "@/lib/access";
import { openCardPortal } from "../../actions";
import { fmtDate } from "@/lib/format";
import { groupByModule, loadCourse } from "./data";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { course } = await loadCourse(slug);
  return { title: course.title };
}

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { course, enrollment, hasAccess, lessons, live, done } = await loadCourse(slug);
  const info = enrollment ? accessInfo(enrollment) : null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-sm text-black/50 hover:text-black">← Mis cursos</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="h1">{course.title}</h1>
          {info && <Badge tone={info.tone}>{info.label}</Badge>}
        </div>
        {course.short_description && <p className="mt-1 text-black/60">{course.short_description}</p>}
      </div>

      {!hasAccess && (
        <div className="card border-red-200 bg-red-50">
          <h2 className="h2 text-red-900">Tu acceso a este curso está suspendido</h2>
          <p className="mt-1 text-sm text-red-900/80">
            {enrollment?.status === "revoked"
              ? "Tu acceso fue retirado. Si crees que es un error, contáctanos."
              : "No tenemos registrado el pago de tu mensualidad vigente. En cuanto se registre tu pago, el acceso se reactiva automáticamente."}
          </p>
          {enrollment?.status === "active" && (
            <div className="mt-4 flex flex-wrap gap-2">
              {enrollment.subscription_provider === "stripe" && (
                <form action={openCardPortal.bind(null, enrollment.id)}>
                  <button className="btn-primary">Actualizar tarjeta / pagar pendiente</button>
                </form>
              )}
              {renewHref(course) && (
                <a href={renewHref(course)!} className={enrollment.subscription_provider === "stripe" ? "btn-secondary" : "btn-primary"}>
                  Pagar mensualidad
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {hasAccess && course.modality === "live" && live?.zoom_url && (
        <section className="card flex flex-col gap-4 border-brand/20 bg-brand-soft sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="h2">Clase en vivo</h2>
            {live.schedule_text && <p className="text-sm text-black/70">{live.schedule_text}</p>}
            {live.next_session_at && new Date(live.next_session_at) > new Date() && (
              <p className="text-sm text-black/70">Próxima sesión: <strong>{fmtDate(live.next_session_at, true)}</strong></p>
            )}
            {(live.zoom_meeting_id || live.zoom_passcode) && (
              <p className="mt-1 text-xs text-black/60">
                {live.zoom_meeting_id && <>ID de reunión: <strong>{live.zoom_meeting_id}</strong> </>}
                {live.zoom_passcode && <>· Código: <strong>{live.zoom_passcode}</strong></>}
              </p>
            )}
          </div>
          <a href={live.zoom_url} target="_blank" rel="noreferrer" className="btn-primary px-6 py-3 text-base">
            Entrar a Zoom
          </a>
        </section>
      )}

      {hasAccess && (
        <section className="space-y-4">
          <h2 className="h2">Clases grabadas</h2>
          {lessons.length === 0 && <p className="card text-sm text-black/60">Aún no hay grabaciones publicadas.</p>}
          {groupByModule(lessons).map((g, gi) => (
            <div key={gi} className="card p-0">
              {g.module && <div className="border-b border-black/5 px-5 py-3 text-sm font-semibold">{g.module}</div>}
              <ol>
                {g.lessons.map((l) => (
                  <li key={l.id} className="border-b border-black/5 last:border-0">
                    <Link href={`/cursos/${course.slug}/clase/${l.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-black/[0.02]">
                      <span
                        className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${done.has(l.id) ? "bg-accent text-white" : "bg-black/5 text-black/40"}`}
                        aria-label={done.has(l.id) ? "Vista" : "Pendiente"}
                      >
                        {done.has(l.id) ? "✓" : "▶"}
                      </span>
                      <span className="flex-1">{l.title}</span>
                      {l.recorded_on && <span className="text-xs text-black/40">{fmtDate(l.recorded_on)}</span>}
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      )}

      {hasAccess && course.description && (
        <section className="card">
          <h2 className="h2 mb-2">Acerca del curso</h2>
          <p className="whitespace-pre-line text-sm text-black/70">{course.description}</p>
        </section>
      )}
    </div>
  );
}

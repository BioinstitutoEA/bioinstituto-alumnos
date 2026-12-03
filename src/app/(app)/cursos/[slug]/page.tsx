import Link from "next/link";
import { Badge } from "@/components/Badge";
import { accessInfo, MODALITY_LABEL, renewHref } from "@/lib/access";
import type { Course } from "@/lib/types";
import { fmtDate } from "@/lib/format";
import { ticketCode } from "@/lib/email/purchase";
import { openCardPortal } from "../../actions";
import { cloneOpen } from "@/lib/clone/access";
import { groupByModule, loadCourse } from "./data";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { course } = await loadCourse(slug);
  return { title: course.title };
}

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, course, enrollment, hasAccess, viaMembership, lessons, live, venue, done } = await loadCourse(slug);
  const info = enrollment?.enrollment_active || !viaMembership ? (enrollment ? accessInfo(enrollment) : null) : null;
  // Membresía: cursos que incluye.
  const { data: items } =
    course.modality === "membership"
      ? await supabase.from("membership_items").select("course:courses(slug, title, short_description, modality)").eq("membership_id", course.id)
      : { data: null };
  const included = ((items ?? []) as unknown as { course: Pick<Course, "slug" | "title" | "short_description" | "modality"> | null }[])
    .map((i) => i.course)
    .filter((c): c is Pick<Course, "slug" | "title" | "short_description" | "modality"> => !!c);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-sm text-black/50 hover:text-black">← Mis cursos</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="h1">{course.title}</h1>
          {info && <Badge tone={info.tone}>{info.label}</Badge>}
          {viaMembership && !info && <Badge tone="life">Incluido en tu membresía</Badge>}
        </div>
        {course.short_description && <p className="mt-1 text-black/60">{course.short_description}</p>}
      </div>

      {!hasAccess && (
        <div className="card border-red-200 bg-red-50">
          <h2 className="h2 text-red-900">Tu acceso a este curso está suspendido</h2>
          <p className="mt-1 text-sm text-red-900/80">
            {enrollment?.status === "revoked"
              ? "Tu acceso fue retirado. Si crees que es un error, contáctanos."
              : enrollment?.subscription_provider === "wix"
                ? "No tenemos registrado el pago de tu mensualidad vigente. Si tu tarjeta fue rechazada, actualízala en tu cuenta de erikarias.com o vuelve a contratar el plan; el acceso se reactiva solo en unos minutos."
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

      {hasAccess && included.length > 0 && (
        <section className="card space-y-3">
          <h2 className="h2">Cursos incluidos en tu membresía</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {included.map((c) => (
              <Link key={c.slug} href={`/cursos/${c.slug}`} className="rounded-lg border border-black/10 p-3 hover:border-brand/40 hover:bg-brand-soft">
                <div className="font-medium">{c.title}</div>
                <div className="text-xs text-black/50">{MODALITY_LABEL[c.modality]}</div>
                {c.short_description && <p className="mt-1 text-sm text-black/60">{c.short_description}</p>}
              </Link>
            ))}
          </div>
        </section>
      )}

      {hasAccess && course.includes_clone && (await cloneOpen()) && (
        <section className="card flex flex-col gap-3 border-brand/20 bg-brand-soft sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="h2">Clon de Erik incluido</h2>
            <p className="text-sm text-black/70">Consulta sin límite al clon de Erik sobre tus síntomas y lo que estás viviendo.</p>
          </div>
          <a href="/clon" className="btn-primary">Abrir chat</a>
        </section>
      )}

      {hasAccess && course.modality === "in_person" && (
        <section className="card space-y-3 border-brand/20 bg-brand-soft">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="h2">Evento presencial</h2>
              {course.event_starts_at && (
                <p className="text-sm text-black/70">
                  <strong>{fmtDate(course.event_starts_at, true)}</strong>
                  {course.event_ends_at && <> a {fmtDate(course.event_ends_at, true)}</>}
                </p>
              )}
            </div>
            {enrollment && (
              <div className="rounded-lg border border-dashed border-brand/40 bg-white px-4 py-2 text-center">
                <div className="text-xs text-black/50">Tu folio</div>
                <div className="font-mono text-xl font-bold tracking-widest">{ticketCode(enrollment.id)}</div>
              </div>
            )}
          </div>
          {venue?.venue_name && <p className="font-medium">{venue.venue_name}</p>}
          {venue?.address && <p className="text-sm text-black/70">{venue.address}</p>}
          {venue?.maps_url && <a href={venue.maps_url} target="_blank" rel="noreferrer" className="btn-secondary w-fit">Abrir en el mapa</a>}
          {venue?.instructions && <p className="whitespace-pre-line text-sm text-black/70">{venue.instructions}</p>}
          {!venue?.address && <p className="text-sm text-black/60">Pronto publicaremos el lugar exacto; te avisaremos por correo.</p>}
        </section>
      )}

      {hasAccess && ((course.modality !== "in_person" && course.modality !== "membership") || lessons.length > 0) && (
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

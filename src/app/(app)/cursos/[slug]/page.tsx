import { RichText } from "@/components/RichText";
import Link from "next/link";
import { Badge } from "@/components/Badge";
import { accessInfo, MODALITY_LABEL, renewHref, renewPath, renewState } from "@/lib/access";
import type { Course, CourseMaterial, Lesson } from "@/lib/types";
import { BlocksView } from "@/components/BlocksView";
import { fmtDate } from "@/lib/format";
import { ticketCode } from "@/lib/email/purchase";
import { cloneOpen } from "@/lib/clone/access";
import { loadCourse } from "./data";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { course } = await loadCourse(slug);
  return { title: course.title };
}

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, course, enrollment, hasAccess, viaMembership, isAdmin, lessons, live, venue, modules, materials, done } = await loadCourse(slug);
  const now = new Date();
  const hasDates = !!(course.event_starts_at || live?.next_session_at || modules.some((m) => m.starts_at));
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
              : enrollment && renewState(enrollment) === "overdue"
                ? `Tu mensualidad ${enrollment.access_until ? `venció el ${fmtDate(enrollment.access_until)}` : "está pendiente de pago"}. Págala aquí y tu acceso se reactiva al momento. Tu día de pago sigue siendo el mismo que acordaste al inicio.`
              : enrollment?.subscription_provider === "wix"
                ? "No tenemos registrado el pago de tu mensualidad vigente. Si tu tarjeta fue rechazada, actualízala en tu cuenta de erikarias.com o vuelve a contratar el plan; el acceso se reactiva solo en unos minutos."
                : "No tenemos registrado el pago de tu mensualidad vigente. En cuanto se registre tu pago, el acceso se reactiva automáticamente."}
          </p>
          {enrollment?.status === "active" && (
            <div className="mt-4 flex flex-wrap gap-2">
              {renewState(enrollment) === "overdue" ? (
                <Link href={renewPath(enrollment)} className="btn-primary">Pagar mensualidad vencida</Link>
              ) : (
                renewHref(course) && (
                  <a href={renewHref(course)!} className="btn-primary">Pagar mensualidad</a>
                )
              )}
            </div>
          )}
        </div>
      )}

      {hasAccess && course.welcome_blocks?.length > 0 && (
        <section className="card">
          <BlocksView blocks={course.welcome_blocks} />
        </section>
      )}

      {hasAccess && (course.community_enabled === true || (isAdmin && course.community_enabled === false)) && (
        <section className="card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="h2">Chat. Comunidad del curso</h2>
            <p className="text-sm text-black/70">
              {course.community_enabled === false
                ? "Cerrada para los alumnos (solo tú la ves)."
                : "Conversa con las demás personas inscritas: dudas, experiencias y avances."}
            </p>
          </div>
          <Link href={`/cursos/${course.slug}/comunidad`} className="btn-primary">Entrar al Chat</Link>
        </section>
      )}

      {hasAccess && course.modality !== "in_person" && live?.zoom_url && (
        <section className="card flex flex-col gap-4 border-brand/20 bg-brand-soft sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="h2">Conéctate a tu clase en vivo</h2>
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
          <div className="flex flex-col gap-2 sm:items-end">
            <a href={live.zoom_url} target="_blank" rel="noreferrer" className="btn-primary px-6 py-3 text-base">
              Entrar a la clase
            </a>
            {hasDates && (
              <a href={`/cursos/${course.slug}/calendario`} className="text-sm text-brand hover:underline">
                Agregar a mi calendario
              </a>
            )}
          </div>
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
            <h2 className="h2">Pregúntale a Erik incluido</h2>
            <p className="text-sm text-black/70">Consulta sin límite a Pregúntale a Erik (Clon IA de Erik Arias) sobre tus síntomas y lo que estás viviendo.</p>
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

      {hasAccess && modules.length > 0 && (
        <section className="space-y-4">
          <h2 className="h2">Módulos</h2>
          {modules.map((m) => {
            const open = !m.starts_at || new Date(m.starts_at) <= now;
            const modLessons = lessons.filter((l) => l.module_id === m.id);
            const modMaterials = materials.filter((x) => x.module_id === m.id);
            return (
              <div key={m.id} className={`card space-y-4 ${open ? "" : "opacity-80"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-semibold">{m.title}</h3>
                    {m.starts_at && <p className="text-sm text-black/60">{open ? "Inició" : "Abre"} el {fmtDate(m.starts_at, true)}</p>}
                  </div>
                  {open ? <Badge tone="ok">Disponible</Badge> : <Badge tone="warn">{isAdmin ? "Aún no abre (vista de admin)" : "Próximamente"}</Badge>}
                </div>
                {open || isAdmin ? (
                  <>
                    <BlocksView blocks={m.content_blocks ?? []} />
                    {m.zoom_url && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-brand-soft p-3">
                        <span className="text-sm">
                          Zoom de este módulo{m.zoom_passcode && <> · Código: <strong>{m.zoom_passcode}</strong></>}
                        </span>
                        <a href={m.zoom_url} target="_blank" rel="noreferrer" className="btn-primary">Entrar a la clase</a>
                      </div>
                    )}
                    <MaterialList slug={course.slug} items={modMaterials} />
                    <LessonList slug={course.slug} items={modLessons} done={done} />
                  </>
                ) : (
                  <p className="text-sm text-black/60">Su contenido se abre en la fecha de inicio. Te avisaremos por correo.</p>
                )}
              </div>
            );
          })}
        </section>
      )}

      {hasAccess && materials.some((x) => !x.module_id) && (
        <section className="card space-y-3">
          <h2 className="h2">Materiales</h2>
          <MaterialList slug={course.slug} items={materials.filter((x) => !x.module_id)} />
        </section>
      )}

      {hasAccess && (lessons.some((l) => !l.module_id) || (modules.length === 0 && course.modality !== "in_person" && course.modality !== "membership")) && (
        <section className="space-y-3">
          <h2 className="h2">{modules.length ? "Otras clases grabadas" : "Clases grabadas"}</h2>
          {lessons.some((l) => !l.module_id) ? (
            <div className="card p-0">
              <LessonList slug={course.slug} items={lessons.filter((l) => !l.module_id)} done={done} bare />
            </div>
          ) : (
            <p className="card text-sm text-black/60">Aún no hay grabaciones publicadas.</p>
          )}
        </section>
      )}

      {hasAccess && course.description && !course.welcome_blocks?.length && (
        <section className="card">
          <h2 className="h2 mb-2">Acerca del curso</h2>
          <RichText text={course.description} className="text-sm text-black/70" />
        </section>
      )}
    </div>
  );
}


const fileSize = (n: number | null) => (!n ? "" : n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function fileIcon(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "PDF";
  if (["doc", "docx"].includes(ext)) return "DOC";
  if (["xls", "xlsx", "csv"].includes(ext)) return "XLS";
  if (["ppt", "pptx", "key"].includes(ext)) return "PPT";
  if (["mp3", "m4a", "wav", "ogg"].includes(ext)) return "♪";
  if (["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) return "IMG";
  return "⬇";
}

function MaterialList({ slug, items }: { slug: string; items: CourseMaterial[] }) {
  if (!items.length) return null;
  return (
    <ul className="divide-y divide-black/5 rounded-lg border border-black/10">
      {items.map((m) => (
        <li key={m.id}>
          <a href={`/cursos/${slug}/material/${m.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-black/[0.02]">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-[10px] font-bold text-brand">{fileIcon(m.file_name)}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{m.title}</span>
              {m.description && <span className="block text-xs text-black/50">{m.description}</span>}
            </span>
            <span className="text-xs text-black/40">{fileSize(m.file_size)}</span>
            <span className="text-sm text-brand">Descargar</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function LessonList({ slug, items, done, bare }: { slug: string; items: Lesson[]; done: Set<string>; bare?: boolean }) {
  if (!items.length) return null;
  return (
    <ol className={bare ? "" : "rounded-lg border border-black/10"}>
      {items.map((l) => (
        <li key={l.id} className="border-b border-black/5 last:border-0">
          <Link href={`/cursos/${slug}/clase/${l.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-black/[0.02]">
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
  );
}

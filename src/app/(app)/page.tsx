import Link from "next/link";
import { Badge } from "@/components/Badge";
import { BlocksView } from "@/components/BlocksView";
import { CopyCode } from "@/components/CopyCode";
import type { Block } from "@/lib/blocks";
import { accessInfo, MODALITY_LABEL, renewHref, renewPath, renewState } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { cloneOpen } from "@/lib/clone/access";
import { fmtDate, money } from "@/lib/format";
import { renewalQuote } from "@/lib/payments/renewal";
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

  // Cursos incluidos en membresías vigentes (que no tenga ya por su cuenta).
  const activeMemberships = rows.filter((r) => r.enrollment_active && r.course.modality === "membership");
  const { data: items } = activeMemberships.length
    ? await supabase
        .from("membership_items")
        .select("membership_id, course:courses(*)")
        .in("membership_id", activeMemberships.map((r) => r.course_id))
    : { data: null };
  const ownActive = new Set(activeIds);
  const seenIncluded = new Set<string>();
  const included = ((items ?? []) as unknown as { membership_id: string; course: Course | null }[]).filter((i) => {
    if (!i.course || ownActive.has(i.course.id) || seenIncluded.has(i.course.id)) return false;
    seenIncluded.add(i.course.id);
    return true;
  });
  const membershipTitle = new Map(activeMemberships.map((r) => [r.course_id, r.course.title]));
  const [{ data: lessons }, { data: progress }, { data: lives }, { data: site }] = await Promise.all([
    supabase.from("lessons").select("id, course_id").in("course_id", activeIds),
    supabase.from("lesson_progress").select("lesson_id").eq("user_id", profile.id),
    supabase.from("course_live").select("*").in("course_id", activeIds),
    supabase.from("site_settings").select("*").eq("id", 1).maybeSingle<{ welcome_blocks: Block[]; student_code?: string; student_percent?: number; events_url?: string }>(),
  ]);
  const done = new Set((progress ?? []).map((p) => p.lesson_id));

  // Mensualidades vencidas (o por vencer sin cobro automático): se avisan arriba con su botón de pago.
  const dues = (
    await Promise.all(
      rows
        .map((r) => ({ r, state: renewState(r) }))
        .filter((x) => x.state)
        .map(async (x) => ({ ...x, quote: await renewalQuote(x.r, x.r.course).catch(() => null) })),
    )
  ).sort((a, b) => (a.state === b.state ? 0 : a.state === "overdue" ? -1 : 1));
  const liveBy = new Map((lives as CourseLive[] | null ?? []).map((l) => [l.course_id, l]));

  const firstName = profile.full_name.split(" ")[0];
  const studentCode = site?.student_code?.trim() || "SOY EL ARTE DE SANAR";
  const studentPercent = site?.student_percent ?? 10;
  const eventsUrl = site?.events_url?.trim() || "https://linktr.ee/erikarias";
  const eventsExternal = /^https?:\/\//.test(eventsUrl);
  const showClone = await cloneOpen();

  return (
    <div className="space-y-6">
      {bienvenida && (
        <div className="card border-emerald-200 bg-emerald-50 text-sm text-emerald-900">
          ¡Listo! Tu contraseña quedó guardada. Bienvenido(a) a la plataforma.
        </div>
      )}
      {dues.map(({ r, state, quote }) => (
        <section
          key={r.id}
          className={`card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${state === "overdue" ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}
        >
          <div className={state === "overdue" ? "text-red-900" : "text-amber-900"}>
            <div className="text-xs font-semibold uppercase tracking-wide">
              {state === "overdue" ? "Pago vencido · acceso suspendido" : "Tu mensualidad vence pronto"}
            </div>
            <div className="mt-1 font-semibold">{r.course.title}</div>
            <p className="text-sm opacity-80">
              {r.access_until ? <>{state === "overdue" ? "Venció el" : "Vence el"} {fmtDate(r.access_until)}</> : "Mensualidad pendiente de pago"}
              {quote && <> · {quote.months === 1 ? "1 mensualidad" : `${quote.months} mensualidades`}: <strong>{money(quote.total, quote.currency)}</strong></>}
            </p>
          </div>
          <Link href={renewPath(r)} className="btn-primary shrink-0">
            {state === "overdue" ? "Pagar mensualidad vencida" : "Pagar mensualidad"}
          </Link>
        </section>
      ))}

      <div>
        <h1 className="h1">Hola{firstName ? `, ${firstName}` : ""}</h1>
        <p className="text-sm text-black/60">Estos son tus cursos en Bioinstituto Erik Arias.</p>
      </div>

      <section className="card flex flex-wrap items-center justify-between gap-4 border-accent/30">
        <div className="space-y-1">
          <div className="font-semibold">Seminarios, talleres y certificaciones</div>
          {studentPercent > 0 ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-black/70">
              <span>Por ser alumno tienes <strong>{studentPercent}% de descuento</strong> al inscribirte con tu código:</span>
              <CopyCode code={studentCode} />
            </div>
          ) : (
            <p className="text-sm text-black/60">Seminarios, talleres, certificaciones y cursos de Bioinstituto Erik Arias.</p>
          )}
        </div>
        <a href={eventsUrl} className="btn-primary" {...(eventsExternal ? { target: "_blank", rel: "noopener" } : {})}>
          Próximos eventos
        </a>
      </section>

      {(site?.welcome_blocks?.length ?? 0) > 0 && (
        <section className="card">
          <BlocksView blocks={site!.welcome_blocks} />
        </section>
      )}

      {showClone && (
      <Link href="/clon" className="card flex flex-wrap items-center justify-between gap-3 border-brand/20 bg-brand-soft hover:border-brand/40">
        <div>
          <div className="font-semibold text-brand">Pregúntale a Erik (Clon IA de Erik Arias)</div>
          <p className="text-sm text-black/60">Pregúntale sobre tus síntomas y lo que estás viviendo. Inteligencia artificial con el enfoque de Erik.</p>
        </div>
        <span className="btn-primary">Abrir chat</span>
      </Link>
      )}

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
                className="aspect-video rounded-t-xl bg-gradient-to-br from-brand to-accent bg-cover bg-center"
                style={r.course.cover_url ? { backgroundImage: `url(${r.course.cover_url})` } : undefined}
              />
              <div className="flex flex-1 flex-col gap-3 px-5 pb-5">
                <div className="flex flex-wrap gap-2">
                  <Badge tone={info.tone}>{info.label}</Badge>
                  <Badge>{MODALITY_LABEL[r.course.modality]}</Badge>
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
                  ) : renewState(r) === "overdue" ? (
                    <Link href={renewPath(r)} className="btn-primary w-full">Pagar mensualidad vencida</Link>
                  ) : renewHref(r.course) && r.status === "active" ? (
                    <a href={renewHref(r.course)!} className="btn-primary w-full">Pagar mensualidad</a>
                  ) : (
                    <Link href={`/cursos/${r.course.slug}`} className="btn-secondary w-full">Ver detalles</Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {included.length > 0 && (
        <section className="space-y-3">
          <h2 className="h2">Incluido en tu membresía</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {included.map(({ membership_id, course }) => (
              <div key={course!.id} className="card flex flex-col gap-3 p-0">
                <div
                  className="aspect-video rounded-t-xl bg-gradient-to-br from-brand to-accent bg-cover bg-center"
                  style={course!.cover_url ? { backgroundImage: `url(${course!.cover_url})` } : undefined}
                />
                <div className="flex flex-1 flex-col gap-3 px-5 pb-5">
                  <div className="flex flex-wrap gap-2">
                    <Badge tone="life">{membershipTitle.get(membership_id)}</Badge>
                    <Badge>{MODALITY_LABEL[course!.modality]}</Badge>
                  </div>
                  <h3 className="h2">{course!.title}</h3>
                  {course!.short_description && <p className="text-sm text-black/60">{course!.short_description}</p>}
                  <Link href={`/cursos/${course!.slug}`} className="btn-primary mt-auto w-full">Entrar al curso</Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

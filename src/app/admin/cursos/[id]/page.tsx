import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { BlocksEditor } from "@/components/BlocksEditor";
import { ConfirmButton } from "@/components/ConfirmButton";
import { accessInfo } from "@/lib/access";
import { requireAdmin, siteUrl } from "@/lib/auth";
import { CopyLink } from "@/components/CopyLink";
import { fmtDate, toDateTimeInput } from "@/lib/format";
import type { Course, CourseLive, CourseMaterial, CourseModule, CourseVenue, Enrollment, Lesson, Profile } from "@/lib/types";
import { ticketCode } from "@/lib/email/purchase";
import { zoomConfigured } from "@/lib/zoom";
import { addLessons, deleteCourse, deleteLesson, notifyEnrolled, updateCourse, updateLesson, updateLive, updateVenue } from "../../actions";
import { loadWixPlansSafe } from "@/lib/wix/api";
import { CourseFields } from "../CourseFields";
import {
  createCourseZoom,
  createModule,
  deleteMaterial,
  deleteModule,
  notifyZoomChange,
  saveCourseWelcome,
  saveSalesPage,
  updateMaterial,
  updateModule,
} from "../salon-actions";
import { MaterialUploader } from "./MaterialUploader";
import { CouponsTab } from "./CouponsTab";

type Enr = Enrollment & { profile: Pick<Profile, "id" | "full_name" | "email" | "phone"> };

const TABS = [
  { key: "salon", label: "Salón del curso" },
  { key: "venta", label: "Página de venta" },
  { key: "datos", label: "Datos y precios" },
  { key: "cupones", label: "Cupones" },
  { key: "inscritos", label: "Inscritos" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const fileSize = (n: number | null) => (!n ? "" : n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default async function CourseAdminPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab: rawTab } = await searchParams;
  const tab: Tab = (TABS.map((t) => t.key) as string[]).includes(rawTab ?? "") ? (rawTab as Tab) : "salon";
  const { supabase } = await requireAdmin();

  const { data: course } = await supabase.from("courses").select("*").eq("id", id).maybeSingle<Course>();
  if (!course) notFound();

  const [{ data: live }, { data: venue }, { data: lessonsData }, { data: enr }, { data: mods }, { data: mats }] = await Promise.all([
    supabase.from("course_live").select("*").eq("course_id", id).maybeSingle<CourseLive>(),
    supabase.from("course_venue").select("*").eq("course_id", id).maybeSingle<CourseVenue>(),
    supabase.from("lessons").select("*").eq("course_id", id).order("position").order("created_at"),
    supabase.from("enrollments").select("*, enrollment_active, profile:profiles(id, full_name, email, phone)").eq("course_id", id),
    supabase.from("course_modules").select("*").eq("course_id", id).order("position").order("starts_at"),
    supabase.from("course_materials").select("*").eq("course_id", id).order("position").order("created_at"),
  ]);
  const lessons = (lessonsData ?? []) as Lesson[];
  const modules = (mods ?? []) as CourseModule[];
  const materials = (mats ?? []) as CourseMaterial[];
  const moduleTitle = new Map(modules.map((m) => [m.id, m.title]));
  const enrollments = ((enr ?? []) as Enr[]).sort((a, b) => (a.profile.full_name || "").localeCompare(b.profile.full_name || ""));
  const inPerson = course.modality === "in_person";
  const zoomOn = zoomConfigured();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/cursos" className="text-sm text-black/50 hover:text-black">← Cursos</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="h1">{course.title}</h1>
          {!course.published && <Badge>Oculto</Badge>}
          {course.enrollment_open ? <Badge tone="ok">A la venta</Badge> : <Badge>No está a la venta</Badge>}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/cursos/${course.slug}`} className="link">Ver salón como alumno ↗</Link>
          <a href={`/inscripcion/${course.slug}`} target="_blank" className="link">Ver página de venta ↗</a>
        </div>
      </div>

      <section className="card space-y-2 border border-brand/20 bg-brand-soft/60">
        <h2 className="font-semibold text-brand">Enlace de pago para compartir</h2>
        <CopyLink url={`${siteUrl()}/inscripcion/${course.slug}`} />
        {course.published && course.enrollment_open ? (
          <p className="text-xs text-black/60">
            Ponlo en tus botones “Inscríbete”, páginas de aterrizaje, WhatsApp y redes. Para un enlace con cupón incluido, ve a la pestaña “Cupones”.
          </p>
        ) : (
          <p className="text-sm text-amber-800">
            El enlace todavía no abre para el público: en “Datos y precios” marca {!course.enrollment_open && <strong>A la venta</strong>}
            {!course.enrollment_open && !course.published && " y "}
            {!course.published && <strong>Publicado</strong>} y guarda.
          </p>
        )}
      </section>

      <nav className="flex flex-wrap gap-1 border-b border-black/10">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/cursos/${id}?tab=${t.key}`}
            className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === t.key ? "border-brand font-semibold text-brand" : "border-transparent text-black/60 hover:text-black"}`}
          >
            {t.label}
            {t.key === "inscritos" && ` (${enrollments.filter((e) => e.enrollment_active).length})`}
          </Link>
        ))}
      </nav>

      {/* ============================ SALÓN ============================ */}
      {tab === "salon" && (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="space-y-6">
            <section className="card space-y-3">
              <div>
                <h2 className="h2">Bienvenida del curso</h2>
                <p className="text-xs text-black/50">Es lo primero que ven al entrar a este curso: mensaje, imágenes, video, enlaces.</p>
              </div>
              <ActionForm action={saveCourseWelcome.bind(null, id)} className="space-y-3">
                <BlocksEditor name="welcome_blocks" initial={course.welcome_blocks ?? []} types={["text", "image", "video", "button", "list"]} />
                <button className="btn-primary">Guardar bienvenida</button>
              </ActionForm>
            </section>

            {!inPerson && (
              <section className="card space-y-4">
                <div>
                  <h2 className="h2">Clase en vivo (Zoom)</h2>
                  <p className="text-xs text-black/50">
                    Un solo enlace para todas las sesiones. Si lo cambias aquí, los alumnos ven el nuevo al instante en su salón.
                  </p>
                </div>
                {!live?.zoom_url && (
                  <div className="rounded-lg border border-brand/20 bg-brand-soft p-3 text-sm">
                    {zoomOn ? (
                      <ActionForm action={createCourseZoom.bind(null, id)} className="flex flex-wrap items-center justify-between gap-3">
                        <span>Este curso aún no tiene reunión de Zoom.</span>
                        <button className="btn-primary">Crear reunión de Zoom automáticamente</button>
                      </ActionForm>
                    ) : (
                      <p>
                        Para crear la reunión automáticamente, conecta Zoom (variables <code>ZOOM_ACCOUNT_ID</code>, <code>ZOOM_CLIENT_ID</code> y{" "}
                        <code>ZOOM_CLIENT_SECRET</code> en Netlify). Mientras, puedes pegar el enlace abajo.
                      </p>
                    )}
                  </div>
                )}
                <ActionForm action={updateLive.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="label">Enlace de Zoom</label>
                    <input name="zoom_url" type="url" defaultValue={live?.zoom_url ?? ""} className="input" placeholder="https://us02web.zoom.us/j/…" />
                  </div>
                  <div>
                    <label className="label">ID de reunión</label>
                    <input name="zoom_meeting_id" defaultValue={live?.zoom_meeting_id ?? ""} className="input" />
                  </div>
                  <div>
                    <label className="label">Código de acceso</label>
                    <input name="zoom_passcode" defaultValue={live?.zoom_passcode ?? ""} className="input" />
                  </div>
                  <div>
                    <label className="label">Horario</label>
                    <input name="schedule_text" defaultValue={live?.schedule_text ?? ""} className="input" placeholder="Martes y jueves, 7:00 pm (CDMX)" />
                  </div>
                  <div>
                    <label className="label">Próxima sesión</label>
                    <input type="datetime-local" name="next_session_at" defaultValue={toDateTimeInput(live?.next_session_at)} className="input" />
                  </div>
                  <div className="sm:col-span-2"><button className="btn-primary">Guardar Zoom</button></div>
                </ActionForm>
                {live?.zoom_url && (
                  <div className="flex flex-wrap gap-2 border-t border-black/5 pt-3">
                    <ActionForm action={notifyZoomChange.bind(null, id)}>
                      <button className="btn-secondary">Avisar por correo a los inscritos del enlace nuevo</button>
                    </ActionForm>
                    {zoomOn && (
                      <ActionForm action={createCourseZoom.bind(null, id)}>
                        <ConfirmButton message="Se creará una reunión nueva y reemplazará el enlace actual. ¿Continuar?" className="btn-secondary">
                          Crear otra reunión nueva
                        </ConfirmButton>
                      </ActionForm>
                    )}
                  </div>
                )}
              </section>
            )}

            {inPerson && (
              <section className="card">
                <h2 className="h2 mb-1">Lugar del evento</h2>
                <p className="mb-4 text-xs text-black/50">Solo lo ven quienes pagaron, en su cuenta y en el correo de confirmación.</p>
                <ActionForm action={updateVenue.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="label">Lugar</label>
                    <input name="venue_name" defaultValue={venue?.venue_name ?? ""} className="input" placeholder="Hotel / salón / consultorio" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Dirección</label>
                    <input name="address" defaultValue={venue?.address ?? ""} className="input" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Enlace de Google Maps</label>
                    <input name="maps_url" type="url" defaultValue={venue?.maps_url ?? ""} className="input" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Indicaciones</label>
                    <textarea name="instructions" rows={4} defaultValue={venue?.instructions ?? ""} className="input" placeholder="Hora de registro, qué llevar, estacionamiento…" />
                  </div>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2">
                    <input type="checkbox" name="notify" /> Enviar esta información por correo a todos los inscritos
                  </label>
                  <div className="sm:col-span-2"><button className="btn-primary">Guardar lugar</button></div>
                </ActionForm>
              </section>
            )}

            {/* ---------- Materiales ---------- */}
            <section className="card space-y-4">
              <div>
                <h2 className="h2">Materiales para descargar</h2>
                <p className="text-xs text-black/50">
                  Solo los descargan alumnos con acceso vigente. Si alguien comparte el enlace, no funciona: cada descarga revisa el acceso.
                </p>
              </div>
              <MaterialUploader courseId={id} modules={modules.map((m) => ({ id: m.id, title: m.title }))} />
              <ul className="divide-y divide-black/5">
                {materials.map((m) => (
                  <li key={m.id} className="py-2">
                    <details>
                      <summary className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="flex-1 font-medium">{m.title}</span>
                        {m.module_id && <Badge>{moduleTitle.get(m.module_id) ?? "Módulo"}</Badge>}
                        {m.visible_from && new Date(m.visible_from) > new Date() && <Badge tone="warn">Desde {fmtDate(m.visible_from, true)}</Badge>}
                        <span className="text-xs text-black/40">{fileSize(m.file_size)}</span>
                      </summary>
                      <ActionForm action={updateMaterial.bind(null, m.id, id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label className="label">Nombre</label>
                          <input name="title" defaultValue={m.title} className="input" required />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="label">Descripción (opcional)</label>
                          <input name="description" defaultValue={m.description ?? ""} className="input" />
                        </div>
                        <div>
                          <label className="label">Módulo</label>
                          <select name="module_id" defaultValue={m.module_id ?? ""} className="input">
                            <option value="">— General —</option>
                            {modules.map((mo) => (
                              <option key={mo.id} value={mo.id}>{mo.title}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="label">Visible a partir de</label>
                          <input type="datetime-local" name="visible_from" defaultValue={toDateTimeInput(m.visible_from)} className="input" />
                        </div>
                        <div>
                          <label className="label">Orden</label>
                          <input type="number" name="position" defaultValue={m.position} className="input" />
                        </div>
                        <div className="flex items-end justify-end"><button className="btn-primary">Guardar</button></div>
                      </ActionForm>
                      <form action={deleteMaterial.bind(null, m.id, id)} className="mt-2 text-right">
                        <ConfirmButton message={`¿Eliminar “${m.title}”? El archivo se borra.`} className="text-xs text-red-700 hover:underline">Eliminar material</ConfirmButton>
                      </form>
                    </details>
                  </li>
                ))}
                {materials.length === 0 && <li className="py-2 text-sm text-black/50">Aún no hay materiales.</li>}
              </ul>
            </section>
          </div>

          <div className="space-y-6">
            {/* ---------- Módulos ---------- */}
            <section className="card space-y-4">
              <div>
                <h2 className="h2">Módulos</h2>
                <p className="text-xs text-black/50">
                  Para cursos largos (p. ej. un diplomado de un módulo por mes). Cada módulo se abre en su fecha, con su bienvenida, materiales y clases.
                  Los inscritos reciben un correo 24 h antes de que inicie. Si el curso es de una sola parte, no necesitas módulos.
                </p>
              </div>
              <ol className="space-y-2">
                {modules.map((m) => {
                  const open = !m.starts_at || new Date(m.starts_at) <= new Date();
                  return (
                    <li key={m.id} className="rounded-lg border border-black/10">
                      <details className="p-3">
                        <summary className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="flex-1 font-medium">{m.title}</span>
                          {m.starts_at && <span className="text-xs text-black/50">{fmtDate(m.starts_at, true)}</span>}
                          {open ? <Badge tone="ok">Abierto</Badge> : <Badge tone="warn">Aún no abre</Badge>}
                        </summary>
                        <ActionForm action={updateModule.bind(null, m.id, id)} className="mt-3 space-y-3">
                          <ModuleFields m={m} />
                          <button className="btn-primary">Guardar módulo</button>
                        </ActionForm>
                        <form action={deleteModule.bind(null, m.id, id)} className="mt-2 text-right">
                          <ConfirmButton
                            message={`¿Eliminar el módulo “${m.title}”? Sus materiales se borran; sus clases quedan sin módulo.`}
                            className="text-xs text-red-700 hover:underline"
                          >
                            Eliminar módulo
                          </ConfirmButton>
                        </form>
                      </details>
                    </li>
                  );
                })}
              </ol>
              <details className="rounded-lg border border-dashed border-brand/40 p-3">
                <summary className="text-sm font-medium text-brand">+ Agregar módulo</summary>
                <ActionForm action={createModule.bind(null, id)} className="mt-3 space-y-3" resetOnSuccess>
                  <ModuleFields />
                  <button className="btn-primary">Crear módulo</button>
                </ActionForm>
              </details>
            </section>

            {/* ---------- Clases grabadas ---------- */}
            <section className="card space-y-4">
              <div>
                <h2 className="h2">Clases grabadas</h2>
                <p className="text-xs text-black/50">
                  Sube el video a YouTube como <strong>“No listado”</strong> y pega el enlace. Una clase por línea:{" "}
                  <code className="text-black/70">Clase 1: Introducción | https://youtu.be/xxxxxxxxxxx</code>
                </p>
              </div>
              <ActionForm action={addLessons.bind(null, id)} className="grid gap-3 sm:grid-cols-2" resetOnSuccess>
                <div className="sm:col-span-2">
                  <textarea name="lines" rows={4} required className="input font-mono text-xs" placeholder={"Clase 1: Introducción | https://youtu.be/...\nClase 2: Diagnóstico | https://youtu.be/..."} />
                </div>
                <div>
                  <label className="label">Módulo</label>
                  <ModuleSelect modules={modules} />
                </div>
                <div>
                  <label className="label">Fecha de grabación (opcional)</label>
                  <input type="date" name="recorded_on" className="input" />
                </div>
                <div className="sm:col-span-2"><button className="btn-primary">Agregar clases</button></div>
              </ActionForm>
              <ol className="divide-y divide-black/5 rounded-lg border border-black/10">
                {lessons.map((l) => (
                  <li key={l.id}>
                    <details className="px-4 py-2">
                      <summary className="flex items-center gap-3 text-sm">
                        <span className="w-6 text-black/40">{l.position}</span>
                        <span className="flex-1">
                          {l.module_id && <span className="text-black/40">{moduleTitle.get(l.module_id)} · </span>}
                          {l.title}
                        </span>
                        {!l.published && <Badge>Oculta</Badge>}
                      </summary>
                      <ActionForm action={updateLesson.bind(null, l.id, id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <label className="label">Título</label>
                          <input name="title" defaultValue={l.title} className="input" required />
                        </div>
                        <div>
                          <label className="label">Video de YouTube</label>
                          <input name="youtube" defaultValue={`https://youtu.be/${l.youtube_id}`} className="input" required />
                        </div>
                        <div>
                          <label className="label">Módulo</label>
                          <ModuleSelect modules={modules} value={l.module_id} />
                        </div>
                        <div>
                          <label className="label">Orden</label>
                          <input type="number" name="position" defaultValue={l.position} className="input" />
                        </div>
                        <div>
                          <label className="label">Fecha de grabación</label>
                          <input type="date" name="recorded_on" defaultValue={l.recorded_on ?? ""} className="input" />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="label">Descripción / notas de la clase</label>
                          <textarea name="description" rows={2} defaultValue={l.description ?? ""} className="input" />
                        </div>
                        <label className="flex items-center gap-2 text-sm">
                          <input type="checkbox" name="published" defaultChecked={l.published} /> Publicada
                        </label>
                        <div className="text-right"><button className="btn-primary">Guardar</button></div>
                      </ActionForm>
                      <form action={deleteLesson.bind(null, l.id, id)} className="mt-2 text-right">
                        <ConfirmButton message={`¿Eliminar la clase “${l.title}”?`} className="text-xs text-red-700 hover:underline">Eliminar clase</ConfirmButton>
                      </form>
                    </details>
                  </li>
                ))}
                {lessons.length === 0 && <li className="px-4 py-3 text-sm text-black/50">Sin clases todavía.</li>}
              </ol>
            </section>
          </div>
        </div>
      )}

      {/* ============================ PÁGINA DE VENTA ============================ */}
      {tab === "venta" && (
        <section className="card max-w-3xl space-y-4">
          <div>
            <h2 className="h2">Página de venta</h2>
            <p className="text-xs text-black/50">
              Arma la página con bloques. La caja de pago (precios, formas de pago y botón) se agrega sola a la derecha, y en celular aparece un botón
              fijo “Inscribirme”. Para un botón que lleve al pago, usa un bloque “Botón” con el enlace <code>#pagar</code>.
            </p>
          </div>
          <ActionForm action={saveSalesPage.bind(null, id)} className="space-y-4">
            <p className="rounded-lg bg-brand-soft p-3 text-sm text-black/70">
              La <strong>portada (16:9), la frase, la reseña y las 2 imágenes cuadradas</strong> se ponen en la pestaña{" "}
              <a href={`/admin/cursos/${id}?tab=datos`} className="link">Datos y precios</a>. Aquí puedes agregar, si quieres, más contenido debajo de la
              reseña: testimonios, preguntas frecuentes, videos, botones… Si no agregas nada, la página queda solo con la reseña.
            </p>
            <div>
              <label className="label">Contenido adicional (opcional)</label>
              <BlocksEditor name="sales_blocks" initial={course.sales_blocks ?? []} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button className="btn-primary">Guardar página de venta</button>
              <a href={`/inscripcion/${course.slug}`} target="_blank" className="link text-sm">Ver cómo quedó ↗</a>
            </div>
          </ActionForm>
          {!course.enrollment_open && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Este curso no está a la venta: la página no se ve en público. Márcalo “A la venta” en la pestaña “Datos y precios”.
            </p>
          )}
        </section>
      )}

      {/* ============================ DATOS ============================ */}
      {tab === "datos" && (
        <section className="card max-w-4xl">
          <ActionForm action={updateCourse.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
            <CourseFields course={course} wixPlans={await loadWixPlansSafe()} allCourses={await allCourses(supabase)} includedIds={await includedIds(supabase, id)} />
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="published" defaultChecked={course.published} /> Publicado (visible para alumnos inscritos)
            </label>
            <div className="sm:col-span-2"><button className="btn-primary">Guardar curso</button></div>
          </ActionForm>
          <details className="mt-6 rounded-lg border border-red-200 p-3">
            <summary className="cursor-pointer text-sm font-medium text-red-800">Cerrar o borrar este curso / evento / membresía</summary>
            <div className="mt-2 space-y-3 text-sm text-black/70">
              <p>
                <b>Para cerrarlo sin borrar nada:</b> arriba quita “A la venta” (ya no se puede comprar) y/o “Publicado” (los inscritos dejan de verlo) y da
                “Guardar curso”. Puedes volver a abrirlo cuando quieras.
              </p>
              <p>
                <b>Borrarlo definitivamente</b> elimina sus clases, materiales, módulos, cupones, chat e inscripciones ({enrollments.length}), y cancela los
                cobros automáticos de sus inscritos. Los alumnos conservan su cuenta y sus otros cursos; el historial de pagos se conserva. No se puede deshacer.
              </p>
              <ActionForm action={deleteCourse.bind(null, id)} className="flex flex-wrap items-end gap-2">
                <div>
                  <label className="label">Escribe BORRAR para confirmar</label>
                  <input name="confirm" className="input w-40" autoComplete="off" required />
                </div>
                <button className="btn-secondary border-red-300 text-red-700 hover:bg-red-50">Borrar definitivamente</button>
              </ActionForm>
            </div>
          </details>
        </section>
      )}

      {/* ============================ CUPONES ============================ */}
      {tab === "cupones" && <CouponsTab course={course} />}

      {/* ============================ INSCRITOS ============================ */}
      {tab === "inscritos" && (
        <section className="card">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="h2">
              Inscritos ({enrollments.filter((e) => e.enrollment_active).length}
              {course.capacity ? ` de ${course.capacity}` : ""} con acceso · {enrollments.length} en total)
            </h2>
            <div className="flex flex-wrap gap-2">
              <a href={`/admin/exportar?curso=${id}`} className="btn-secondary">Descargar lista (Excel)</a>
              <ActionForm action={notifyEnrolled.bind(null, id)}>
                <button className="btn-secondary">Reenviar información a todos</button>
              </ActionForm>
            </div>
          </div>
          <ul className="divide-y divide-black/5">
            {enrollments.map((e) => {
              const info = accessInfo(e);
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <Link href={`/admin/alumnos/${e.profile.id}`} className="link">{e.profile.full_name || e.profile.email}</Link>
                    <span className="ml-2 font-mono text-xs text-black/40">{ticketCode(e.id)}</span>
                    {e.profile.phone && <span className="ml-2 text-xs text-black/50">{e.profile.phone}</span>}
                  </span>
                  <Badge tone={info.tone}>{info.label}</Badge>
                </li>
              );
            })}
            {enrollments.length === 0 && <li className="py-2 text-sm text-black/50">Nadie inscrito aún.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}

async function allCourses(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"]) {
  const { data } = await supabase.from("courses").select("id, title, modality").order("title");
  return (data ?? []) as Pick<Course, "id" | "title" | "modality">[];
}

async function includedIds(supabase: Awaited<ReturnType<typeof requireAdmin>>["supabase"], id: string) {
  const { data } = await supabase.from("membership_items").select("course_id").eq("membership_id", id);
  return (data ?? []).map((i) => i.course_id as string);
}

function ModuleSelect({ modules, value }: { modules: CourseModule[]; value?: string | null }) {
  return (
    <select name="module_id" defaultValue={value ?? ""} className="input">
      <option value="">— Sin módulo —</option>
      {modules.map((m) => (
        <option key={m.id} value={m.id}>{m.title}</option>
      ))}
    </select>
  );
}

function ModuleFields({ m }: { m?: CourseModule }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_200px_80px]">
        <div>
          <label className="label">Nombre</label>
          <input name="title" defaultValue={m?.title ?? ""} className="input" required placeholder="Módulo 1: Fundamentos" />
        </div>
        <div>
          <label className="label">Abre el</label>
          <input type="datetime-local" name="starts_at" defaultValue={toDateTimeInput(m?.starts_at)} className="input" />
        </div>
        <div>
          <label className="label">Orden</label>
          <input type="number" name="position" defaultValue={m?.position ?? ""} className="input" />
        </div>
      </div>
      <details className="rounded-lg bg-black/[0.02] p-2">
        <summary className="text-xs text-black/60">Zoom propio de este módulo (opcional; si no, se usa el del curso)</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_160px]">
          <input name="zoom_url" type="url" defaultValue={m?.zoom_url ?? ""} className="input" placeholder="https://zoom.us/j/…" />
          <input name="zoom_passcode" defaultValue={m?.zoom_passcode ?? ""} className="input" placeholder="Código" />
        </div>
      </details>
      <div>
        <label className="label">Bienvenida e indicaciones del módulo</label>
        <BlocksEditor name="content_blocks" initial={m?.content_blocks ?? []} types={["text", "image", "video", "button", "list"]} />
      </div>
    </>
  );
}

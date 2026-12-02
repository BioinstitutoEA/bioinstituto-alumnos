import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { ConfirmButton } from "@/components/ConfirmButton";
import { accessInfo } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { toDateTimeInput } from "@/lib/format";
import type { Course, CourseLive, Enrollment, Lesson, Profile } from "@/lib/types";
import { addLessons, deleteLesson, updateCourse, updateLesson, updateLive } from "../../actions";
import { CourseFields } from "../CourseFields";

type Enr = Enrollment & { profile: Pick<Profile, "id" | "full_name" | "email"> };

export default async function CourseAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireAdmin();

  const { data: course } = await supabase.from("courses").select("*").eq("id", id).maybeSingle<Course>();
  if (!course) notFound();

  const [{ data: live }, { data: lessonsData }, { data: enr }] = await Promise.all([
    supabase.from("course_live").select("*").eq("course_id", id).maybeSingle<CourseLive>(),
    supabase.from("lessons").select("*").eq("course_id", id).order("position").order("created_at"),
    supabase.from("enrollments").select("*, enrollment_active, profile:profiles(id, full_name, email)").eq("course_id", id),
  ]);
  const lessons = (lessonsData ?? []) as Lesson[];
  const enrollments = ((enr ?? []) as Enr[]).sort((a, b) => (a.profile.full_name || "").localeCompare(b.profile.full_name || ""));

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/cursos" className="text-sm text-black/50 hover:text-black">← Cursos</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="h1">{course.title}</h1>
          <Link href={`/cursos/${course.slug}`} className="link text-sm">Ver como alumno ↗</Link>
          {course.enrollment_open && (
            <Link href={`/inscripcion/${course.slug}`} className="link text-sm">Página de inscripción ↗</Link>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          {/* ---------- Datos del curso ---------- */}
          <details className="card">
            <summary className="h2">Datos del curso</summary>
            <ActionForm action={updateCourse.bind(null, id)} className="mt-4 grid gap-3 sm:grid-cols-2">
              <CourseFields course={course} />
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="published" defaultChecked={course.published} /> Publicado (visible para alumnos inscritos)
              </label>
              <div className="sm:col-span-2"><button className="btn-primary">Guardar curso</button></div>
            </ActionForm>
          </details>

          {/* ---------- Zoom ---------- */}
          <section className="card">
            <h2 className="h2 mb-1">Clase en vivo (Zoom)</h2>
            <p className="mb-4 text-xs text-black/50">Solo lo ven los alumnos con acceso vigente.</p>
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
          </section>

          {/* ---------- Alumnos del curso ---------- */}
          <section className="card">
            <h2 className="h2 mb-3">Alumnos inscritos ({enrollments.length})</h2>
            <ul className="divide-y divide-black/5">
              {enrollments.map((e) => {
                const info = accessInfo(e);
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <Link href={`/admin/alumnos/${e.profile.id}`} className="link">{e.profile.full_name || e.profile.email}</Link>
                    <Badge tone={info.tone}>{info.label}</Badge>
                  </li>
                );
              })}
              {enrollments.length === 0 && <li className="py-2 text-sm text-black/50">Nadie inscrito aún. Inscribe alumnos desde su ficha.</li>}
            </ul>
          </section>
        </div>

        {/* ---------- Clases grabadas ---------- */}
        <section className="space-y-4">
          <div className="card">
            <h2 className="h2 mb-1">Agregar clases grabadas</h2>
            <p className="mb-4 text-xs text-black/50">
              Sube el video a YouTube como <strong>“No listado”</strong> y pega el enlace. Una clase por línea:
              <br />
              <code className="text-black/70">Clase 1: Introducción | https://youtu.be/xxxxxxxxxxx</code>
            </p>
            <ActionForm action={addLessons.bind(null, id)} className="grid gap-3 sm:grid-cols-2" resetOnSuccess>
              <div className="sm:col-span-2">
                <textarea name="lines" rows={5} required className="input font-mono text-xs" placeholder={"Clase 1: Introducción | https://youtu.be/...\nClase 2: Diagnóstico | https://youtu.be/..."} />
              </div>
              <div>
                <label className="label">Módulo (opcional)</label>
                <input name="module" className="input" placeholder="Módulo 1" />
              </div>
              <div>
                <label className="label">Fecha de grabación (opcional)</label>
                <input type="date" name="recorded_on" className="input" />
              </div>
              <div className="sm:col-span-2"><button className="btn-primary">Agregar clases</button></div>
            </ActionForm>
          </div>

          <div className="card p-0">
            <div className="border-b border-black/5 px-5 py-3 text-sm font-semibold">Clases ({lessons.length})</div>
            <ol>
              {lessons.map((l) => (
                <li key={l.id} className="border-b border-black/5 last:border-0">
                  <details className="px-5 py-3">
                    <summary className="flex items-center gap-3 text-sm">
                      <span className="w-6 text-black/40">{l.position}</span>
                      <span className="flex-1">
                        {l.module && <span className="text-black/40">{l.module} · </span>}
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
                        <input name="module" defaultValue={l.module ?? ""} className="input" />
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
              {lessons.length === 0 && <li className="px-5 py-3 text-sm text-black/50">Sin clases todavía.</li>}
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { ConfirmButton } from "@/components/ConfirmButton";
import { accessInfo, PLAN_LABEL } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { fmtDate, money, toDateInput } from "@/lib/format";
import type { Course, Enrollment, Payment, Profile } from "@/lib/types";
import { deleteEnrollment, deleteStudent, enrollStudent, registerPayment, sendAccessEmail, setEmailAsPassword, updateEnrollment, updateStudent } from "../../actions";
import { EnrollmentFields, ProviderSelect } from "../../EnrollmentFields";
import { PhoneInput } from "@/components/PhoneInput";

type Enr = Enrollment & { course: Pick<Course, "id" | "title" | "slug" | "installments_total"> };

export default async function StudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ creado?: string; aviso?: string }>;
}) {
  const { id } = await params;
  const { creado, aviso } = await searchParams;
  const { supabase } = await requireAdmin();

  const { data: student } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle<Profile>();
  if (!student) notFound();

  const [{ data: enr }, { data: pays }, { data: courses }] = await Promise.all([
    supabase.from("enrollments").select("*, enrollment_active, course:courses(id, title, slug, installments_total)").eq("user_id", id).order("created_at"),
    supabase.from("payments").select("*, course:courses(title)").eq("user_id", id).order("paid_at", { ascending: false }),
    supabase.from("courses").select("id, title").order("title"),
  ]);
  const enrollments = (enr ?? []) as Enr[];
  const payments = (pays ?? []) as (Payment & { course: { title: string } | null })[];
  const enrolledIds = new Set(enrollments.map((e) => e.course_id));

  return (
    <div className="space-y-6">
      <Link href="/admin/alumnos" className="text-sm text-black/50 hover:text-black">← Alumnos</Link>

      {creado && (
        <div className={`card text-sm ${creado === "correo" && aviso !== "enviado" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>
          {creado === "nuevo"
            ? "Alumno creado. Le enviamos un correo de invitación para crear su contraseña."
            : creado === "correo"
              ? `Alumno creado. Su usuario y su contraseña son su mismo correo (en minúsculas). ${
                  aviso === "enviado"
                    ? "Le enviamos un correo con sus datos de acceso."
                    : aviso === "error"
                      ? "No se pudo enviar el correo de bienvenida: avísale tú que entre en alumnos.bioinstitutoerikarias.com."
                      : "El correo de bienvenida no se envió porque el envío de correos de la plataforma no está configurado (SMTP en Netlify): avísale tú que entre en alumnos.bioinstitutoerikarias.com."
                }`
              : "Este correo ya tenía cuenta: se actualizaron sus datos (su contraseña no cambió y no se envió invitación nueva)."}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* ---------- Datos del alumno ---------- */}
        <section className="card h-fit space-y-4">
          <div>
            <h1 className="h2">{student.full_name || "(sin nombre)"}</h1>
            <p className="text-sm text-black/60">{student.email}</p>
            <p className="mt-1 text-xs text-black/50">
              Alta: {fmtDate(student.created_at)} · Última visita: {student.last_seen_at ? fmtDate(student.last_seen_at, true) : "nunca"}
            </p>
          </div>
          <ActionForm action={updateStudent.bind(null, id)} className="space-y-3">
            <div>
              <label className="label">Nombre completo</label>
              <input name="full_name" defaultValue={student.full_name} className="input" />
            </div>
            <div>
              <label className="label">Teléfono / WhatsApp</label>
              <PhoneInput defaultValue={student.phone} />
            </div>
            <button className="btn-secondary">Guardar datos</button>
          </ActionForm>
          <ActionForm action={sendAccessEmail.bind(null, id)}>
            <button className="btn-secondary w-full">Enviar correo de acceso / contraseña</button>
          </ActionForm>
          {student?.role !== "admin" && (
            <ActionForm action={setEmailAsPassword.bind(null, id)}>
              <button className="btn-secondary w-full">Usar su correo como contraseña</button>
              <p className="mt-1 text-xs text-black/50">Reemplaza su contraseña actual por su correo, sin enviarle nada. Úsalo si no le llega el correo.</p>
            </ActionForm>
          )}
          {student.role !== "admin" && (
            <details className="rounded-lg border border-red-200 p-3">
              <summary className="cursor-pointer text-sm font-medium text-red-800">Dar de baja y borrar alumno</summary>
              <div className="mt-2 space-y-2 text-xs text-black/70">
                <p>
                  Para quitarle solo un curso, usa “Retirar acceso” o “Quitar” en ese curso (a la derecha). Esto en cambio <b>borra su cuenta por completo</b>:
                  ya no podrá entrar, se quitan todas sus inscripciones y sus mensajes del chat, y se cancelan sus cobros automáticos. Su historial de pagos se
                  conserva. No se puede deshacer.
                </p>
                <ActionForm action={deleteStudent.bind(null, id)} className="space-y-2">
                  <label className="label">Para confirmar, escribe su correo: {student.email}</label>
                  <input name="confirm" className="input" autoComplete="off" required />
                  <button className="btn-secondary w-full border-red-300 text-red-700 hover:bg-red-50">Borrar alumno definitivamente</button>
                </ActionForm>
              </div>
            </details>
          )}
        </section>

        <div className="space-y-6">
          {/* ---------- Inscripciones ---------- */}
          <section className="space-y-4">
            <h2 className="h2">Cursos e inscripciones</h2>
            {enrollments.length === 0 && <p className="card text-sm text-black/60">Sin cursos todavía.</p>}
            {enrollments.map((e) => {
              const info = accessInfo(e);
              return (
                <div key={e.id} className="card space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Link href={`/admin/cursos/${e.course.id}`} className="link font-semibold">{e.course.title}</Link>
                      <div className="text-xs text-black/50">
                        {PLAN_LABEL[e.plan]} · {e.installments_paid} de {e.course.installments_total} mensualidades · origen: {e.source}
                        {e.notes && <> · <em>{e.notes}</em></>}
                      </div>
                    </div>
                    <Badge tone={info.tone}>{info.label}</Badge>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <details className="w-full rounded-lg border border-black/10 p-3">
                      <summary className="text-sm font-medium text-brand">Registrar pago</summary>
                      <ActionForm action={registerPayment.bind(null, e.id, id)} className="mt-3 grid gap-3 sm:grid-cols-5" resetOnSuccess>
                        <div>
                          <label className="label">Meses</label>
                          <input type="number" name="months" min={0} max={24} defaultValue={1} className="input" />
                        </div>
                        <div>
                          <label className="label">Monto</label>
                          <input type="number" step="0.01" name="amount" className="input" />
                        </div>
                        <div>
                          <label className="label">Moneda</label>
                          <select name="currency" className="input" defaultValue="MXN">
                            <option>MXN</option><option>USD</option><option>COP</option><option>PEN</option><option>EUR</option>
                          </select>
                        </div>
                        <div>
                          <label className="label">Medio</label>
                          <ProviderSelect />
                        </div>
                        <div>
                          <label className="label">Nota</label>
                          <input name="notes" className="input" />
                        </div>
                        <div className="sm:col-span-5">
                          <button className="btn-primary">Registrar y extender acceso</button>
                          <span className="ml-3 text-xs text-black/50">
                            Los meses se suman desde la fecha en que vence (aunque ya haya vencido): se respeta su día de pago. Para empezar desde hoy, cambia la fecha en “Editar acceso”. Al completar {e.course.installments_total} mensualidades el acceso queda de por vida.
                          </span>
                        </div>
                      </ActionForm>
                    </details>

                    <details className="w-full rounded-lg border border-black/10 p-3">
                      <summary className="text-sm font-medium text-brand">Editar acceso (pago completo, beca, fecha, retirar…)</summary>
                      <ActionForm action={updateEnrollment.bind(null, e.id, id)} className="mt-3 grid gap-3 sm:grid-cols-3">
                        <div>
                          <label className="label">Tipo de acceso</label>
                          <select name="plan" defaultValue={e.plan} className="input">
                            <option value="monthly">Mensualidades</option>
                            <option value="full">Pago completo (de por vida)</option>
                            <option value="scholarship">Beca</option>
                            <option value="courtesy">Cortesía</option>
                          </select>
                        </div>
                        <div>
                          <label className="label">Acceso hasta</label>
                          <input type="date" name="access_until" defaultValue={toDateInput(e.access_until)} className="input" />
                        </div>
                        <div>
                          <label className="label">Mensualidades pagadas</label>
                          <input type="number" min={0} name="installments_paid" defaultValue={e.installments_paid} className="input" />
                        </div>
                        <div>
                          <label className="label">Estado</label>
                          <select name="status" defaultValue={e.status} className="input">
                            <option value="active">Activo</option>
                            <option value="revoked">Retirar acceso</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="label">Notas internas</label>
                          <input name="notes" defaultValue={e.notes ?? ""} className="input" />
                        </div>
                        <label className="flex items-center gap-2 text-sm sm:col-span-3">
                          <input type="checkbox" name="paid_in_full" defaultChecked={e.paid_in_full} />
                          Acceso de por vida (curso pagado/terminado)
                        </label>
                        <div className="sm:col-span-3">
                          <button className="btn-primary">Guardar cambios</button>
                        </div>
                      </ActionForm>
                    </details>
                  </div>

                  <form action={deleteEnrollment.bind(null, e.id, id)} className="text-right">
                    <ConfirmButton message={`¿Eliminar la inscripción a “${e.course.title}”? El historial de pagos se conserva.`} className="text-xs text-red-700 hover:underline">
                      Eliminar inscripción
                    </ConfirmButton>
                  </form>
                </div>
              );
            })}

            <details className="card">
              <summary className="h2 text-brand">+ Inscribir a otro curso</summary>
              <ActionForm action={enrollStudent.bind(null, id)} className="mt-4 grid gap-3 sm:grid-cols-2" resetOnSuccess>
                <EnrollmentFields courses={(courses ?? []).filter((c) => !enrolledIds.has(c.id))} required />
                <div className="sm:col-span-2">
                  <button className="btn-primary">Inscribir</button>
                </div>
              </ActionForm>
            </details>
          </section>

          {/* ---------- Pagos ---------- */}
          <section className="card overflow-x-auto">
            <h2 className="h2 mb-3">Historial de pagos</h2>
            <table className="table">
              <thead><tr><th>Fecha</th><th>Curso</th><th>Meses</th><th>Monto</th><th>Medio</th><th>Nota</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td>{fmtDate(p.paid_at, true)}</td>
                    <td>{p.course?.title ?? "—"}</td>
                    <td>{p.months_covered}</td>
                    <td>{money(p.amount, p.currency)}</td>
                    <td>{p.provider}</td>
                    <td className="text-black/60">{p.notes ?? ""}</td>
                  </tr>
                ))}
                {payments.length === 0 && <tr><td colSpan={6} className="text-black/50">Sin pagos registrados.</td></tr>}
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { accessInfo, PLAN_LABEL } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import type { Course, Enrollment, Payment } from "@/lib/types";
import { openCardPortal, updateMyProfile } from "../actions";

export const metadata = { title: "Mi cuenta" };

export default async function AccountPage() {
  const { supabase, profile } = await requireUser();
  const [{ data: enr }, { data: pays }] = await Promise.all([
    supabase.from("enrollments").select("*, enrollment_active, course:courses(title, installments_total)").eq("user_id", profile.id),
    supabase.from("payments").select("*, course:courses(title)").eq("user_id", profile.id).order("paid_at", { ascending: false }),
  ]);
  const enrollments = (enr ?? []) as (Enrollment & { course: Pick<Course, "title" | "installments_total"> })[];
  const payments = (pays ?? []) as (Payment & { course: { title: string } | null })[];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
      <section className="card space-y-4">
        <h1 className="h2">Mis datos</h1>
        <ActionForm action={updateMyProfile} className="space-y-3">
          <div>
            <label className="label">Correo</label>
            <input className="input bg-black/[0.03]" value={profile.email} disabled />
          </div>
          <div>
            <label className="label" htmlFor="full_name">Nombre completo</label>
            <input className="input" id="full_name" name="full_name" defaultValue={profile.full_name} required />
          </div>
          <div>
            <label className="label" htmlFor="phone">Teléfono / WhatsApp</label>
            <input className="input" id="phone" name="phone" defaultValue={profile.phone ?? ""} />
          </div>
          <button className="btn-primary">Guardar</button>
        </ActionForm>
        <Link href="/nueva-contrasena" className="link text-sm">Cambiar contraseña</Link>
      </section>

      <div className="space-y-6">
        <section className="card">
          <h2 className="h2 mb-3">Mis accesos</h2>
          <ul className="divide-y divide-black/5">
            {enrollments.map((e) => {
              const info = accessInfo(e);
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <div className="font-medium">{e.course.title}</div>
                    <div className="text-xs text-black/50">
                      {PLAN_LABEL[e.plan]}
                      {e.plan === "monthly" && !e.paid_in_full && ` · ${e.installments_paid} de ${e.course.installments_total} mensualidades`}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {e.subscription_provider && !e.paid_in_full && (
                      <span className="text-xs text-black/50">Cobro automático: {e.subscription_provider === "stripe" ? "tarjeta" : e.subscription_provider === "mercadopago" ? "Mercado Pago" : e.subscription_provider === "paypal" ? "PayPal" : "Hotmart"}</span>
                    )}
                    {e.subscription_provider === "stripe" && !e.paid_in_full && (
                      <form action={openCardPortal.bind(null, e.id)}>
                        <button className="link text-xs">Actualizar tarjeta</button>
                      </form>
                    )}
                    <Badge tone={info.tone}>{info.label}</Badge>
                  </div>
                </li>
              );
            })}
            {enrollments.length === 0 && <li className="py-3 text-sm text-black/60">Sin cursos.</li>}
          </ul>
        </section>

        <section className="card">
          <h2 className="h2 mb-3">Mis pagos registrados</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Fecha</th><th>Curso</th><th>Meses</th><th>Monto</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td>{fmtDate(p.paid_at)}</td>
                    <td>{p.course?.title ?? "—"}</td>
                    <td>{p.months_covered}</td>
                    <td>{money(p.amount, p.currency)}</td>
                  </tr>
                ))}
                {payments.length === 0 && <tr><td colSpan={4} className="text-black/50">Sin pagos registrados.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

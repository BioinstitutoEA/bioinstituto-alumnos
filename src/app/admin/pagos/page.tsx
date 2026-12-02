import Link from "next/link";
import { Badge } from "@/components/Badge";
import { requireAdmin } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { PROVIDER_LABEL } from "@/lib/payments/config";
import { reprocessHotmart } from "../actions";

export const metadata = { title: "Pagos" };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export default async function PaymentsPage() {
  const { supabase } = await requireAdmin();
  const [{ data: payments }, { data: checkouts }, { data: events }] = await Promise.all([
    supabase.from("payments").select("*, profile:profiles(id, full_name, email), course:courses(title)").order("paid_at", { ascending: false }).limit(100),
    supabase.from("checkouts").select("*, course:courses(title)").neq("status", "paid").order("created_at", { ascending: false }).limit(30),
    supabase.from("webhook_events").select("id, provider, event_type, status, error, created_at").eq("status", "error").order("created_at", { ascending: false }).limit(30),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="h1">Pagos</h1>

      {(events ?? []).length > 0 && (
        <section className="card border-red-200">
          <h2 className="h2 mb-1 text-red-800">Avisos con error ({events!.length})</h2>
          <p className="mb-3 text-xs text-black/60">Pagos que llegaron pero no se pudieron aplicar. Corrige la causa y reprocesa (Hotmart), o inscribe al alumno manualmente.</p>
          <ul className="divide-y divide-black/5 text-sm">
            {(events as Any[]).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-medium">{PROVIDER_LABEL[e.provider] ?? e.provider}</span> · {e.event_type} · {fmtDate(e.created_at, true)}
                  <div className="text-xs text-red-700">{e.error}</div>
                </div>
                {e.provider === "hotmart" && (
                  <form action={reprocessHotmart.bind(null, e.id)}>
                    <button className="btn-secondary">Reprocesar</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card overflow-x-auto p-0">
        <h2 className="h2 px-5 pt-4">Pagos recibidos</h2>
        <table className="table mt-2">
          <thead><tr><th>Fecha</th><th>Alumno</th><th>Curso</th><th>Meses</th><th>Monto</th><th>Medio</th><th>Estado</th></tr></thead>
          <tbody>
            {(payments as Any[] ?? []).map((p) => (
              <tr key={p.id}>
                <td>{fmtDate(p.paid_at, true)}</td>
                <td>{p.profile ? <Link className="link" href={`/admin/alumnos/${p.profile.id}`}>{p.profile.full_name || p.profile.email}</Link> : "—"}</td>
                <td>{p.course?.title ?? "—"}</td>
                <td>{p.months_covered === 0 ? "Completo" : p.months_covered}</td>
                <td>{money(p.amount, p.currency)}</td>
                <td>{PROVIDER_LABEL[p.provider] ?? p.provider}</td>
                <td>{p.status === "refunded" ? <Badge tone="bad">Reembolsado</Badge> : <Badge tone="ok">Aprobado</Badge>}</td>
              </tr>
            ))}
            {(payments ?? []).length === 0 && <tr><td colSpan={7} className="text-black/50">Aún no hay pagos.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="card overflow-x-auto p-0">
        <h2 className="h2 px-5 pt-4">Pagos iniciados sin completar</h2>
        <p className="px-5 text-xs text-black/50">Personas que empezaron a pagar y no terminaron: útil para darles seguimiento por WhatsApp.</p>
        <table className="table mt-2">
          <thead><tr><th>Fecha</th><th>Nombre</th><th>Correo / WhatsApp</th><th>Curso</th><th>Opción</th><th>Medio</th><th>Estado</th></tr></thead>
          <tbody>
            {(checkouts as Any[] ?? []).map((c) => (
              <tr key={c.id}>
                <td>{fmtDate(c.created_at, true)}</td>
                <td>{c.full_name}</td>
                <td>{c.email}{c.phone ? ` · ${c.phone}` : ""}</td>
                <td>{c.course?.title}</td>
                <td>{c.kind === "full" ? "Completo" : "Mensual"} · {money(c.amount, c.currency)}</td>
                <td>{PROVIDER_LABEL[c.provider]}</td>
                <td><Badge tone={c.status === "failed" ? "bad" : "warn"}>{c.status === "pending" ? "Pendiente" : c.status === "failed" ? "Falló" : "Cancelado"}</Badge></td>
              </tr>
            ))}
            {(checkouts ?? []).length === 0 && <tr><td colSpan={7} className="text-black/50">Nada pendiente.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}

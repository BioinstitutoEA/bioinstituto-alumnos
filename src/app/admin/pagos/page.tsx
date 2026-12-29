import Link from "next/link";
import { Badge } from "@/components/Badge";
import { requireAdmin } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { PROVIDER_LABEL } from "@/lib/payments/config";
import { wixConfigured } from "@/lib/wix/api";
import type { SyncSummary } from "@/lib/wix/sync";
import { reprocessHotmart, reprocessWix, runWixSync } from "../actions";
import { ActionForm } from "@/components/ActionForm";
import { convertUp, fixedConfig, rateFor, readFx } from "@/lib/payments/fx";
import { recheckCheckout, recoverStripePayments, saveFx } from "./actions";

export const metadata = { title: "Pagos" };

const FX_TARGETS = [
  { cur: "MXN", name: "pesos", field: "", example: "18.50", note: "tarjetas de México y Mercado Pago" },
  { cur: "EUR", name: "euros", field: "eur_", example: "0.92", note: "tarjetas de Europa y PayPal" },
  { cur: "COP", name: "pesos colombianos", field: "cop_", example: "3900", note: "tarjetas de Colombia (PayPal no acepta esta moneda)" },
  { cur: "PEN", name: "soles peruanos", field: "pen_", example: "3.70", note: "tarjetas de Perú (PayPal no acepta esta moneda)" },
] as const;

/** Cobro en otras monedas (pesos, euros, pesos colombianos, soles) de los cursos en dólares. */
async function FxPanel() {
  const [{ fx, stored }, ...lives] = await Promise.all([readFx(), ...FX_TARGETS.map((t) => rateFor("USD", t.cur).catch(() => null))]);
  return (
    <section className="card">
      <h2 className="h2 mb-1">Cobro en otras monedas (cursos en dólares)</h2>
      <p className="mb-3 text-sm text-black/60">
        En los cursos en dólares, la página de pago ofrece también pagar en <b>pesos mexicanos</b>, <b>euros</b>, <b>pesos colombianos</b> y <b>soles peruanos</b>.
        El precio se calcula con estos tipos de cambio y se redondea hacia arriba (al peso, euro o sol; en pesos colombianos, a la centena). En una mensualidad, el monto queda fijo desde que la persona se inscribe.
      </p>
      {!stored && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Falta correr el SQL 0008 (tipo de cambio) en Supabase. Mientras tanto se usa el tipo de cambio automático.</p>}
      <ActionForm action={saveFx} className="space-y-4">
        {FX_TARGETS.map((t, i) => {
          const live = lives[i];
          const cfg = fixedConfig(fx, t.cur);
          return (
            <fieldset key={t.cur} className="space-y-2 rounded-lg border border-black/10 p-3">
              <legend className="px-1 text-sm font-medium">En {t.name} ({t.cur}) · {t.note}</legend>
              <p className="text-sm">
                {live ? (
                  <>
                    Hoy: <b>1 USD = {live.rate.toFixed(t.cur === "EUR" || t.cur === "PEN" ? 4 : 2)} {t.cur}</b>
                    {live.source === "auto" ? ` (automático${live.margin ? `, con ajuste de ${live.margin} %` : ""}${live.at ? `, actualizado ${fmtDate(live.at, true)}` : ""})` : " (fijo)"}.
                    {" "}Ejemplo: {money(100, "USD")} → {money(convertUp(100, live.rate, t.cur), t.cur)}.
                  </>
                ) : (
                  <span className="text-red-700">No se pudo consultar el tipo de cambio. Pon uno fijo para que siempre aparezca la opción en {t.name}.</span>
                )}
              </p>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" name={`${t.field}mode`} value="auto" defaultChecked={cfg.mode === "auto"} />
                  <span><b>Automático</b> (tipo de cambio del día)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name={`${t.field}mode`} value="fixed" defaultChecked={cfg.mode === "fixed"} />
                  <span><b>Fijo</b></span>
                </label>
              </div>
              <div className="max-w-xs">
                <label className="label">Tipo de cambio fijo ({t.name} por 1 dólar)</label>
                <input name={`${t.field}fixed_rate`} type="number" step="0.0001" min={0} defaultValue={cfg.fixed ?? ""} className="input" placeholder={`p. ej. ${t.example}`} />
              </div>
            </fieldset>
          );
        })}
        <div className="flex flex-wrap items-end gap-3">
          <div className="max-w-xs">
            <label className="label">Ajuste en automático (%)</label>
            <input name="margin_percent" type="number" step="0.1" min={-20} max={50} defaultValue={fx.margin_percent ?? 0} className="input" />
            <p className="mt-1 text-xs text-black/50">Opcional, para todas las monedas en automático. P. ej. 3 = cobra 3 % más que el tipo de cambio del día.</p>
          </div>
          <button className="btn-primary">Guardar</button>
        </div>
      </ActionForm>
    </section>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export default async function PaymentsPage() {
  const { supabase } = await requireAdmin();
  const [{ data: payments }, { data: state }, { data: events }, { data: checkouts }] = await Promise.all([
    supabase.from("payments").select("*, profile:profiles(id, full_name, email), course:courses(title)").order("paid_at", { ascending: false }).limit(100),
    supabase.from("sync_state").select("value, updated_at").eq("key", "wix").maybeSingle(),
    supabase.from("webhook_events").select("id, provider, event_type, status, error, created_at").eq("status", "error").order("created_at", { ascending: false }).limit(30),
    supabase.from("checkouts").select("*, course:courses(title)").neq("status", "paid").order("created_at", { ascending: false }).limit(30),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="h1">Pagos</h1>

      <FxPanel />

      <WixPanel last={(state?.value ?? null) as SyncSummary | null} />

      {process.env.STRIPE_SECRET_KEY && (
        <section className="card space-y-2">
          <h2 className="h2">Recuperar cobros de Stripe</h2>
          <p className="text-sm text-black/60">
            Si Stripe te avisó que el webhook falló o lo desactivó, algunos pagos (compras o mensualidades) pueden no haberse registrado.
            Este botón le pregunta a Stripe por los cobros de los últimos 30 días y registra los que falten: el alumno recupera su acceso.
            Es seguro presionarlo varias veces; un pago nunca se aplica dos veces.
          </p>
          <ActionForm action={recoverStripePayments}>
            <button className="btn-primary">Recuperar cobros de los últimos 30 días</button>
          </ActionForm>
        </section>
      )}

      {(events ?? []).length > 0 && (
        <section className="card border-red-200">
          <h2 className="h2 mb-1 text-red-800">Avisos con error ({events!.length})</h2>
          <p className="mb-3 text-xs text-black/60">Pagos que no se pudieron abrir o aplicar. El texto en rojo es la respuesta exacta del medio de pago: si no la entiendes, mándasela a soporte. Si alguien sí pagó y no quedó inscrito, inscríbelo manualmente.</p>
          <ul className="divide-y divide-black/5 text-sm">
            {(events as Any[]).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-medium">{PROVIDER_LABEL[e.provider] ?? e.provider}</span> · {e.event_type} · {fmtDate(e.created_at, true)}
                  <div className="text-xs text-red-700">{e.error}</div>
                </div>
                {(e.provider === "hotmart" || e.provider === "wix") && (
                  <form action={(e.provider === "wix" ? reprocessWix : reprocessHotmart).bind(null, e.id)}>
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
        <p className="px-5 text-xs text-black/50">Personas que empezaron a pagar en la plataforma y no terminaron: útil para darles seguimiento por WhatsApp. Si alguien dice que sí pagó, usa <b>Revisar pago</b>: se le pregunta a Stripe / Mercado Pago y, si el cobro existe, se inscribe y le llega su correo de acceso.</p>
        <table className="table mt-2">
          <thead><tr><th>Fecha</th><th>Nombre</th><th>Correo / WhatsApp</th><th>Curso o evento</th><th>Opción</th><th>Medio</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {(checkouts as Any[] ?? []).map((c) => (
              <tr key={c.id}>
                <td>{fmtDate(c.created_at, true)}</td>
                <td>{c.full_name}</td>
                <td>{c.email}{c.phone ? ` · ${c.phone}` : ""}</td>
                <td>{c.course?.title}</td>
                <td>{c.kind === "full" ? "Completo" : c.kind === "renewal" ? `Pago de vencido (${c.months ?? 1} mes${(c.months ?? 1) > 1 ? "es" : ""})` : "Mensual"} · {money(c.amount, c.currency)}</td>
                <td>{PROVIDER_LABEL[c.provider]}</td>
                <td><Badge tone={c.status === "failed" ? "bad" : "warn"}>{c.status === "pending" ? "Pendiente" : c.status === "failed" ? "Falló" : "Cancelado"}</Badge></td>
                <td>
                  {c.status === "pending" && (c.provider === "stripe" || c.provider === "mercadopago") && (
                    <form action={recheckCheckout.bind(null, c.id)}>
                      <button className="btn-secondary whitespace-nowrap">Revisar pago</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
            {(checkouts ?? []).length === 0 && <tr><td colSpan={8} className="text-black/50">Nada pendiente.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function WixPanel({ last }: { last: SyncSummary | null }) {
  const configured = wixConfigured();
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="h2">Sincronización con Wix (erikarias.com)</h2>
          <p className="text-xs text-black/60">
            Se revisa sola cada 15 minutos y al instante cuando Wix avisa de una compra. Cada pago de un plan vinculado a un curso
            crea la cuenta del alumno (si no existe), lo inscribe y extiende su acceso.
          </p>
        </div>
        {configured && (
          <div className="flex flex-wrap gap-2">
            <form action={runWixSync.bind(null, "quick")}><button className="btn-primary">Sincronizar ahora</button></form>
            <form action={runWixSync.bind(null, "full")}><button className="btn-secondary">Importar historial completo</button></form>
          </div>
        )}
      </div>
      {!configured ? (
        <p className="text-sm text-amber-800">Falta configurar la API key de Wix (WIX_API_KEY y WIX_SITE_ID) en Netlify.</p>
      ) : last ? (
        <p className="text-sm">
          Última revisión: <strong>{fmtDate(last.at, true)}</strong> ({last.mode === "full" ? "historial completo" : "rápida"}) ·{" "}
          {last.orders} pedidos revisados · {last.processed} aplicados ·{" "}
          {last.errors > 0 ? <span className="text-red-700">{last.errors} con error</span> : "sin errores"}
          {last.message && <span className="block text-xs text-black/60">{last.message}</span>}
        </p>
      ) : (
        <p className="text-sm text-black/60">Aún no se ha sincronizado.</p>
      )}
    </section>
  );
}

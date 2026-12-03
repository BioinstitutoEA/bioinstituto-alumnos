import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { addMonths, subscriptionMarginMs } from "@/lib/payments/config";
import { fulfillPayment, revokeForRefund } from "@/lib/payments/fulfill";
import { getContact, getOrder, listAllOrders, listOrders, wixConfigured, type WixOrder } from "./api";

/*
 * Cómo se traduce un pedido de Wix Pricing Plans a la academia
 * ------------------------------------------------------------
 * · Plan con cobro recurrente: cada ciclo pagado = una mensualidad. El acceso llega hasta
 *   el final del ciclo pagado (+ margen técnico). Si el cobro siguiente falla, no se registra
 *   y el acceso se vence solo, sin días de gracia.
 * · Plan de pago único por un periodo (p. ej. 12 meses): cuenta como N mensualidades de una vez
 *   y da acceso hasta la fecha de fin del plan.
 * · Plan de pago único sin vencimiento, o plan gratis: curso completo (acceso de por vida).
 * · Al juntar tantas mensualidades como tiene el curso ("Mensualidades del curso completo"),
 *   el alumno queda con acceso de por vida, como con cualquier otro pago.
 * · Reembolso en Wix: se retira el acceso. Cancelación inmediata o pausa: se corta el acceso
 *   de la mensualidad ligada a ese pedido.
 */

type CourseRef = { id: string; title: string; wix_plan_ids: string[] };
type Unit = { key: string; months: number; kind: "monthly" | "full"; amount: number | null; currency: string; paidAt: Date; periodEnd: Date | null };

const DAY = 86_400_000;

function monthsOf(d?: { count?: number; unit?: string }) {
  const n = Math.max(1, d?.count ?? 1);
  switch (d?.unit) {
    case "YEAR": return n * 12;
    case "WEEK": return Math.max(1, Math.round(n / 4));
    case "DAY": return Math.max(1, Math.round(n / 30));
    default: return n;
  }
}

function priceForCycle(order: WixOrder, cycle: number) {
  const prices = order.pricing?.prices ?? [];
  const p =
    prices.find((x) => {
      const from = x.duration?.cycleFrom ?? 1;
      const n = x.duration?.numberOfCycles;
      return cycle >= from && (!n || cycle < from + n);
    }) ?? prices[0];
  const total = p?.price?.total != null ? Number(p.price.total) : null;
  return { amount: Number.isFinite(total) ? total : null, currency: (p?.price?.currency ?? "USD").toUpperCase() };
}

function monthsBetween(a: Date, b: Date) {
  let m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (addMonths(a, m).getTime() > b.getTime() + DAY) m -= 1; // tolerancia de 1 día por horarios
  return Math.max(0, m);
}

/** Qué pagos representa el pedido (cada uno con su clave estable para no aplicarlo dos veces). */
export function unitsForOrder(order: WixOrder): Unit[] {
  const pricing = order.pricing ?? {};
  const start = order.startDate ? new Date(order.startDate) : order.createdDate ? new Date(order.createdDate) : new Date();
  const end = order.endDate ? new Date(order.endDate) : null;
  const free = order.lastPaymentStatus === "NOT_APPLICABLE" && !order.wixPayOrderId;

  if (pricing.subscription) {
    const cm = monthsOf(pricing.subscription.cycleDuration);
    let paid: number;
    if (order.currentCycle?.index != null) {
      paid = order.currentCycle.index; // 0 = periodo de prueba: aún sin pagos
    } else if (order.status === "ENDED" && (pricing.subscription.cycleCount ?? 0) > 0) {
      paid = pricing.subscription.cycleCount!;
    } else if (end) {
      paid = Math.floor(monthsBetween(start, end) / cm); // historial: se estima por fechas
    } else {
      paid = 0;
    }
    if (free) return paid > 0 ? [{ key: "full", months: 0, kind: "full", amount: 0, currency: "USD", paidAt: start, periodEnd: null }] : [];
    const units: Unit[] = [];
    for (let i = 1; i <= paid; i++) {
      const current = order.currentCycle?.index === i && order.currentCycle.endedDate;
      let periodEnd = current ? new Date(order.currentCycle!.endedDate!) : addMonths(start, i * cm);
      if (end && periodEnd > end) periodEnd = end;
      units.push({ key: `c${i}`, months: cm, kind: "monthly", ...priceForCycle(order, i), paidAt: addMonths(start, (i - 1) * cm), periodEnd });
    }
    return units;
  }

  const { amount, currency } = priceForCycle(order, 1);
  if (pricing.singlePaymentForDuration && !free) {
    const months = monthsOf(pricing.singlePaymentForDuration);
    return [{ key: "single", months, kind: "monthly", amount, currency, paidAt: start, periodEnd: end ?? addMonths(start, months) }];
  }
  // Pago único sin vencimiento, o plan gratis → curso completo.
  return [{ key: "full", months: 0, kind: "full", amount: free ? 0 : amount, currency, paidAt: start, periodEnd: null }];
}

async function coursesByPlan(): Promise<Map<string, CourseRef[]>> {
  const { data, error } = await createAdminClient().from("courses").select("id, title, wix_plan_ids").neq("wix_plan_ids", "{}");
  if (error) throw error;
  const map = new Map<string, CourseRef[]>();
  for (const c of (data ?? []) as CourseRef[]) for (const p of c.wix_plan_ids ?? []) map.set(p, [...(map.get(p) ?? []), c]);
  return map;
}

/** Corta el acceso mensual ligado a este pedido (cancelación inmediata, pausa). */
async function cutAccess(order: WixOrder, at: Date) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("enrollments")
    .select("id, access_until")
    .eq("subscription_provider", "wix")
    .eq("subscription_id", order.id)
    .eq("paid_in_full", false)
    .eq("plan", "monthly");
  for (const e of data ?? []) {
    if (!e.access_until || new Date(e.access_until) > at) {
      await admin.from("enrollments").update({ access_until: at.toISOString() }).eq("id", e.id);
    }
  }
}

/** Alarga (nunca acorta) el acceso ligado al pedido: cubre reanudaciones y fechas pospuestas en Wix. */
async function extendAccess(order: WixOrder, until: Date) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("enrollments")
    .select("id, access_until")
    .eq("subscription_provider", "wix")
    .eq("subscription_id", order.id)
    .eq("paid_in_full", false);
  for (const e of data ?? []) {
    if (!e.access_until || new Date(e.access_until) < until) {
      await admin.from("enrollments").update({ access_until: until.toISOString(), status: "active" }).eq("id", e.id);
    }
  }
}

export type OrderResult = "processed" | "ignored";

/** Aplica un pedido de Wix a la academia. Se puede llamar las veces que sea: no duplica nada. */
export async function syncOrder(order: WixOrder, plans?: Map<string, CourseRef[]>): Promise<OrderResult> {
  const courses = (plans ?? (await coursesByPlan())).get(order.planId) ?? [];
  if (!courses.length) return "ignored"; // plan no vinculado a ningún curso
  if (["UNDEFINED", "DRAFT", "PENDING"].includes(order.status)) return "ignored";
  const admin = createAdminClient();
  const margin = subscriptionMarginMs();

  if (order.lastPaymentStatus === "REFUNDED") {
    const { data } = await admin.from("payments").select("external_id").eq("provider", "wix").like("external_id", `${order.id}/%`);
    const ok = await revokeForRefund("wix", (data ?? []).map((p) => p.external_id as string), "reembolso en Wix");
    return ok ? "processed" : "ignored";
  }

  const paidOrFree = order.lastPaymentStatus === "PAID" || order.lastPaymentStatus === "NOT_APPLICABLE";
  if (paidOrFree) {
    const units = unitsForOrder(order);
    const wanted = courses.flatMap((c) => units.map((u) => ({ course: c, unit: u, ext: `${order.id}/${c.id}/${u.key}` })));
    const { data: have } = await admin.from("payments").select("external_id").eq("provider", "wix").like("external_id", `${order.id}/%`);
    const done = new Set((have ?? []).map((p) => p.external_id as string));
    const missing = wanted.filter((w) => !done.has(w.ext));

    if (missing.length) {
      if (!order.buyer?.contactId) throw new Error(`El pedido ${order.id} (${order.planName}) no tiene contacto en Wix.`);
      const buyer = await getContact(order.buyer.contactId);
      if (!buyer.email) throw new Error(`El contacto del pedido ${order.id} (${order.planName}) no tiene correo en Wix.`);
      for (const m of missing) {
        await fulfillPayment({
          provider: "wix",
          courseId: m.course.id,
          email: buyer.email,
          fullName: buyer.fullName,
          phone: buyer.phone,
          kind: m.unit.kind,
          months: m.unit.months,
          externalPaymentId: m.ext,
          amount: m.unit.amount,
          currency: m.unit.currency,
          paidAt: m.unit.paidAt,
          accessUntil: m.unit.periodEnd ? new Date(m.unit.periodEnd.getTime() + margin) : null,
          subscriptionId: order.id,
          raw: { order: order.id, plan: order.planName, unit: m.unit.key, status: order.status },
          silent: order.status !== "ACTIVE", // historial: sin correos de confirmación
        });
      }
    }

    // Pedido vigente y pagado: el acceso llega al fin del ciclo actual (cubre reanudaciones / fechas pospuestas).
    const until = order.currentCycle?.endedDate ?? (order.pricing?.singlePaymentForDuration ? order.endDate : null);
    if (order.status === "ACTIVE" && until) await extendAccess(order, new Date(new Date(until).getTime() + margin));
  }

  if (order.status === "PAUSED") await cutAccess(order, new Date());
  if (order.status === "CANCELED" && order.cancellation?.effectiveAt === "IMMEDIATELY") {
    await cutAccess(order, order.endDate ? new Date(Math.min(Date.now(), new Date(order.endDate).getTime())) : new Date());
  }
  return "processed";
}

// ---------- Errores visibles en Admin → Pagos ----------

async function recordIssue(order: WixOrder, message: string) {
  await createAdminClient()
    .from("webhook_events")
    .upsert(
      {
        provider: "wix",
        event_id: `order:${order.id}`,
        event_type: order.planName ?? "pedido",
        payload: { orderId: order.id, planId: order.planId, planName: order.planName, status: order.status, payment: order.lastPaymentStatus },
        status: "error",
        error: message,
      },
      { onConflict: "provider,event_id" },
    );
}

async function clearIssue(orderId: string) {
  await createAdminClient()
    .from("webhook_events")
    .update({ status: "processed", error: null })
    .eq("provider", "wix")
    .eq("event_id", `order:${orderId}`)
    .eq("status", "error");
}

export type SyncSummary = {
  at: string;
  mode: "quick" | "full";
  orders: number;
  processed: number;
  errors: number;
  partial: boolean;
  message?: string;
};

/**
 * Revisa los pedidos de los planes vinculados.
 *  · quick (cada 15 min y al recibir aviso de Wix): pedidos vigentes + los 50 terminados más recientes
 *    + los pedidos de alumnos que hoy tienen acceso mensual por Wix.
 *  · full (botón "Importar historial"): todos los pedidos de esos planes, también los antiguos.
 */
export async function syncWix(mode: "quick" | "full" = "quick", budgetMs = 20_000): Promise<SyncSummary> {
  const started = Date.now();
  const summary: SyncSummary = { at: new Date().toISOString(), mode, orders: 0, processed: 0, errors: 0, partial: false };
  const admin = createAdminClient();

  try {
    if (!wixConfigured()) throw new Error("Falta configurar WIX_API_KEY y WIX_SITE_ID en Netlify.");
    const plans = await coursesByPlan();
    const planIds = [...plans.keys()];
    if (!planIds.length) {
      summary.message = "Ningún curso tiene planes de Wix vinculados todavía.";
    } else {
      const byId = new Map<string, WixOrder>();
      const add = (list: WixOrder[]) => list.forEach((o) => byId.set(o.id, o));
      if (mode === "full") {
        add(await listAllOrders(planIds, ["ACTIVE", "PAUSED", "ENDED", "CANCELED"]));
      } else {
        add(await listAllOrders(planIds, ["ACTIVE", "PAUSED"]));
        add(await listOrders({ planIds, statuses: ["ENDED", "CANCELED"], sortByEndDesc: true }));
        // Alumnos con mensualidad de Wix que siguen con acceso: confirmar que su pedido sigue vigente.
        const { data: linked } = await admin
          .from("enrollments")
          .select("subscription_id")
          .eq("subscription_provider", "wix")
          .eq("paid_in_full", false)
          .gt("access_until", new Date(Date.now() - DAY).toISOString());
        for (const id of new Set((linked ?? []).map((e) => e.subscription_id as string))) {
          if (!byId.has(id)) {
            const o = await getOrder(id);
            if (o) byId.set(id, o);
          }
        }
      }

      const orders = [...byId.values()];
      summary.orders = orders.length;
      for (const order of orders) {
        if (Date.now() - started > budgetMs) {
          summary.partial = true;
          break;
        }
        try {
          if ((await syncOrder(order, plans)) === "processed") summary.processed++;
          await clearIssue(order.id);
        } catch (e) {
          summary.errors++;
          await recordIssue(order, e instanceof Error ? e.message : String(e));
        }
      }
      if (summary.partial) summary.message = "Quedaron pedidos pendientes por tiempo: vuelve a ejecutar la sincronización para continuar.";
    }
  } catch (e) {
    summary.errors++;
    summary.message = e instanceof Error ? e.message : String(e);
  }

  await admin.from("sync_state").upsert({ key: "wix", value: summary, updated_at: new Date().toISOString() });
  return summary;
}

/** Reprocesa un pedido concreto (botón en Admin → Pagos). */
export async function resyncOrder(orderId: string) {
  const order = await getOrder(orderId);
  if (!order) throw new Error("Wix ya no tiene ese pedido.");
  try {
    const r = await syncOrder(order);
    await clearIssue(order.id);
    return r;
  } catch (e) {
    await recordIssue(order, e instanceof Error ? e.message : String(e));
    throw e;
  }
}

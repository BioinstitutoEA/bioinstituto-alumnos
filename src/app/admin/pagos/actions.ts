"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import type { FxSettings } from "@/lib/payments/fx";
import type { ActionResult } from "@/lib/types";

const missing = (msg: string) => (msg.includes("fx") ? "Falta correr el SQL 0008 (tipo de cambio) en Supabase." : msg);

/** Guarda cómo se calcula el precio en otras monedas (pesos, euros, pesos colombianos, soles) de los cursos en dólares. */
export async function saveFx(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const num = (k: string) => Number(String(fd.get(k) ?? "").replace(",", "."));
  // Campos del formulario por moneda (los de pesos mexicanos no llevan prefijo, por compatibilidad).
  const targets = [
    { field: "", name: "Pesos", example: "18.50", range: [1, 100] },
    { field: "eur_", name: "Euros", example: "0.92", range: [0.3, 3] },
    { field: "cop_", name: "Pesos colombianos", example: "3900", range: [1000, 15000] },
    { field: "pen_", name: "Soles", example: "3.70", range: [1.5, 10] },
  ] as const;
  const margin = num("margin_percent") || 0;
  const round4 = (n: number) => (n > 0 ? Math.round(n * 10000) / 10000 : null);
  const values: Record<string, unknown> = {};
  for (const t of targets) {
    const mode = fd.get(`${t.field}mode`) === "fixed" ? "fixed" : "auto";
    const fixed = num(`${t.field}fixed_rate`);
    if (mode === "fixed" && !(fixed > t.range[0] && fixed < t.range[1])) {
      return { error: `${t.name}: escribe el tipo de cambio fijo, por ejemplo ${t.example} (por 1 dólar).` };
    }
    values[`${t.field}mode`] = mode;
    values[`${t.field}fixed_rate`] = round4(fixed);
  }
  if (margin < -20 || margin > 50) return { error: "El ajuste debe estar entre -20 % y 50 %." };

  const { data, error: readErr } = await supabase.from("site_settings").select("fx").eq("id", 1).maybeSingle<{ fx: FxSettings | null }>();
  if (readErr) return { error: missing(readErr.message) };
  const fx: FxSettings = { ...(data?.fx ?? {}), ...values, margin_percent: Math.round(margin * 100) / 100 };
  const { error } = await supabase.from("site_settings").upsert({ id: 1, fx });
  if (error) return { error: missing(error.message) };
  revalidatePath("/admin/pagos");
  return { ok: "Tipo de cambio guardado. Los precios en otras monedas ya usan estos valores." };
}

/** Pregunta al medio de pago si un intento pendiente ya se cobró y, si sí, inscribe al alumno. */
export async function recheckCheckout(checkoutId: string) {
  await assertAdmin();
  const { getCheckout } = await import("@/lib/payments/fulfill");
  const { confirmCheckout } = await import("@/lib/payments/confirm");
  const checkout = await getCheckout(checkoutId);
  if (checkout) await confirmCheckout(checkout, { force: true });
  revalidatePath("/admin/pagos");
}

/**
 * Recupera los cobros de Stripe de los últimos 30 días que la plataforma no registró
 * (por ejemplo, si el webhook de Stripe estuvo desactivado o con la llave equivocada).
 * Es seguro repetirlo: un pago ya registrado no se aplica dos veces.
 * Trabaja ~8 s por vuelta (Netlify corta a los ~10 s): si quedan pendientes, se vuelve a presionar.
 */
export async function recoverStripePayments(_: ActionResult): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  if (!process.env.STRIPE_SECRET_KEY) return { error: "Stripe no está configurado." };
  const { stripe } = await import("@/lib/payments/stripe");
  const { handleStripeEvent } = await import("@/lib/payments/handlers/stripe");
  type Ev = Parameters<typeof handleStripeEvent>[0];
  const started = Date.now();
  const since = Math.floor(Date.now() / 1000) - 30 * 86_400;
  const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);

  const candidates: { externalId: string; created: number; event: Ev }[] = [];
  try {
    for await (const s of stripe().checkout.sessions.list({ created: { gte: since }, limit: 100 })) {
      if (s.mode === "payment" && s.payment_status === "paid")
        candidates.push({ externalId: idOf(s.payment_intent) ?? s.id, created: s.created, event: { type: "checkout.session.completed", data: { object: s } } as unknown as Ev });
      if (candidates.length > 400 || Date.now() - started > 4_000) break;
    }
    for await (const inv of stripe().invoices.list({ status: "paid", created: { gte: since }, limit: 100 })) {
      if (inv.id && inv.amount_paid > 0 && inv.parent?.subscription_details)
        candidates.push({ externalId: inv.id, created: inv.created, event: { type: "invoice.paid", data: { object: inv } } as unknown as Ev });
      if (candidates.length > 800 || Date.now() - started > 5_000) break;
    }
  } catch (e) {
    return { error: `No se pudo consultar Stripe: ${String(e instanceof Error ? e.message : e).slice(0, 200)}` };
  }

  // Solo los que aún no están registrados.
  const done = new Set<string>();
  for (let i = 0; i < candidates.length; i += 200) {
    const { data } = await supabase
      .from("payments")
      .select("external_id")
      .eq("provider", "stripe")
      .in("external_id", candidates.slice(i, i + 200).map((c) => c.externalId));
    for (const p of data ?? []) done.add(p.external_id as string);
  }
  const todo = candidates.filter((c) => !done.has(c.externalId)).sort((a, b) => a.created - b.created);

  let applied = 0;
  let other = 0;
  let failed = 0;
  let left = 0;
  for (const c of todo) {
    if (Date.now() - started > 8_000) {
      left++;
      continue;
    }
    try {
      if ((await handleStripeEvent(c.event)) === "processed") applied++;
      else other++;
    } catch (e) {
      failed++;
      console.error("recoverStripePayments", c.externalId, e);
    }
  }
  revalidatePath("/admin/pagos");
  const parts = [
    `${candidates.length} cobros de Stripe revisados (últimos 30 días)`,
    `${done.size} ya estaban registrados`,
    `${applied} recuperados ahora`,
  ];
  if (other) parts.push(`${other} no son de la plataforma (otros cobros de tu cuenta de Stripe)`);
  if (failed) parts.push(`${failed} con error`);
  if (left) parts.push(`faltan ${left}: vuelve a presionar el botón`);
  return failed ? { error: parts.join(" · ") } : { ok: parts.join(" · ") + "." };
}

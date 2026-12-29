"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { renewState } from "@/lib/access";
import { enabledProviders, minOnlineAmount, providerTakesCurrency, subscriptionMarginMs, type PayProvider } from "@/lib/payments/config";
import type { CheckoutRow } from "@/lib/payments/fulfill";
import { renewalQuote } from "@/lib/payments/renewal";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult, Course, Enrollment } from "@/lib/types";

/** El alumno paga su mensualidad vencida (o la siguiente, por adelantado) desde la plataforma. */
export async function startRenewal(enrollmentId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { profile } = await requireUser();
  const provider = String(fd.get("provider") ?? "") as PayProvider;
  const admin = createAdminClient();

  const { data: e } = await admin
    .from("enrollments")
    .select("*, enrollment_active")
    .eq("id", enrollmentId)
    .eq("user_id", profile.id)
    .maybeSingle<Enrollment>();
  if (!e || !renewState(e)) redirect("/");
  const { data: course } = await admin.from("courses").select("*").eq("id", e.course_id).single<Course>();
  if (!course) redirect("/");

  const quote = await renewalQuote(e, course);
  if (!quote) return { error: "No pudimos calcular tu mensualidad. Escríbenos y te ayudamos." };
  if (!enabledProviders().includes(provider) || !providerTakesCurrency(provider, quote.currency)) return { error: "Elige una forma de pago." };
  if (quote.total < minOnlineAmount(quote.currency)) return { error: "El monto es demasiado bajo para cobrarse en línea. Escríbenos." };

  const { data: checkout, error } = await admin
    .from("checkouts")
    .insert({
      course_id: course.id,
      kind: "renewal",
      provider,
      email: profile.email,
      full_name: profile.full_name,
      phone: profile.phone,
      amount: quote.total,
      currency: quote.currency,
      months: quote.months,
      enrollment_id: e.id,
      user_id: profile.id,
    })
    .select("*")
    .single<CheckoutRow>();
  if (error || !checkout) {
    console.error("startRenewal checkout", error?.message);
    await logError(provider, `renovar:${e.id}:${Date.now()}`, profile.email, `${error?.message ?? "?"} (¿falta correr el SQL 0014?)`);
    return { error: "El pago en línea no está disponible en este momento. Escríbenos y te ayudamos." };
  }

  let url: string;
  try {
    let res: { url: string; ref: string };
    if (provider === "stripe") {
      const { createStripeRenewal } = await import("@/lib/payments/stripe");
      // El cobro automático cae en la fecha pactada (el margen solo existe para que no se bloquee mientras se cobra).
      const anchor = new Date(Math.max(quote.until.getTime() - subscriptionMarginMs(), Date.now() + 2 * 86_400_000));
      res = await createStripeRenewal(checkout, course, { anchor, completes: quote.completes, monthly: quote.monthly });
    } else if (provider === "mercadopago") {
      const { createMpCheckout } = await import("@/lib/payments/mercadopago");
      res = await createMpCheckout(checkout, course);
    } else {
      const { createPaypalCheckout } = await import("@/lib/payments/paypal");
      res = await createPaypalCheckout(checkout, course);
    }
    url = res.url;
    await admin.from("checkouts").update({ provider_ref: res.ref }).eq("id", checkout.id);
  } catch (err) {
    const detail = String(err instanceof Error ? err.message : err).slice(0, 900);
    console.error("startRenewal", provider, detail);
    await admin.from("checkouts").update({ status: "failed" }).eq("id", checkout.id);
    await logError(provider, `checkout:${checkout.id}`, profile.email, detail);
    return { error: "No se pudo conectar con el medio de pago. Intenta de nuevo o elige otra forma de pago." };
  }
  redirect(url);
}

/** Queda en Admin → Pagos → "Avisos con error". */
async function logError(provider: string, eventId: string, email: string, detail: string) {
  await createAdminClient()
    .from("webhook_events")
    .insert({ provider, event_id: eventId, event_type: `no se pudo abrir el pago de mensualidad vencida · ${email}`, status: "error", error: detail })
    .then(() => undefined);
}

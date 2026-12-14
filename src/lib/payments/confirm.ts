import "server-only";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CheckoutRow } from "./fulfill";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const lastCheck = new Map<string, number>();

/**
 * Consulta directamente al medio de pago si un pago pendiente ya se cobró y, si sí, lo aplica
 * (cuenta + inscripción + correo de acceso). Es el respaldo por si el aviso automático (webhook)
 * no llega. Seguro de repetir: un pago ya aplicado no se aplica dos veces.
 */
export async function confirmCheckout(checkout: CheckoutRow, opts: { force?: boolean } = {}): Promise<"paid" | "pending" | "error"> {
  if (checkout.status === "paid") return "paid";
  if (checkout.provider !== "stripe" && checkout.provider !== "mercadopago") return "pending";
  if (!opts.force) {
    const last = lastCheck.get(checkout.id) ?? 0;
    if (Date.now() - last < 8000) return "pending";
    if (Date.now() - new Date(checkout.created_at).getTime() > 30 * 24 * 3600 * 1000) return "pending";
  }
  lastCheck.set(checkout.id, Date.now());
  try {
    if (checkout.provider === "stripe") await confirmStripe(checkout);
    else await confirmMercadoPago(checkout);
  } catch (e) {
    const detail = String(e instanceof Error ? e.message : e).slice(0, 900);
    console.error("confirmCheckout", checkout.id, detail);
    await createAdminClient()
      .from("webhook_events")
      .insert({
        provider: checkout.provider,
        event_id: `confirmar:${checkout.id}`,
        event_type: `no se pudo confirmar el pago · ${checkout.email}`,
        status: "error",
        error: detail,
      })
      .then(() => undefined);
    return "error";
  }
  const { data } = await createAdminClient().from("checkouts").select("status").eq("id", checkout.id).maybeSingle();
  return data?.status === "paid" ? "paid" : "pending";
}

async function confirmStripe(c: CheckoutRow) {
  if (!c.provider_ref) return;
  const { stripe } = await import("./stripe");
  const { handleStripeEvent } = await import("./handlers/stripe");
  const s = await stripe().checkout.sessions.retrieve(c.provider_ref, { expand: ["subscription.latest_invoice"] });
  if (s.mode === "payment") {
    if (s.payment_status !== "paid") return;
    await handleStripeEvent({ type: "checkout.session.completed", data: { object: s } } as unknown as Stripe.Event);
    return;
  }
  const sub = s.subscription as Stripe.Subscription | null;
  const inv = sub && typeof sub.latest_invoice === "object" ? (sub.latest_invoice as Stripe.Invoice | null) : null;
  if (!inv || inv.status !== "paid") return;
  await handleStripeEvent({ type: "invoice.paid", data: { object: inv } } as unknown as Stripe.Event);
}

async function confirmMercadoPago(c: CheckoutRow) {
  const { mp } = await import("./mercadopago");
  const { processPayment } = await import("./handlers/mercadopago");
  // Pago único (y a veces también los cobros de suscripción): se buscan por la referencia del intento.
  const found: Json = await mp(`/v1/payments/search?external_reference=${encodeURIComponent(c.id)}&sort=date_created&criteria=desc&limit=10`);
  const approved = ((found?.results ?? []) as Json[]).filter((p) => p.status === "approved");
  for (const p of approved) await processPayment(String(p.id), c.kind === "monthly" ? c.provider_ref : null);
  if (approved.length || c.kind !== "monthly" || !c.provider_ref) return;

  // Mensualidad: cobros de la suscripción.
  const pre: Json = await mp(`/preapproval/${encodeURIComponent(c.provider_ref)}`);
  if (pre?.status !== "authorized") return;
  const ap: Json = await mp(`/authorized_payments/search?preapproval_id=${encodeURIComponent(c.provider_ref)}`).catch(() => null);
  for (const a of (ap?.results ?? []) as Json[]) {
    if (a?.payment?.id && (a.payment.status === "approved" || a.status === "processed")) await processPayment(String(a.payment.id), c.provider_ref);
  }
}

import "server-only";
import { fulfillPayment, fulfillRenewal, getCheckout, revokeForRefund } from "../fulfill";
import { mp } from "../mercadopago";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** Pago confirmado en Mercado Pago (curso completo o mensualidad). Siempre se consulta la API para confirmar. */
export async function processPayment(paymentId: string, preapprovalId?: string | null) {
  const p: Json = await mp(`/v1/payments/${paymentId}`);

  if (p.status === "refunded" || p.status === "charged_back") {
    const ok = await revokeForRefund("mercadopago", [String(p.id)], p.status === "refunded" ? "reembolso en Mercado Pago" : "contracargo en Mercado Pago");
    return ok ? "processed" : "ignored";
  }
  if (p.status !== "approved") return "ignored";

  let checkoutId: string | null = p.external_reference ?? p.metadata?.checkout_id ?? null;
  let subscriptionId = preapprovalId ?? p.metadata?.preapproval_id ?? null;
  if (!checkoutId && subscriptionId) {
    checkoutId = (await mp(`/preapproval/${subscriptionId}`)).external_reference ?? null;
  }
  const checkout = await getCheckout(checkoutId);
  if (!checkout) return "ignored";
  if (checkout.kind === "renewal") {
    await fulfillRenewal(checkout, {
      externalPaymentId: String(p.id),
      amount: Number(p.transaction_amount ?? checkout.amount),
      currency: p.currency_id ?? checkout.currency,
      paidAt: p.date_approved ? new Date(p.date_approved) : null,
      raw: { payment: p.id, status: p.status },
    });
    return "processed";
  }
  if (checkout.kind === "monthly") subscriptionId = subscriptionId ?? checkout.provider_ref;

  await fulfillPayment({
    provider: "mercadopago",
    courseId: checkout.course_id,
    email: checkout.email,
    fullName: checkout.full_name,
    phone: checkout.phone,
    kind: checkout.kind === "monthly" ? "monthly" : "full",
    externalPaymentId: String(p.id),
    amount: Number(p.transaction_amount ?? checkout.amount),
    currency: p.currency_id ?? checkout.currency,
    paidAt: p.date_approved ? new Date(p.date_approved) : null,
    subscriptionId: checkout.kind === "monthly" ? subscriptionId : null,
    checkoutId: checkout.id,
    raw: { payment: p.id, status: p.status },
  });
  return "processed";
}

export async function handleMercadoPago(type: string, dataId: string): Promise<"processed" | "ignored"> {
  if (type === "payment") return processPayment(dataId);

  if (type === "subscription_authorized_payment") {
    const ap: Json = await mp(`/authorized_payments/${dataId}`);
    const paymentId = ap.payment?.id;
    if (!paymentId) return "ignored";
    return processPayment(String(paymentId), ap.preapproval_id ?? null);
  }
  return "ignored"; // subscription_preapproval y otros: informativos
}

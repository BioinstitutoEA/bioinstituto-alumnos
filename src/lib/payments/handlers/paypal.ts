import "server-only";
import { fulfillPayment, fulfillRenewal, getCheckout, revokeForRefund } from "../fulfill";
import { getPaypalSubscription } from "../paypal";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export async function handlePaypalEvent(event: Json): Promise<"processed" | "ignored"> {
  const r = event.resource ?? {};
  switch (event.event_type) {
    // Curso completo (respaldo: normalmente ya se aplicó al regresar de PayPal).
    case "PAYMENT.CAPTURE.COMPLETED": {
      const checkout = await getCheckout(r.custom_id);
      if (!checkout || checkout.kind === "monthly") return "ignored";
      if (checkout.kind === "renewal") {
        await fulfillRenewal(checkout, {
          externalPaymentId: r.id,
          amount: Number(r.amount?.value ?? checkout.amount),
          currency: r.amount?.currency_code ?? checkout.currency,
          raw: { capture: r.id },
        });
        return "processed";
      }
      await fulfillPayment({
        provider: "paypal",
        courseId: checkout.course_id,
        email: checkout.email,
        fullName: checkout.full_name,
        phone: checkout.phone,
        kind: "full",
        externalPaymentId: r.id,
        amount: Number(r.amount?.value ?? checkout.amount),
        currency: r.amount?.currency_code ?? checkout.currency,
        checkoutId: checkout.id,
        raw: { capture: r.id },
      });
      return "processed";
    }

    // Cada mensualidad cobrada por la suscripción.
    case "PAYMENT.SALE.COMPLETED": {
      const subId = r.billing_agreement_id;
      if (!subId) return "ignored";
      const sub = await getPaypalSubscription(subId);
      const checkout = await getCheckout(sub.custom_id ?? r.custom);
      if (!checkout) return "ignored";
      const next = sub.billing_info?.next_billing_time;
      await fulfillPayment({
        provider: "paypal",
        courseId: checkout.course_id,
        email: checkout.email,
        fullName: checkout.full_name,
        phone: checkout.phone,
        kind: "monthly",
        externalPaymentId: r.id,
        amount: Number(r.amount?.total ?? checkout.amount),
        currency: r.amount?.currency ?? checkout.currency,
        paidAt: r.create_time ? new Date(r.create_time) : null,
        periodEnd: next ? new Date(next) : null,
        subscriptionId: subId,
        checkoutId: checkout.id,
        raw: { sale: r.id, subscription: subId },
      });
      return "processed";
    }

    case "PAYMENT.CAPTURE.REFUNDED":
    case "PAYMENT.SALE.REFUNDED":
    case "PAYMENT.SALE.REVERSED":
    case "CUSTOMER.DISPUTE.CREATED": {
      const ids: string[] = [];
      if (r.sale_id) ids.push(r.sale_id);
      const up = (r.links ?? []).find((l: Json) => l.rel === "up")?.href as string | undefined;
      if (up) ids.push(up.split("/").pop()!);
      for (const t of r.disputed_transactions ?? []) if (t.seller_transaction_id) ids.push(t.seller_transaction_id);
      const ok = await revokeForRefund("paypal", ids, event.event_type === "CUSTOMER.DISPUTE.CREATED" ? "disputa en PayPal" : "reembolso en PayPal");
      return ok ? "processed" : "ignored";
    }

    default:
      return "ignored";
  }
}

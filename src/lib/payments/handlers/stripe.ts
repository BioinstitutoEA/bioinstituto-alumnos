import "server-only";
import type Stripe from "stripe";
import { fulfillPayment, fulfillRenewal, getCheckout, revokeForRefund } from "../fulfill";
import { stripe } from "../stripe";

const id = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);

export async function handleStripeEvent(event: Stripe.Event): Promise<"processed" | "ignored"> {
  switch (event.type) {
    // Curso completo (pago único). OXXO/transferencias confirman después con async_payment_succeeded.
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = event.data.object;
      if (s.mode !== "payment" || s.payment_status !== "paid") return "ignored";
      const checkout = await getCheckout(s.metadata?.checkout_id ?? s.client_reference_id);
      if (!checkout) return "ignored";
      if (checkout.kind === "renewal") {
        await fulfillRenewal(checkout, {
          externalPaymentId: id(s.payment_intent) ?? s.id,
          amount: (s.amount_total ?? 0) / 100,
          currency: s.currency ?? checkout.currency,
          raw: { session: s.id },
        });
        return "processed";
      }
      await fulfillPayment({
        provider: "stripe",
        courseId: checkout.course_id,
        email: checkout.email,
        fullName: checkout.full_name,
        phone: checkout.phone,
        kind: "full",
        externalPaymentId: id(s.payment_intent) ?? s.id,
        amount: (s.amount_total ?? 0) / 100,
        currency: s.currency ?? checkout.currency,
        checkoutId: checkout.id,
        raw: { session: s.id },
      });
      return "processed";
    }

    // Cada mensualidad cobrada (incluida la primera).
    case "invoice.paid": {
      const inv = event.data.object;
      const details = inv.parent?.subscription_details;
      if (!details || inv.amount_paid <= 0) return "ignored";
      const subscriptionId = id(details.subscription)!;
      let checkoutId = details.metadata?.checkout_id;
      if (!checkoutId) checkoutId = (await stripe().subscriptions.retrieve(subscriptionId)).metadata?.checkout_id;
      const checkout = await getCheckout(checkoutId);
      if (!checkout) return "ignored";
      // Primer cobro de un pago de vencido con tarjeta: lo vencido + cobro automático desde la fecha pactada.
      if (checkout.kind === "renewal" && checkout.status !== "paid") {
        await fulfillRenewal(checkout, {
          externalPaymentId: inv.id!,
          amount: inv.amount_paid / 100,
          currency: inv.currency,
          subscriptionId,
          raw: { invoice: inv.id },
        });
        return "processed";
      }
      const periodEnd = Math.max(...inv.lines.data.map((l) => l.period.end));
      await fulfillPayment({
        provider: "stripe",
        courseId: checkout.course_id,
        email: checkout.email,
        fullName: checkout.full_name,
        phone: checkout.phone,
        kind: "monthly",
        externalPaymentId: inv.id!,
        amount: inv.amount_paid / 100,
        currency: inv.currency,
        periodEnd: Number.isFinite(periodEnd) ? new Date(periodEnd * 1000) : null,
        subscriptionId,
        checkoutId: checkout.id,
        raw: { invoice: inv.id },
      });
      return "processed";
    }

    // Reembolso total o contracargo → se retira el acceso.
    case "charge.refunded":
    case "charge.dispute.created": {
      const obj = event.data.object as Stripe.Charge | Stripe.Dispute;
      if (event.type === "charge.refunded" && !(obj as Stripe.Charge).refunded) return "ignored"; // reembolso parcial
      const pi = id(obj.payment_intent);
      if (!pi) return "ignored";
      const ids = [pi];
      const invoicePayments = await stripe().invoicePayments.list({ payment: { type: "payment_intent", payment_intent: pi }, limit: 5 });
      for (const ip of invoicePayments.data) if (id(ip.invoice)) ids.push(id(ip.invoice)!);
      const ok = await revokeForRefund("stripe", ids, event.type === "charge.refunded" ? "reembolso en Stripe" : "contracargo en Stripe");
      return ok ? "processed" : "ignored";
    }

    default:
      return "ignored"; // un cobro fallido no requiere acción: el acceso vence solo por fecha
  }
}

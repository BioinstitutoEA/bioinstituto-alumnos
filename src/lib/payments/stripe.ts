import "server-only";
import { fullLabel } from "./config";
import Stripe from "stripe";
import { siteUrl } from "@/lib/auth";
import type { Course } from "@/lib/types";
import type { CheckoutRow } from "./fulfill";

let client: Stripe | null = null;
export function stripe() {
  if (!client) client = new Stripe(process.env.STRIPE_SECRET_KEY!);
  return client;
}

/**
 * Página de pago de Stripe (tarjeta, Apple Pay, Google Pay, OXXO… según lo que actives en tu panel de Stripe).
 * Mensualidad = suscripción que se cobra sola cada mes. Curso completo = un solo cobro.
 */
export async function createStripeCheckout(c: CheckoutRow, course: Course) {
  const base = siteUrl();
  const metadata = { checkout_id: c.id, course_id: course.id, kind: c.kind, ...(c.coupon_code ? { coupon: c.coupon_code } : {}) };
  const monthly = c.kind === "monthly";
  const session = await stripe().checkout.sessions.create({
    mode: monthly ? "subscription" : "payment",
    customer_email: c.email,
    client_reference_id: c.id,
    locale: "es",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: c.currency.toLowerCase(),
          unit_amount: Math.round(Number(c.amount) * 100),
          product_data: {
            name: `${course.title} — ${monthly ? "mensualidad" : fullLabel(course)}${c.coupon_code ? ` (cupón ${c.coupon_code})` : ""}`,
          },
          ...(monthly ? { recurring: { interval: "month" as const } } : {}),
        },
      },
    ],
    metadata,
    ...(monthly ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
    success_url: `${base}/inscripcion/gracias?c=${c.id}`,
    cancel_url: `${base}/inscripcion/${course.slug}?cancelado=1`,
  });
  return { url: session.url!, ref: session.id };
}

/** Portal de Stripe donde el alumno actualiza su tarjeta o paga una mensualidad pendiente. */
export async function stripePortalUrl(subscriptionId: string, returnPath: string) {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const portal = await stripe().billingPortal.sessions.create({ customer, return_url: `${siteUrl()}${returnPath}`, locale: "es" });
  return portal.url;
}

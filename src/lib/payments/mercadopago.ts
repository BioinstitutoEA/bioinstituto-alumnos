import "server-only";
import { fullLabel } from "./config";
import crypto from "node:crypto";
import { siteUrl } from "@/lib/auth";
import type { Course } from "@/lib/types";
import type { CheckoutRow } from "./fulfill";

const API = "https://api.mercadopago.com";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function mp<T = any>(path: string, init?: RequestInit & { idempotencyKey?: string }): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      ...(init?.idempotencyKey ? { "X-Idempotency-Key": init.idempotencyKey } : {}),
    },
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Mercado Pago ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 400)}`);
  return json as T;
}

/**
 * Curso completo → Checkout Pro (tarjeta, saldo Mercado Pago, OXXO, etc.).
 * Mensualidad → suscripción (preapproval) que se cobra sola cada mes.
 */
export async function createMpCheckout(c: CheckoutRow, course: Course) {
  const base = siteUrl();
  const success = `${base}/inscripcion/gracias?c=${c.id}`;
  if (c.kind === "full") {
    const pref = await mp<{ id: string; init_point: string }>("/checkout/preferences", {
      method: "POST",
      idempotencyKey: c.id,
      body: JSON.stringify({
        items: [{ id: course.id, title: `${course.title} — ${fullLabel(course)}${c.coupon_code ? ` (cupón ${c.coupon_code})` : ""}`, quantity: 1, unit_price: Number(c.amount), currency_id: c.currency }],
        payer: { email: c.email, name: c.full_name },
        external_reference: c.id,
        metadata: { checkout_id: c.id },
        back_urls: { success, pending: success, failure: `${base}/inscripcion/${course.slug}?cancelado=1` },
        auto_return: "approved",
        notification_url: `${base}/api/webhooks/mercadopago`,
        statement_descriptor: "BIOINSTITUTO",
      }),
    });
    return { url: pref.init_point, ref: pref.id };
  }
  const sub = await mp<{ id: string; init_point: string }>("/preapproval", {
    method: "POST",
    idempotencyKey: c.id,
    body: JSON.stringify({
      reason: `${course.title} — mensualidad${c.coupon_code ? ` (cupón ${c.coupon_code})` : ""}`,
      external_reference: c.id,
      payer_email: c.email,
      back_url: success,
      status: "pending",
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: Number(c.amount), currency_id: c.currency },
    }),
  });
  return { url: sub.init_point, ref: sub.id };
}

export async function cancelMpSubscription(id: string) {
  await mp(`/preapproval/${id}`, { method: "PUT", body: JSON.stringify({ status: "cancelled" }) });
}

/**
 * Verifica la firma "x-signature" de Mercado Pago (si configuraste la clave secreta).
 * De todos modos, cada aviso se confirma consultando la API de Mercado Pago con nuestra llave.
 */
export function verifyMpSignature(headers: Headers, dataId: string) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret) return true;
  const sig = headers.get("x-signature") ?? "";
  const requestId = headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(sig.split(",").map((p) => p.trim().split("=") as [string, string]));
  if (!parts.ts || !parts.v1) return false;
  const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
  const manifest = `id:${id};request-id:${requestId};ts:${parts.ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  return expected.length === parts.v1.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1));
}

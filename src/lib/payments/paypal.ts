import "server-only";
import { oneOffLabel } from "./config";
import { siteUrl } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Coupon, Course } from "@/lib/types";
import type { CheckoutRow } from "./fulfill";

const api = () => (process.env.PAYPAL_ENV === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com");

let token: { value: string; exp: number } | null = null;
async function accessToken() {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const basic = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`${api()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`PayPal token → ${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
  token = { value: json.access_token, exp: Date.now() + json.expires_in * 1000 };
  return token.value;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function pp<T = any>(path: string, init?: RequestInit & { requestId?: string }): Promise<T> {
  const res = await fetch(api() + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      "Content-Type": "application/json",
      ...(init?.requestId ? { "PayPal-Request-Id": init.requestId } : {}),
    },
    cache: "no-store",
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(`PayPal ${path} → ${res.status}: ${text.slice(0, 400)}`);
  return json as T;
}

const link = (links: { rel: string; href: string }[] | undefined, ...rels: string[]) =>
  links?.find((l) => rels.includes(l.rel))?.href;

/**
 * Crea (una vez) el producto y el plan mensual de PayPal para el curso; se regeneran si cambia el precio.
 * Con cupón, el plan rebajado se guarda en el cupón para no tocar el plan del precio normal.
 */
async function ensurePlan(course: Course, amount: number, currency: string, coupon: Coupon | null) {
  const cycles = course.modality === "membership" ? 0 : course.installments_total; // 0 = sin fin
  const key = `${amount.toFixed(2)}|${currency}|${cycles}`;
  const admin = createAdminClient();
  // Con el SQL 0007: un plan por cupón + monto + moneda, guardados juntos en el curso (dólares y pesos conviven).
  const plans = course.paypal_plans;
  const mapKey = `${coupon?.id ?? "base"}|${key}`;
  if (plans && typeof plans === "object") {
    if (plans[mapKey]) return plans[mapKey];
    const id = await createPlan(course, amount, currency, cycles, coupon, admin);
    const { data: fresh } = await admin.from("courses").select("paypal_plans").eq("id", course.id).maybeSingle<{ paypal_plans: Record<string, string> | null }>();
    await admin.from("courses").update({ paypal_plans: { ...(fresh?.paypal_plans ?? {}), [mapKey]: id } }).eq("id", course.id);
    return id;
  }

  // Sin el SQL 0007: un solo plan guardado en el curso (o en el cupón); se regenera si cambia el precio.
  const holder = coupon ?? course;
  if (holder.paypal_plan_id && holder.paypal_plan_key === key) return holder.paypal_plan_id;
  const planId = await createPlan(course, amount, currency, cycles, coupon, admin);
  if (holder.paypal_plan_id) {
    await pp(`/v1/billing/plans/${holder.paypal_plan_id}/deactivate`, { method: "POST" }).catch(() => {});
  }
  if (coupon) {
    await admin.from("coupons").update({ paypal_plan_id: planId, paypal_plan_key: key }).eq("id", coupon.id);
  } else {
    await admin.from("courses").update({ paypal_plan_id: planId, paypal_plan_key: key }).eq("id", course.id);
  }
  return planId;
}

async function createPlan(course: Course, amount: number, currency: string, cycles: number, coupon: Coupon | null, admin: ReturnType<typeof createAdminClient>) {

  let productId = course.paypal_product_id;
  if (!productId) {
    const product = await pp<{ id: string }>("/v1/catalogs/products", {
      method: "POST",
      body: JSON.stringify({ name: course.title.slice(0, 127), type: "SERVICE", category: "EDUCATIONAL_AND_TEXTBOOKS" }),
    });
    productId = product.id;
    await admin.from("courses").update({ paypal_product_id: productId }).eq("id", course.id);
  }
  const plan = await pp<{ id: string }>("/v1/billing/plans", {
    method: "POST",
    body: JSON.stringify({
      product_id: productId,
      name: `${course.title} — mensualidad ${currency}${coupon ? ` (cupón ${coupon.code})` : ""}`.slice(0, 127),
      status: "ACTIVE",
      billing_cycles: [
        {
          frequency: { interval_unit: "MONTH", interval_count: 1 },
          tenure_type: "REGULAR",
          sequence: 1,
          total_cycles: cycles, // se detiene sola al completar las mensualidades (membresía: nunca)
          pricing_scheme: { fixed_price: { value: amount.toFixed(2), currency_code: currency } },
        },
      ],
      payment_preferences: { auto_bill_outstanding: true, setup_fee_failure_action: "CANCEL", payment_failure_threshold: 1 },
    }),
  });
  return plan.id;
}

export async function createPaypalCheckout(c: CheckoutRow, course: Course) {
  const base = siteUrl();
  const returnUrl = `${base}/api/pay/paypal/return?c=${c.id}`;
  const cancelUrl = c.kind === "renewal" ? `${base}/renovar/${c.enrollment_id}?cancelado=1` : `${base}/inscripcion/${course.slug}?cancelado=1`;
  const amount = Number(c.amount);

  // Curso completo, o mensualidades vencidas ("renewal"): un solo cobro.
  if (c.kind !== "monthly") {
    const order = await pp<{ id: string; links: { rel: string; href: string }[] }>("/v2/checkout/orders", {
      method: "POST",
      requestId: c.id,
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [
          {
            reference_id: c.id,
            custom_id: c.id,
            description: `${course.title} — ${oneOffLabel(course, c)}${c.coupon_code ? ` (cupón ${c.coupon_code})` : ""}`.slice(0, 127),
            amount: { currency_code: c.currency, value: amount.toFixed(2) },
          },
        ],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: "Bioinstituto Erik Arias",
              locale: "es-MX",
              user_action: "PAY_NOW",
              shipping_preference: "NO_SHIPPING",
              return_url: returnUrl,
              cancel_url: cancelUrl,
            },
          },
        },
      }),
    });
    return { url: link(order.links, "payer-action", "approve")!, ref: order.id };
  }

  const { data: coupon } = c.coupon_id
    ? await createAdminClient().from("coupons").select("*").eq("id", c.coupon_id).maybeSingle<Coupon>()
    : { data: null };
  const planId = await ensurePlan(course, amount, c.currency, coupon ?? null);
  const sub = await pp<{ id: string; links: { rel: string; href: string }[] }>("/v1/billing/subscriptions", {
    method: "POST",
    requestId: c.id,
    body: JSON.stringify({
      plan_id: planId,
      custom_id: c.id,
      subscriber: { email_address: c.email },
      application_context: {
        brand_name: "Bioinstituto Erik Arias",
        locale: "es-MX",
        shipping_preference: "NO_SHIPPING",
        user_action: "SUBSCRIBE_NOW",
        return_url: returnUrl,
        cancel_url: cancelUrl,
      },
    }),
  });
  return { url: link(sub.links, "approve")!, ref: sub.id };
}

export async function capturePaypalOrder(orderId: string) {
  return pp<{
    status: string;
    purchase_units: { custom_id?: string; payments?: { captures?: { id: string; status: string; amount: { value: string; currency_code: string } }[] } }[];
  }>(`/v2/checkout/orders/${orderId}/capture`, { method: "POST", requestId: `capture-${orderId}` });
}

export async function getPaypalSubscription(id: string) {
  return pp<{ id: string; custom_id?: string; status: string; billing_info?: { next_billing_time?: string } }>(`/v1/billing/subscriptions/${id}`);
}

export async function cancelPaypalSubscription(id: string) {
  await pp(`/v1/billing/subscriptions/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason: "Fin del curso o cambio de forma de pago" }) });
}

/** Verifica con PayPal que el aviso es auténtico. */
export async function verifyPaypalWebhook(headers: Headers, event: unknown) {
  const res = await pp<{ verification_status: string }>("/v1/notifications/verify-webhook-signature", {
    method: "POST",
    body: JSON.stringify({
      auth_algo: headers.get("paypal-auth-algo"),
      cert_url: headers.get("paypal-cert-url"),
      transmission_id: headers.get("paypal-transmission-id"),
      transmission_sig: headers.get("paypal-transmission-sig"),
      transmission_time: headers.get("paypal-transmission-time"),
      webhook_id: process.env.PAYPAL_WEBHOOK_ID,
      webhook_event: event,
    }),
  });
  return res.verification_status === "SUCCESS";
}

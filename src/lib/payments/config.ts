export type PayProvider = "stripe" | "mercadopago" | "paypal";
export type AnyProvider = PayProvider | "hotmart";

export const PROVIDER_LABEL: Record<AnyProvider | string, string> = {
  stripe: "Tarjeta / Apple Pay / Google Pay",
  mercadopago: "Mercado Pago",
  paypal: "PayPal",
  hotmart: "Hotmart",
  manual: "Manual",
  transferencia: "Transferencia",
  efectivo: "Efectivo",
};

/** Medios de pago con llaves configuradas en Netlify (los demás no se muestran). */
export function enabledProviders(): PayProvider[] {
  const list: PayProvider[] = [];
  if (process.env.STRIPE_SECRET_KEY) list.push("stripe");
  if (process.env.MP_ACCESS_TOKEN) list.push("mercadopago");
  if (process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET) list.push("paypal");
  return list;
}

/**
 * Margen técnico para cobros AUTOMÁTICOS: el procesador cobra la renovación
 * unas horas después de que termina el periodo (Stripe ~1 h, PayPal/Mercado Pago pueden tardar más).
 * Sin este margen el alumno quedaría bloqueado unas horas cada mes aunque su tarjeta funcione.
 * No aplica a pagos manuales. Pon 0 para no dar margen.
 */
export function subscriptionMarginMs() {
  const h = Number(process.env.SUBSCRIPTION_MARGIN_HOURS ?? 12);
  return (Number.isFinite(h) && h >= 0 ? h : 12) * 3_600_000;
}

export function addMonths(date: Date, months: number) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() < day) d.setUTCDate(0); // 31 ene + 1 mes = 28/29 feb
  return d;
}

/** Cobro dentro de la plataforma. */
export type PayProvider = "stripe" | "mercadopago" | "paypal";
/** Todos los orígenes que aplican pagos solos (cobro propio + Wix + Hotmart). */
export type AnyProvider = PayProvider | "wix" | "hotmart" | "cupon";

export const PROVIDER_LABEL: Record<string, string> = {
  stripe: "Tarjeta / Apple Pay / Google Pay",
  mercadopago: "Mercado Pago",
  paypal: "PayPal",
  wix: "Wix (erikarias.com)",
  hotmart: "Hotmart",
  cupon: "Cupón 100 %",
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

/** Monedas que acepta PayPal (no acepta pesos colombianos ni soles peruanos). */
const PAYPAL_CURRENCIES = new Set(["USD", "MXN", "EUR", "CAD", "GBP", "BRL", "AUD", "JPY", "CHF"]);

/**
 * ¿Este medio de pago cobra en esta moneda? Stripe: todas las de la plataforma. PayPal: no COP ni PEN.
 * Mercado Pago depende de la moneda de su cuenta: además se revisa con mpSupportsCurrency.
 */
export function providerTakesCurrency(p: PayProvider, currency: string) {
  return p !== "paypal" || PAYPAL_CURRENCIES.has(currency.toUpperCase());
}

/** Monto mínimo que se puede cobrar en línea en cada moneda (~0.50 USD de los procesadores). */
export function minOnlineAmount(currency: string) {
  return ({ MXN: 10, COP: 2000, PEN: 2 } as Record<string, number>)[currency.toUpperCase()] ?? 1;
}

/**
 * Margen técnico para cobros AUTOMÁTICOS: el procesador cobra la renovación
 * unas horas después de que termina el periodo (Stripe ~1 h; PayPal, Mercado Pago, Wix y Hotmart pueden tardar más).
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

/** Nombre del cobro de un solo pago (curso completo, boleto, pago anual o mensualidades vencidas). */
export function oneOffLabel(course: { modality: string }, c: { kind: string; months?: number | null }) {
  if (c.kind !== "renewal") return fullLabel(course);
  const n = Math.max(1, c.months ?? 1);
  return n === 1 ? "mensualidad" : `${n} mensualidades`;
}

/** Cómo se llama el pago único según el tipo: curso completo, boleto o pago anual (membresía). */
export function fullLabel(course: { modality: string }) {
  return course.modality === "membership" ? "pago anual" : course.modality === "in_person" ? "boleto" : "curso completo";
}

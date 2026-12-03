/** Orígenes de pago que se sincronizan solos con la academia. */
export type AnyProvider = "wix" | "hotmart";

export const PROVIDER_LABEL: Record<string, string> = {
  wix: "Wix (erikarias.com)",
  hotmart: "Hotmart",
  manual: "Manual",
  transferencia: "Transferencia",
  efectivo: "Efectivo",
};

/**
 * Margen técnico para cobros AUTOMÁTICOS: Wix y Hotmart cobran la renovación
 * unas horas después de que termina el periodo, y la academia se entera en la siguiente sincronización.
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

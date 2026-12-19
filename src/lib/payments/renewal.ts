import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Course, Enrollment } from "@/lib/types";
import { addMonths } from "./config";

const DAY = 86_400_000;

export type RenewalQuote = {
  /** Mensualidades que se cobran ahora. */
  months: number;
  /** Precio de una mensualidad (el mismo que venía pagando, con su cupón si tenía). */
  monthly: number;
  currency: string;
  total: number;
  /** Hasta cuándo queda el acceso al pagar: se cuenta desde la fecha en que venció, no desde hoy. */
  until: Date;
  /** Fecha en que venció (o vence) la mensualidad. */
  dueDate: Date | null;
  overdue: boolean;
  /** Mensualidades que le faltan para terminar (null = membresía, sin fin). */
  remaining: number | null;
  /** Con este pago completa todas las mensualidades del curso. */
  completes: boolean;
};

/**
 * Cuántas mensualidades cubre el pago y hasta cuándo, respetando el día de pago pactado.
 * Ej.: venció el 18 de diciembre y paga el 20 → cubre del 18 dic al 18 ene (1 mensualidad).
 * Si debe más de un mes, se cobran todos los meses vencidos. Si el siguiente vencimiento
 * quedaría a menos de 3 días, se incluye también ese mes (para no quedar vencido otra vez enseguida).
 */
export function monthsOwed(accessUntil: string | null, remaining: number | null, now = new Date()) {
  const base = accessUntil ? new Date(accessUntil) : null;
  if (!base) return { months: 1, until: addMonths(now, 1) };
  let n = 1;
  while (n < 12 && addMonths(base, n).getTime() <= now.getTime() + 3 * DAY) n++;
  if (remaining != null) n = Math.min(n, Math.max(1, remaining));
  return { months: n, until: addMonths(base, n) };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Precio de la mensualidad de esta inscripción: el último cobro mensual, o el precio del curso. */
async function monthlyPrice(e: Enrollment, course: Course) {
  const admin = createAdminClient();
  // 1) El último cobro mensual en la plataforma (incluye su moneda y su cupón).
  const { data: co, error } = await admin
    .from("checkouts")
    .select("kind, amount, currency, months")
    .eq("enrollment_id", e.id)
    .eq("status", "paid")
    .in("kind", ["monthly", "renewal"])
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ kind: string; amount: number; currency: string; months: number | null }>();
  if (!error && co && Number(co.amount) > 0) {
    const per = co.kind === "renewal" ? Number(co.amount) / Math.max(1, co.months ?? 1) : Number(co.amount);
    return { monthly: round2(per), currency: co.currency.toUpperCase() };
  }
  // 2) El último pago registrado (manual, Wix, Hotmart…).
  const { data: pay } = await admin
    .from("payments")
    .select("amount, currency, months_covered")
    .eq("enrollment_id", e.id)
    .gt("months_covered", 0)
    .gt("amount", 0)
    .neq("provider", "cupon")
    .order("paid_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ amount: number; currency: string; months_covered: number }>();
  if (pay) return { monthly: round2(Number(pay.amount) / Math.max(1, pay.months_covered)), currency: pay.currency.toUpperCase() };
  // 3) El precio mensual del curso.
  if (Number(course.price_monthly) > 0) return { monthly: Number(course.price_monthly), currency: course.currency.toUpperCase() };
  return null;
}

export async function renewalQuote(e: Enrollment, course: Course, now = new Date()): Promise<RenewalQuote | null> {
  const price = await monthlyPrice(e, course);
  if (!price) return null;
  const remaining = course.modality === "membership" ? null : Math.max(0, course.installments_total - e.installments_paid);
  if (remaining === 0) return null;
  const { months, until } = monthsOwed(e.access_until, remaining, now);
  const dueDate = e.access_until ? new Date(e.access_until) : null;
  return {
    months,
    monthly: price.monthly,
    currency: price.currency,
    total: round2(price.monthly * months),
    until,
    dueDate,
    overdue: !dueDate || dueDate <= now,
    remaining,
    completes: remaining != null && months >= remaining,
  };
}

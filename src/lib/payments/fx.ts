import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Course } from "@/lib/types";

/**
 * Tipo de cambio para cobrar en pesos los cursos que tienen otra moneda (p. ej. USD).
 * Se guarda en site_settings.fx (SQL 0008):
 *  - mode "auto": tipo de cambio del día (se consulta cada 12 h) + ajuste opcional en %.
 *  - mode "fixed": tipo de cambio fijo que pone el admin (solo dólares).
 */
export type FxSettings = {
  mode?: "auto" | "fixed";
  fixed_rate?: number | null;
  margin_percent?: number | null;
  rates?: Record<string, { rate: number; at: string }>;
};

export type FxRate = { rate: number; source: "auto" | "fixed"; at: string | null; margin: number };

const REFRESH_MS = 12 * 60 * 60 * 1000;
// Respaldo en memoria por si falta el SQL 0008 (no se puede guardar en la base).
const memory = new Map<string, { rate: number; at: string }>();

export async function readFx(): Promise<{ fx: FxSettings; stored: boolean }> {
  const { data, error } = await createAdminClient().from("site_settings").select("fx").eq("id", 1).maybeSingle<{ fx: FxSettings | null }>();
  if (error) return { fx: {}, stored: false };
  return { fx: data?.fx ?? {}, stored: true };
}

/** Tipo de cambio público del día (sin llave). Devuelve null si no se pudo consultar. */
async function fetchLiveRate(currency: string): Promise<number | null> {
  const sources = [
    async () => {
      const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${currency}&symbols=MXN`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      return r.ok ? Number(((await r.json()) as { rates?: { MXN?: number } }).rates?.MXN) : NaN;
    },
    async () => {
      const r = await fetch(`https://open.er-api.com/v6/latest/${currency}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      return r.ok ? Number(((await r.json()) as { rates?: { MXN?: number } }).rates?.MXN) : NaN;
    },
  ];
  for (const get of sources) {
    try {
      const rate = await get();
      if (Number.isFinite(rate) && rate > 0 && (currency !== "USD" || (rate > 8 && rate < 60))) return rate;
    } catch (e) {
      console.error("fx", currency, e instanceof Error ? e.message : e);
    }
  }
  return null;
}

/** Cuántos pesos vale 1 unidad de la moneda (ya con el ajuste %). null si no hay dato. */
export async function rateToMxn(currency: string): Promise<FxRate | null> {
  const cur = currency.toUpperCase();
  if (cur === "MXN") return { rate: 1, source: "fixed", at: null, margin: 0 };
  if (!/^[A-Z]{3}$/.test(cur)) return null;
  const { fx, stored } = await readFx();
  const margin = Math.min(50, Math.max(-20, Number(fx.margin_percent) || 0));

  if (fx.mode === "fixed" && cur === "USD" && Number(fx.fixed_rate) > 0) {
    return { rate: Number(fx.fixed_rate), source: "fixed", at: null, margin: 0 };
  }

  const cached = fx.rates?.[cur] ?? memory.get(cur);
  const fresh = cached && Date.now() - new Date(cached.at).getTime() < REFRESH_MS;
  let base = fresh ? cached : null;
  if (!base) {
    const live = await fetchLiveRate(cur);
    if (live) {
      base = { rate: Math.round(live * 10000) / 10000, at: new Date().toISOString() };
      memory.set(cur, base);
      if (stored) {
        // Volver a leer antes de guardar para no pisar un cambio del admin.
        const { fx: latest } = await readFx();
        await createAdminClient()
          .from("site_settings")
          .update({ fx: { ...latest, rates: { ...(latest.rates ?? {}), [cur]: base } } })
          .eq("id", 1);
      }
    } else {
      base = cached ?? null; // sin conexión: usar el último conocido aunque sea viejo
    }
  }
  if (!base) return null;
  return { rate: base.rate * (1 + margin / 100), source: "auto", at: base.at, margin };
}

/** Precio en pesos redondeado hacia arriba al peso entero. */
export const toPesos = (amount: number, rate: number) => Math.ceil(Math.round(amount * rate * 100) / 100);

/**
 * Precios en pesos de un curso que no está en MXN: el precio fijo en pesos del curso si lo tiene;
 * si no, el precio principal convertido con el tipo de cambio. null si el curso ya es en pesos.
 */
export async function pesoPrices(course: Pick<Course, "currency" | "price_monthly" | "price_full" | "price_monthly_mxn" | "price_full_mxn">) {
  if (course.currency.toUpperCase() === "MXN") return null;
  const manualMonthly = Number(course.price_monthly_mxn) > 0 ? Number(course.price_monthly_mxn) : null;
  const manualFull = Number(course.price_full_mxn) > 0 ? Number(course.price_full_mxn) : null;
  const needsRate = (!manualMonthly && Number(course.price_monthly) > 0) || (!manualFull && Number(course.price_full) > 0);
  const fx = needsRate ? await rateToMxn(course.currency) : null;
  const convert = (manual: number | null, primary: number | null) =>
    manual ?? (fx && Number(primary) > 0 ? toPesos(Number(primary), fx.rate) : null);
  // Solo las formas de pago que el curso vende en su moneda principal.
  const monthly = Number(course.price_monthly) > 0 ? convert(manualMonthly, course.price_monthly) : null;
  const full = Number(course.price_full) > 0 ? convert(manualFull, course.price_full) : null;
  if (!monthly && !full) return null;
  return { monthly, full, fx };
}

import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Course } from "@/lib/types";

/**
 * Monedas alternativas: un curso en dólares (u otra moneda) también se puede pagar en pesos o euros.
 * El precio se calcula con el tipo de cambio guardado en site_settings.fx (SQL 0008):
 *  - automático: tipo de cambio del día (se consulta cada 12 h) + ajuste opcional en %;
 *  - fijo: lo pone el admin (cuántos pesos / euros vale 1 dólar).
 * Claves de pesos (mode, fixed_rate) se conservan por compatibilidad; las demás son eur_*, cop_*, pen_*.
 */
export const ALT_CURRENCIES = ["MXN", "EUR", "COP", "PEN"] as const;
export type AltCurrency = (typeof ALT_CURRENCIES)[number];

export type FxSettings = {
  mode?: "auto" | "fixed";
  fixed_rate?: number | null;
  eur_mode?: "auto" | "fixed";
  eur_fixed_rate?: number | null;
  cop_mode?: "auto" | "fixed";
  cop_fixed_rate?: number | null;
  pen_mode?: "auto" | "fixed";
  pen_fixed_rate?: number | null;
  margin_percent?: number | null;
  /** Caché del tipo de cambio automático. Clave "USD>EUR"; las claves viejas "USD" = USD→MXN. */
  rates?: Record<string, { rate: number; at: string }>;
};

export type FxRate = { rate: number; source: "auto" | "fixed"; at: string | null; margin: number };

/** Rangos razonables de 1 USD en cada moneda (para descartar datos erróneos). */
export const USD_RANGE: Record<string, [number, number]> = { MXN: [8, 60], EUR: [0.4, 2], COP: [1500, 10000], PEN: [2, 8] };

const REFRESH_MS = 12 * 60 * 60 * 1000;
// Respaldo en memoria por si falta el SQL 0008 (no se puede guardar en la base).
const memory = new Map<string, { rate: number; at: string }>();

export function fixedConfig(fx: FxSettings, target: string) {
  if (target === "MXN") return { mode: fx.mode === "fixed" ? "fixed" : "auto", fixed: Number(fx.fixed_rate) || null } as const;
  if (target === "EUR") return { mode: fx.eur_mode === "fixed" ? "fixed" : "auto", fixed: Number(fx.eur_fixed_rate) || null } as const;
  if (target === "COP") return { mode: fx.cop_mode === "fixed" ? "fixed" : "auto", fixed: Number(fx.cop_fixed_rate) || null } as const;
  if (target === "PEN") return { mode: fx.pen_mode === "fixed" ? "fixed" : "auto", fixed: Number(fx.pen_fixed_rate) || null } as const;
  return { mode: "auto", fixed: null } as const;
}

export async function readFx(): Promise<{ fx: FxSettings; stored: boolean }> {
  const { data, error } = await createAdminClient().from("site_settings").select("fx").eq("id", 1).maybeSingle<{ fx: FxSettings | null }>();
  if (error) return { fx: {}, stored: false };
  return { fx: data?.fx ?? {}, stored: true };
}

/** Tipo de cambio público del día (sin llave). Devuelve null si no se pudo consultar. */
async function fetchLiveRate(base: string, target: string): Promise<number | null> {
  const pick = (json: unknown) => Number((json as { rates?: Record<string, number> }).rates?.[target]);
  const sources = [
    async () => {
      const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${base}&symbols=${target}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      return r.ok ? pick(await r.json()) : NaN;
    },
    async () => {
      const r = await fetch(`https://open.er-api.com/v6/latest/${base}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      return r.ok ? pick(await r.json()) : NaN;
    },
  ];
  const range = base === "USD" ? USD_RANGE[target] : undefined;
  for (const get of sources) {
    try {
      const rate = await get();
      if (Number.isFinite(rate) && rate > 0 && (!range || (rate > range[0] && rate < range[1]))) return rate;
    } catch (e) {
      console.error("fx", base, target, e instanceof Error ? e.message : e);
    }
  }
  return null;
}

/** Cuánto vale 1 unidad de `base` en `target` (ya con el ajuste %). null si no hay dato. */
export async function rateFor(baseRaw: string, targetRaw: string): Promise<FxRate | null> {
  const base = baseRaw.toUpperCase();
  const target = targetRaw.toUpperCase();
  if (base === target) return { rate: 1, source: "fixed", at: null, margin: 0 };
  if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(target)) return null;
  const { fx, stored } = await readFx();
  const margin = Math.min(50, Math.max(-20, Number(fx.margin_percent) || 0));

  const cfg = fixedConfig(fx, target);
  if (base === "USD" && cfg.mode === "fixed" && cfg.fixed && cfg.fixed > 0) return { rate: cfg.fixed, source: "fixed", at: null, margin: 0 };

  const key = `${base}>${target}`;
  const cached = fx.rates?.[key] ?? (target === "MXN" ? fx.rates?.[base] : undefined) ?? memory.get(key);
  const fresh = cached && Date.now() - new Date(cached.at).getTime() < REFRESH_MS;
  let found = fresh ? cached : null;
  if (!found) {
    const live = await fetchLiveRate(base, target);
    if (live) {
      found = { rate: Math.round(live * 10000) / 10000, at: new Date().toISOString() };
      memory.set(key, found);
      if (stored) {
        // Volver a leer antes de guardar para no pisar un cambio del admin.
        const { fx: latest } = await readFx();
        await createAdminClient()
          .from("site_settings")
          .update({ fx: { ...latest, rates: { ...(latest.rates ?? {}), [key]: found } } })
          .eq("id", 1);
      }
    } else {
      found = cached ?? null; // sin conexión: usar el último conocido aunque sea viejo
    }
  }
  if (!found) return null;
  return { rate: found.rate * (1 + margin / 100), source: "auto", at: found.at, margin };
}

/** Compatibilidad: tipo de cambio a pesos. */
export const rateToMxn = (currency: string) => rateFor(currency, "MXN");

/** Convierte y redondea hacia arriba: a la unidad (peso, euro, sol) o, en pesos colombianos, a la centena. */
export const convertUp = (amount: number, rate: number, currency?: string) => {
  const step = currency?.toUpperCase() === "COP" ? 100 : 1;
  return Math.ceil(Math.round(amount * rate * 100) / 100 / step) * step;
};
export const toPesos = convertUp;

type PriceCourse = Pick<Course, "currency" | "price_monthly" | "price_full" | "price_monthly_mxn" | "price_full_mxn">;

/**
 * Precios de un curso en otra moneda. Pesos: el precio fijo en pesos del curso si lo tiene;
 * si no (y para euros), el precio principal convertido. null si el curso ya está en esa moneda.
 */
export async function altPrices(course: PriceCourse, targetRaw: string) {
  const target = targetRaw.toUpperCase();
  if (course.currency.toUpperCase() === target) return null;
  const manual = (v: number | null | undefined) => (target === "MXN" && Number(v) > 0 ? Number(v) : null);
  const manualMonthly = manual(course.price_monthly_mxn);
  const manualFull = manual(course.price_full_mxn);
  const needsRate = (!manualMonthly && Number(course.price_monthly) > 0) || (!manualFull && Number(course.price_full) > 0);
  const fx = needsRate ? await rateFor(course.currency, target) : null;
  const convert = (m: number | null, primary: number | null) => m ?? (fx && Number(primary) > 0 ? convertUp(Number(primary), fx.rate, target) : null);
  // Solo las formas de pago que el curso vende en su moneda principal.
  const monthly = Number(course.price_monthly) > 0 ? convert(manualMonthly, course.price_monthly) : null;
  const full = Number(course.price_full) > 0 ? convert(manualFull, course.price_full) : null;
  if (!monthly && !full) return null;
  return { currency: target, monthly, full, fx };
}

/** Compatibilidad: precios en pesos. */
export const pesoPrices = (course: PriceCourse) => altPrices(course, "MXN");

/** Todas las monedas alternativas disponibles para el curso (pesos, euros, pesos colombianos, soles). */
export async function allAltPrices(course: PriceCourse) {
  const list = await Promise.all(ALT_CURRENCIES.map((c) => altPrices(course, c).catch(() => null)));
  return list.filter((x): x is NonNullable<typeof x> => !!x);
}

"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import type { FxSettings } from "@/lib/payments/fx";
import type { ActionResult } from "@/lib/types";

const missing = (msg: string) => (msg.includes("fx") ? "Falta correr el SQL 0008 (tipo de cambio) en Supabase." : msg);

/** Guarda cómo se calcula el precio en pesos y euros de los cursos en dólares. */
export async function saveFx(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const num = (k: string) => Number(String(fd.get(k) ?? "").replace(",", "."));
  const mode = fd.get("mode") === "fixed" ? "fixed" : "auto";
  const fixed = num("fixed_rate");
  const eurMode = fd.get("eur_mode") === "fixed" ? "fixed" : "auto";
  const eurFixed = num("eur_fixed_rate");
  const margin = num("margin_percent") || 0;
  if (mode === "fixed" && !(fixed > 1 && fixed < 100)) return { error: "Pesos: escribe el tipo de cambio fijo, por ejemplo 18.50 (pesos por 1 dólar)." };
  if (eurMode === "fixed" && !(eurFixed > 0.3 && eurFixed < 3)) return { error: "Euros: escribe el tipo de cambio fijo, por ejemplo 0.92 (euros por 1 dólar)." };
  if (margin < -20 || margin > 50) return { error: "El ajuste debe estar entre -20 % y 50 %." };

  const { data, error: readErr } = await supabase.from("site_settings").select("fx").eq("id", 1).maybeSingle<{ fx: FxSettings | null }>();
  if (readErr) return { error: missing(readErr.message) };
  const round4 = (n: number) => (n > 0 ? Math.round(n * 10000) / 10000 : null);
  const fx: FxSettings = {
    ...(data?.fx ?? {}),
    mode,
    fixed_rate: round4(fixed),
    eur_mode: eurMode,
    eur_fixed_rate: round4(eurFixed),
    margin_percent: Math.round(margin * 100) / 100,
  };
  const { error } = await supabase.from("site_settings").upsert({ id: 1, fx });
  if (error) return { error: missing(error.message) };
  revalidatePath("/admin/pagos");
  return { ok: "Tipo de cambio guardado. Los precios en pesos y euros ya usan estos valores." };
}

/** Pregunta al medio de pago si un intento pendiente ya se cobró y, si sí, inscribe al alumno. */
export async function recheckCheckout(checkoutId: string) {
  await assertAdmin();
  const { getCheckout } = await import("@/lib/payments/fulfill");
  const { confirmCheckout } = await import("@/lib/payments/confirm");
  const checkout = await getCheckout(checkoutId);
  if (checkout) await confirmCheckout(checkout, { force: true });
  revalidatePath("/admin/pagos");
}

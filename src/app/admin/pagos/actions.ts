"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import type { FxSettings } from "@/lib/payments/fx";
import type { ActionResult } from "@/lib/types";

const missing = (msg: string) => (msg.includes("fx") ? "Falta correr el SQL 0008 (tipo de cambio) en Supabase." : msg);

/** Guarda cómo se calcula el precio en pesos de los cursos en dólares. */
export async function saveFx(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const mode = fd.get("mode") === "fixed" ? "fixed" : "auto";
  const fixed = Number(String(fd.get("fixed_rate") ?? "").replace(",", "."));
  const margin = Number(String(fd.get("margin_percent") ?? "0").replace(",", ".")) || 0;
  if (mode === "fixed" && !(fixed > 1 && fixed < 100)) return { error: "Escribe el tipo de cambio fijo, por ejemplo 18.50 (pesos por 1 dólar)." };
  if (margin < -20 || margin > 50) return { error: "El ajuste debe estar entre -20 % y 50 %." };

  const { data, error: readErr } = await supabase.from("site_settings").select("fx").eq("id", 1).maybeSingle<{ fx: FxSettings | null }>();
  if (readErr) return { error: missing(readErr.message) };
  const fx: FxSettings = {
    ...(data?.fx ?? {}),
    mode,
    fixed_rate: fixed > 0 ? Math.round(fixed * 10000) / 10000 : null,
    margin_percent: Math.round(margin * 100) / 100,
  };
  const { error } = await supabase.from("site_settings").upsert({ id: 1, fx });
  if (error) return { error: missing(error.message) };
  revalidatePath("/admin/pagos");
  return { ok: "Tipo de cambio guardado. Los precios en pesos ya usan este valor." };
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

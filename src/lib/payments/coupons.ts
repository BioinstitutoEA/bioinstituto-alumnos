import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Coupon } from "@/lib/types";

/** "erik 20" → "ERIK20". Solo letras, números, guion y guion bajo. */
export function normalizeCode(raw: string) {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 30);
}

/** Precio con descuento, redondeado a centavos. */
export function applyPercent(amount: number, percent: number) {
  return Math.round(amount * (100 - percent)) / 100;
}

export const APPLIES_LABEL: Record<Coupon["applies_to"], string> = {
  all: "cualquier forma de pago",
  full: "solo pago completo",
  monthly: "solo mensualidades",
};

/** Usos = compras pagadas con este cupón. */
export async function couponUses(couponId: string) {
  const { count } = await createAdminClient()
    .from("checkouts")
    .select("id", { count: "exact", head: true })
    .eq("coupon_id", couponId)
    .eq("status", "paid");
  return count ?? 0;
}

/** Busca el cupón del curso y revisa que se pueda usar. */
export async function findCoupon(courseId: string, rawCode: string): Promise<{ coupon: Coupon } | { error: string }> {
  const code = normalizeCode(rawCode);
  if (code.length < 3) return { error: "Escribe el código del cupón." };
  const { data } = await createAdminClient()
    .from("coupons")
    .select("*")
    .eq("course_id", courseId)
    .eq("code", code)
    .maybeSingle<Coupon>();
  if (!data) {
    const student = await studentCoupon(courseId, code);
    if (student) return { coupon: student };
  } else if (data.is_student) {
    // Cupón del código de alumno: sigue el porcentaje actual del panel (0 = código apagado).
    const s = await studentSettings();
    if (!s || normalizeCode(s.student_code) !== code || s.student_percent <= 0) return { error: "Ese cupón no existe o ya no está activo." };
    if (data.percent !== s.student_percent) {
      await createAdminClient().from("coupons").update({ percent: s.student_percent, paypal_plan_id: null, paypal_plan_key: null }).eq("id", data.id);
      data.percent = s.student_percent;
      data.paypal_plan_id = null;
      data.paypal_plan_key = null;
    }
  }
  if (!data || !data.active) return { error: "Ese cupón no existe o ya no está activo." };
  if (data.expires_at && new Date(data.expires_at) < new Date()) return { error: "Ese cupón ya venció." };
  if (data.max_uses && (await couponUses(data.id)) >= data.max_uses) return { error: "Ese cupón ya se agotó." };
  return { coupon: data };
}

async function studentSettings() {
  const { data } = await createAdminClient()
    .from("site_settings")
    .select("student_code, student_percent")
    .eq("id", 1)
    .maybeSingle<{ student_code: string; student_percent: number }>();
  return data;
}

/**
 * Código de alumno (p. ej. "SOY EL ARTE DE SANAR"): vale en cualquier curso o evento.
 * La primera vez que se usa en un curso se crea su cupón, para que pagos, reportes y PayPal funcionen igual que con los demás.
 */
async function studentCoupon(courseId: string, code: string) {
  const s = await studentSettings();
  if (!s || s.student_percent <= 0 || normalizeCode(s.student_code) !== code) return null;
  const admin = createAdminClient();
  await admin
    .from("coupons")
    .upsert({ course_id: courseId, code, percent: s.student_percent, applies_to: "all", is_student: true }, { onConflict: "course_id,code", ignoreDuplicates: true });
  const { data } = await admin.from("coupons").select("*").eq("course_id", courseId).eq("code", code).maybeSingle<Coupon>();
  return data && data.active ? data : null;
}

/** Mensaje si el cupón no aplica a la forma de pago elegida. */
export function couponKindError(coupon: Coupon, kind: "monthly" | "full") {
  if (coupon.applies_to === "full" && kind !== "full") return "Este cupón solo aplica al pago completo.";
  if (coupon.applies_to === "monthly" && kind !== "monthly") return "Este cupón solo aplica al pago mensual.";
  return null;
}

/** Lee el formulario de cupón del panel. `prefix` permite reusar los campos dentro de "Nuevo curso". */
export function couponFromForm(fd: FormData, endOfDay: (date: string) => string | null, prefix = "") {
  const get = (k: string) => String(fd.get(prefix + k) ?? "").trim();
  const code = normalizeCode(get("code"));
  const percent = Number(get("percent"));
  const applies = get("applies_to");
  const maxUses = get("max_uses") ? Number(get("max_uses")) : null;
  const expires = get("expires_on");
  if (code.length < 3) return { error: "El código del cupón debe tener al menos 3 letras o números (sin espacios)." };
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) return { error: "El descuento debe ser un número entero de 1 a 100." };
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) return { error: "El número de usos debe ser 1 o más (o déjalo vacío)." };
  return {
    row: {
      code,
      percent,
      applies_to: (["all", "full", "monthly"].includes(applies) ? applies : "all") as Coupon["applies_to"],
      max_uses: maxUses,
      expires_at: expires ? endOfDay(expires) : null,
    },
  };
}

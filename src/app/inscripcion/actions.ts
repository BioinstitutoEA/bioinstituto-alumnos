"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { enabledProviders, minOnlineAmount, providerTakesCurrency, type PayProvider } from "@/lib/payments/config";
import { createMpCheckout } from "@/lib/payments/mercadopago";
import { createPaypalCheckout } from "@/lib/payments/paypal";
import { createStripeCheckout } from "@/lib/payments/stripe";
import type { CheckoutRow } from "@/lib/payments/fulfill";
import { applyPercent, couponKindError, findCoupon } from "@/lib/payments/coupons";
import type { ActionResult, Coupon, Course } from "@/lib/types";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export type CouponPreview = { code: string; percent: number; appliesTo: Coupon["applies_to"] } | { error: string };

/** Revisa el cupón desde la página de pago para mostrar el precio con descuento. */
export async function previewCoupon(courseId: string, rawCode: string): Promise<CouponPreview> {
  if (!/^[0-9a-f-]{36}$/i.test(courseId)) return { error: "Curso no válido." };
  const found = await findCoupon(courseId, String(rawCode ?? ""));
  if ("error" in found) return found;
  return { code: found.coupon.code, percent: found.coupon.percent, appliesTo: found.coupon.applies_to };
}

/** Registra el intento de compra y manda al alumno a la página de pago del procesador elegido. */
export async function startCheckout(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const kind = str(fd, "kind") === "full" ? "full" : "monthly";
  const provider = str(fd, "provider") as PayProvider;
  const email = str(fd, "email").toLowerCase();
  const full_name = str(fd, "full_name");
  const phone = str(fd, "phone") || null;

  const couponCode = str(fd, "coupon");

  if (!full_name) return { error: "Escribe tu nombre completo." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Escribe un correo válido. Ahí recibirás tu acceso." };
  if (fd.get("accept") !== "on") return { error: "Debes aceptar los términos y condiciones." };

  const admin = createAdminClient();
  const { data: course } = await admin
    .from("courses")
    .select("*")
    .eq("id", courseId)
    .eq("published", true)
    .eq("enrollment_open", true)
    .maybeSingle<Course>();
  if (!course) return { error: "Este curso no tiene inscripciones abiertas." };

  if (course.capacity) {
    const { data: taken } = await admin.rpc("seats_taken", { p_course: course.id });
    if ((taken ?? 0) >= course.capacity) return { error: "Lo sentimos, el cupo está lleno." };
  }

  // Moneda: la principal del curso, o la que eligió el alumno (pesos / euros) convertida.
  const { ALT_CURRENCIES, altPrices } = await import("@/lib/payments/fx");
  const chosen = str(fd, "pay_currency").toUpperCase();
  const wantsAlt = (ALT_CURRENCIES as readonly string[]).includes(chosen) && course.currency.toUpperCase() !== chosen;
  const alt = wantsAlt ? await altPrices(course, chosen).catch(() => null) : null;
  const altAmount = kind === "full" ? alt?.full : alt?.monthly;
  if (wantsAlt && !(Number(altAmount) > 0)) {
    const name = ({ EUR: "euros", COP: "pesos colombianos", PEN: "soles", MXN: "pesos" } as Record<string, string>)[chosen] ?? chosen;
    return { error: `El pago en ${name} no está disponible en este momento. Elige dólares o intenta más tarde.` };
  }
  const currency = wantsAlt ? chosen : course.currency;
  const listAmount = wantsAlt ? Number(altAmount) : kind === "full" ? course.price_full : course.price_monthly;
  if (!listAmount || listAmount <= 0) return { error: "Esta opción de pago no está disponible para este curso." };

  // Cupón de descuento (se vuelve a validar aquí aunque la página ya lo haya revisado).
  let coupon: Coupon | null = null;
  if (couponCode) {
    const found = await findCoupon(course.id, couponCode);
    if ("error" in found) return { error: found.error };
    const kindError = couponKindError(found.coupon, kind);
    if (kindError) return { error: kindError };
    coupon = found.coupon;
  }
  const amount = coupon ? applyPercent(Number(listAmount), coupon.percent) : Number(listAmount);
  const couponFields = coupon ? { coupon_id: coupon.id, coupon_code: coupon.code, list_amount: listAmount } : {};

  // Cupón del 100 %: se inscribe sin pasar por el cobro.
  if (amount <= 0) {
    const { data: free, error: freeErr } = await admin
      .from("checkouts")
      .insert({ course_id: course.id, kind: "full", provider: "cupon", email, full_name, phone, amount: 0, currency, ...couponFields })
      .select("*")
      .single<CheckoutRow>();
    if (freeErr || !free) return { error: "No se pudo completar la inscripción. Intenta de nuevo." };
    try {
      const { fulfillPayment } = await import("@/lib/payments/fulfill");
      await fulfillPayment({
        provider: "cupon",
        courseId: course.id,
        email,
        fullName: full_name,
        phone,
        kind: "full",
        externalPaymentId: `cupon-${free.id}`,
        amount: 0,
        currency,
        checkoutId: free.id,
        raw: { coupon: coupon?.code },
      });
    } catch (e) {
      console.error("startCheckout cupón 100%", e);
      await admin.from("checkouts").update({ status: "failed" }).eq("id", free.id);
      return { error: "No se pudo completar la inscripción. Intenta de nuevo o escríbenos." };
    }
    redirect(`/inscripcion/gracias?c=${free.id}`);
  }

  if (!enabledProviders().includes(provider)) return { error: "Elige una forma de pago." };
  if (!providerTakesCurrency(provider, currency)) return { error: "PayPal no acepta esta moneda. Elige pagar con tarjeta, o en dólares con PayPal." };
  if (amount < minOnlineAmount(currency)) return { error: "El monto con descuento es demasiado bajo para cobrarse en línea. Escríbenos." };

  const { data: checkout, error } = await admin
    .from("checkouts")
    .insert({ course_id: course.id, kind, provider, email, full_name, phone, amount, currency, ...couponFields })
    .select("*")
    .single<CheckoutRow>();
  if (error || !checkout) return { error: "No se pudo iniciar el pago. Intenta de nuevo." };

  let url: string;
  try {
    const create = provider === "stripe" ? createStripeCheckout : provider === "mercadopago" ? createMpCheckout : createPaypalCheckout;
    const res = await create(checkout, course);
    url = res.url;
    await admin.from("checkouts").update({ provider_ref: res.ref }).eq("id", checkout.id);
  } catch (e) {
    const detail = String(e instanceof Error ? e.message : e).slice(0, 900);
    console.error("startCheckout", provider, detail);
    await admin.from("checkouts").update({ status: "failed" }).eq("id", checkout.id);
    // Queda en Admin → Pagos → "Avisos con error" para poder ver la causa exacta.
    await admin
      .from("webhook_events")
      .insert({
        provider,
        event_id: `checkout:${checkout.id}`,
        event_type: `no se pudo abrir el pago (${kind === "full" ? "pago completo" : "mensualidad"}) · ${email}`,
        status: "error",
        error: detail,
      })
      .then(({ error: logErr }) => logErr && console.error("log checkout error", logErr.message));
    const hint = paymentErrorHint(provider, detail);
    return { error: `No se pudo conectar con el medio de pago${hint ? `: ${hint}` : ""}. Intenta de nuevo o elige otra forma de pago.` };
  }
  redirect(url);
}

/** Crear la contraseña en la página de "pago confirmado" (solo cuentas nuevas; ver firstPasswordAccount). */
export async function setFirstPassword(checkoutId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) return { error: "La contraseña debe tener al menos 8 caracteres." };
  if (password !== String(fd.get("confirm") ?? "")) return { error: "Las contraseñas no coinciden." };
  const { firstPasswordAccount } = await import("@/lib/payments/first-password");
  const acc = await firstPasswordAccount(checkoutId);
  if (!acc) return { error: "Tu cuenta ya tiene contraseña. Entra con tu correo o usa “Olvidé mi contraseña”." };
  const { error } = await createAdminClient().auth.admin.updateUserById(acc.userId, { password, email_confirm: true });
  if (error) return { error: "No se pudo guardar la contraseña. Intenta de nuevo." };
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { error: e2 } = await supabase.auth.signInWithPassword({ email: acc.email, password });
  if (e2) redirect("/login");
  redirect("/?bienvenida=1");
}

/** Explicación corta de los errores más comunes del procesador (se muestra en la página de pago). */
function paymentErrorHint(provider: string, detail: string) {
  const d = detail.toLowerCase();
  if (provider === "mercadopago") {
    if (d.includes("currency") || d.includes("moneda"))
      return "Mercado Pago solo cobra en pesos mexicanos (MXN); si el curso tiene opción en pesos, elígela";
    if (d.includes("same") || d.includes("collector") || d.includes("yourself") || d.includes("mismo"))
      return "el correo es el mismo de la cuenta de Mercado Pago que recibe los pagos; usa otro correo";
    if (d.includes("→ 401") || d.includes("invalid_token") || d.includes("invalid access token") || d.includes("unauthorized"))
      return "Mercado Pago no aceptó la llave de acceso configurada";
    if (d.includes("payer_email") || d.includes("email")) return "Mercado Pago no aceptó el correo";
    if (d.includes("amount") || d.includes("transaction_amount")) return "Mercado Pago no aceptó el monto";
    if (d.includes("test")) return "la cuenta de Mercado Pago está en modo de prueba";
  }
  if (provider === "paypal" && (d.includes("→ 401") || d.includes("invalid_client"))) return "PayPal no aceptó las llaves configuradas";
  if (provider === "stripe" && d.includes("api key")) return "Stripe no aceptó la llave configurada";
  return "";
}

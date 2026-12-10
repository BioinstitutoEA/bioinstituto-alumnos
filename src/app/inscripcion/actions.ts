"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { enabledProviders, type PayProvider } from "@/lib/payments/config";
import { createMpCheckout } from "@/lib/payments/mercadopago";
import { createPaypalCheckout } from "@/lib/payments/paypal";
import { createStripeCheckout } from "@/lib/payments/stripe";
import type { CheckoutRow } from "@/lib/payments/fulfill";
import type { ActionResult, Course } from "@/lib/types";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Registra el intento de compra y manda al alumno a la página de pago del procesador elegido. */
export async function startCheckout(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const kind = str(fd, "kind") === "full" ? "full" : "monthly";
  const provider = str(fd, "provider") as PayProvider;
  const email = str(fd, "email").toLowerCase();
  const full_name = str(fd, "full_name");
  const phone = str(fd, "phone") || null;

  if (!full_name) return { error: "Escribe tu nombre completo." };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Escribe un correo válido. Ahí recibirás tu acceso." };
  if (!enabledProviders().includes(provider)) return { error: "Elige una forma de pago." };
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

  const amount = kind === "full" ? course.price_full : course.price_monthly;
  if (!amount || amount <= 0) return { error: "Esta opción de pago no está disponible para este curso." };

  const { data: checkout, error } = await admin
    .from("checkouts")
    .insert({ course_id: course.id, kind, provider, email, full_name, phone, amount, currency: course.currency })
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
    console.error("startCheckout", provider, e);
    await admin.from("checkouts").update({ status: "failed" }).eq("id", checkout.id);
    return { error: "No se pudo conectar con el medio de pago. Intenta de nuevo o elige otra forma de pago." };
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

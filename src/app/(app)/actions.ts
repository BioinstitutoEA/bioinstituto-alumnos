"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { stripePortalUrl } from "@/lib/payments/stripe";
import { requireUser } from "@/lib/auth";
import type { ActionResult } from "@/lib/types";

export async function toggleLessonDone(lessonId: string, done: boolean, path: string) {
  const { supabase, user } = await requireUser();
  if (done) {
    await supabase.from("lesson_progress").upsert({ user_id: user.id, lesson_id: lessonId });
  } else {
    await supabase.from("lesson_progress").delete().eq("user_id", user.id).eq("lesson_id", lessonId);
  }
  revalidatePath(path);
}

export async function updateMyProfile(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase, user } = await requireUser();
  const full_name = String(fd.get("full_name") || "").trim();
  const phone = String(fd.get("phone") || "").trim() || null;
  if (!full_name) return { error: "Escribe tu nombre." };
  const { error } = await supabase.from("profiles").update({ full_name, phone }).eq("id", user.id);
  if (error) return { error: "No se pudo guardar." };
  revalidatePath("/cuenta");
  return { ok: "Datos guardados." };
}

/** Abre el portal de Stripe para actualizar tarjeta o pagar una mensualidad pendiente. */
export async function openCardPortal(enrollmentId: string) {
  const { supabase, user } = await requireUser();
  const { data: e } = await supabase
    .from("enrollments")
    .select("subscription_provider, subscription_id")
    .eq("id", enrollmentId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!e || e.subscription_provider !== "stripe" || !e.subscription_id) redirect("/cuenta");
  redirect(await stripePortalUrl(e.subscription_id, "/cuenta"));
}

/** El miembro cancela la renovación automática de su membresía; conserva el acceso hasta el fin del mes pagado. */
export async function cancelMyMembership(enrollmentId: string) {
  const { user } = await requireUser();
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { cancelSubscription } = await import("@/lib/payments/subscriptions");
  const admin = createAdminClient();
  const { data: e } = await admin
    .from("enrollments")
    .select("id, notes, subscription_provider, subscription_id, course:courses!inner(modality)")
    .eq("id", enrollmentId)
    .eq("user_id", user.id)
    .maybeSingle();
  const course = e?.course as unknown as { modality: string } | undefined;
  if (!e || course?.modality !== "membership" || !e.subscription_id || !e.subscription_provider) redirect("/cuenta");
  if (!["stripe", "mercadopago", "paypal"].includes(e.subscription_provider)) redirect("/cuenta?cancelar=externo");
  try {
    await cancelSubscription(e.subscription_provider, e.subscription_id);
  } catch (err) {
    console.error("cancelMyMembership", err);
    redirect("/cuenta?cancelar=error");
  }
  const note = `[${new Date().toISOString().slice(0, 10)}] El alumno canceló la renovación de su membresía.`;
  await admin
    .from("enrollments")
    .update({ subscription_provider: null, subscription_id: null, notes: [e.notes, note].filter(Boolean).join(" ") })
    .eq("id", e.id);
  revalidatePath("/cuenta");
  redirect("/cuenta?cancelar=ok");
}

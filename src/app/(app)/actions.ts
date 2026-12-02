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
    .select("subscription_provider, subscription_id, course:courses(slug)")
    .eq("id", enrollmentId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!e || e.subscription_provider !== "stripe" || !e.subscription_id) redirect("/cuenta");
  redirect(await stripePortalUrl(e.subscription_id, "/cuenta"));
}

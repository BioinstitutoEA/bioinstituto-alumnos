"use server";

import { revalidatePath } from "next/cache";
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

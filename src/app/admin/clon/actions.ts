"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertAdmin } from "@/lib/auth";
import type { ActionResult } from "@/lib/types";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const int = (fd: FormData, k: string, min: number, max: number, def: number) => {
  const n = Math.floor(Number(str(fd, k)));
  return Number.isFinite(n) && n >= min && n <= max ? n : def;
};

/** Lee el texto de un documento: lo pegado en el cuadro o un archivo .txt / .md. */
async function documentText(fd: FormData) {
  const file = fd.get("file");
  if (file instanceof File && file.size > 0) {
    if (file.size > 5_000_000) throw new Error("El archivo es muy grande (máximo 5 MB de texto).");
    if (!/\.(txt|md|markdown|srt|vtt)$/i.test(file.name)) throw new Error("Sube el texto como archivo .txt o .md (de Word: Guardar como → Texto sin formato).");
    return (await file.text()).trim();
  }
  return str(fd, "content");
}

export async function saveCloneSettings(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase
    .from("clone_settings")
    .update({
      enabled: fd.get("enabled") === "on",
      persona: str(fd, "persona"),
      welcome: str(fd, "welcome"),
      free_messages: int(fd, "free_messages", 1, 50, 6),
      member_daily_messages: int(fd, "member_daily_messages", 1, 1000, 60),
      conversation_max_messages: int(fd, "conversation_max_messages", 4, 200, 40),
      membership_course_id: str(fd, "membership_course_id") || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);
  if (error) return { error: error.message };
  revalidatePath("/admin/clon");
  return { ok: "Configuración guardada." };
}

export async function addCloneDocument(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  let content: string;
  try {
    content = await documentText(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const file = fd.get("file");
  const title = str(fd, "title") || (file instanceof File && file.name ? file.name.replace(/\.[^.]+$/, "") : "");
  if (!title) return { error: "Ponle un título al documento." };
  if (!content) return { error: "Pega el texto o sube un archivo." };
  const { error } = await supabase.from("clone_documents").insert({ title, content, chars: content.length, mode: "prompt", position: int(fd, "position", 0, 9999, 0) });
  if (error) return { error: error.message };
  revalidatePath("/admin/clon");
  return { ok: `“${title}” agregado al conocimiento del clon.` };
}

export async function updateCloneDocument(id: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  let content: string;
  try {
    content = await documentText(fd);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (!str(fd, "title") || !content) return { error: "El título y el texto no pueden quedar vacíos." };
  const { error } = await supabase
    .from("clone_documents")
    .update({
      title: str(fd, "title"),
      content,
      chars: content.length,
      enabled: fd.get("enabled") === "on",
      position: int(fd, "position", 0, 9999, 0),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin/clon");
  revalidatePath(`/admin/clon/documentos/${id}`);
  return { ok: "Documento guardado." };
}

export async function toggleCloneDocument(id: string, enabled: boolean) {
  const { supabase } = await assertAdmin();
  await supabase.from("clone_documents").update({ enabled, updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/clon");
}

export async function deleteCloneDocument(id: string) {
  const { supabase } = await assertAdmin();
  await supabase.from("clone_documents").delete().eq("id", id);
  revalidatePath("/admin/clon");
  redirect("/admin/clon");
}

"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { parseBlocks } from "@/lib/blocks";
import { localDateTimeInTz, toDateTimeInput } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult, CourseModule } from "@/lib/types";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const strOrNull = (fd: FormData, k: string) => str(fd, k) || null;
const refresh = (courseId: string) => {
  revalidatePath(`/admin/cursos/${courseId}`);
  revalidatePath("/", "layout");
};

// ======================= PÁGINA DE VENTA Y BIENVENIDAS =======================

export async function saveSalesPage(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase
    .from("courses")
    .update({ sales_blocks: parseBlocks(fd.get("sales_blocks")) })
    .eq("id", courseId);
  if (error) return { error: error.message };
  refresh(courseId);
  return { ok: "Página de venta guardada." };
}

export async function saveCourseWelcome(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase.from("courses").update({ welcome_blocks: parseBlocks(fd.get("welcome_blocks")) }).eq("id", courseId);
  if (error) return { error: error.message };
  refresh(courseId);
  return { ok: "Bienvenida del curso guardada." };
}

export async function saveSiteWelcome(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase
    .from("site_settings")
    .upsert({ id: 1, welcome_blocks: parseBlocks(fd.get("welcome_blocks")), updated_at: new Date().toISOString() });
  if (error) return { error: error.message.includes("site_settings") ? "Falta correr el SQL 0003 en Supabase." : error.message };
  revalidatePath("/", "layout");
  return { ok: "Bienvenida general guardada." };
}

/** Botón "Próximos eventos" y código de descuento de alumno (inicio de la academia). */
export async function saveStudentPerks(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const code = String(fd.get("student_code") ?? "").trim().slice(0, 60);
  const percent = Math.floor(Number(fd.get("student_percent")));
  const eventsUrl = String(fd.get("events_url") ?? "").trim();
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return { error: "El descuento debe ser de 0 a 100 (0 = no mostrar código)." };
  const letters = code.normalize("NFD").replace(/[^A-Za-z0-9_-]/g, "");
  if (percent > 0 && (letters.length < 3 || letters.length > 30)) return { error: "El código debe tener de 3 a 30 letras o números (los espacios no cuentan)." };
  if (eventsUrl && !/^(https?:\/\/|\/)/.test(eventsUrl)) return { error: "El enlace debe empezar con https:// (o con / para una página de la plataforma)." };
  const { error } = await supabase
    .from("site_settings")
    .upsert({ id: 1, student_code: code || "SOY EL ARTE DE SANAR", student_percent: percent, events_url: eventsUrl || "https://linktr.ee/erikarias", updated_at: new Date().toISOString() });
  if (error) return { error: error.message.includes("student_") || error.message.includes("events_url") ? "Falta correr el SQL 0012 en Supabase." : error.message };
  revalidatePath("/", "layout");
  return { ok: "Guardado." };
}

// ======================= ZOOM =======================

/** Crea la reunión de Zoom del curso (un solo enlace para todas las sesiones). */
export async function createCourseZoom(courseId: string): Promise<ActionResult> {
  await assertAdmin();
  const { zoomConfigured, createZoomMeeting } = await import("@/lib/zoom");
  if (!zoomConfigured()) return { error: "Falta conectar Zoom: agrega ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID y ZOOM_CLIENT_SECRET en Netlify." };
  const admin = createAdminClient();
  const { data: course } = await admin.from("courses").select("title").eq("id", courseId).single();
  try {
    const m = await createZoomMeeting(course?.title ?? "Clase en vivo");
    const { error } = await admin.from("course_live").upsert({
      course_id: courseId,
      zoom_url: m.join_url,
      zoom_meeting_id: m.id,
      zoom_passcode: m.password,
      updated_at: new Date().toISOString(),
    });
    if (error) return { error: error.message };
  } catch (e) {
    return { error: (e as Error).message };
  }
  refresh(courseId);
  return { ok: "Reunión de Zoom creada. Los alumnos ya ven el enlace en su salón." };
}

/** Avisar por correo a los inscritos que cambió el enlace de Zoom. */
export async function notifyZoomChange(courseId: string): Promise<ActionResult> {
  await assertAdmin();
  const { sendCourseNotice } = await import("@/lib/email/notices");
  const r = await sendCourseNotice(courseId, "zoom");
  if ("skipped" in r) return { error: "El envío de correos no está configurado." };
  return r.failed ? { error: `Enviados ${r.sent}; fallaron ${r.failed}.` } : { ok: `Aviso enviado a ${r.sent} inscrito(s).` };
}

// ======================= MÓDULOS =======================

function moduleFields(fd: FormData) {
  return {
    title: str(fd, "title"),
    starts_at: localDateTimeInTz(str(fd, "starts_at")),
    position: Math.floor(Number(str(fd, "position") || 0)) || 0,
    zoom_url: strOrNull(fd, "zoom_url"),
    zoom_passcode: strOrNull(fd, "zoom_passcode"),
    content_blocks: parseBlocks(fd.get("content_blocks")),
  };
}

export async function createModule(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const f = moduleFields(fd);
  if (!f.title) return { error: "Escribe el nombre del módulo." };
  if (!str(fd, "position")) {
    const { count } = await supabase.from("course_modules").select("id", { count: "exact", head: true }).eq("course_id", courseId);
    f.position = (count ?? 0) + 1;
  }
  const { error } = await supabase.from("course_modules").insert({ ...f, course_id: courseId });
  if (error) return { error: error.message };
  refresh(courseId);
  return { ok: `Módulo “${f.title}” creado.` };
}

export async function updateModule(moduleId: string, courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const f = moduleFields(fd);
  if (!f.title) return { error: "Escribe el nombre del módulo." };
  const { data: old } = await supabase.from("course_modules").select("starts_at").eq("id", moduleId).single<Pick<CourseModule, "starts_at">>();
  const dateChanged = toDateTimeInput(old?.starts_at) !== str(fd, "starts_at");
  const { error } = await supabase
    .from("course_modules")
    .update({ ...f, ...(dateChanged ? { reminder_sent_at: null } : {}) })
    .eq("id", moduleId);
  if (error) return { error: error.message };
  refresh(courseId);
  return { ok: "Módulo guardado." };
}

export async function deleteModule(moduleId: string, courseId: string) {
  const { supabase } = await assertAdmin();
  // Los materiales del módulo se borran con él: quitar también sus archivos.
  const { data: mats } = await supabase.from("course_materials").select("file_path").eq("module_id", moduleId);
  if (mats?.length) await createAdminClient().storage.from("materiales").remove(mats.map((m) => m.file_path));
  await supabase.from("course_modules").delete().eq("id", moduleId);
  refresh(courseId);
}

// ======================= MATERIALES =======================

/** Registra un archivo que el navegador del admin ya subió al almacenamiento privado. */
export async function addMaterial(
  courseId: string,
  m: { title: string; moduleId: string | null; path: string; fileName: string; size: number; mime: string; visibleFrom: string },
): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  if (!m.path.startsWith(`${courseId}/`)) return { error: "Archivo no válido." };
  const { count } = await supabase.from("course_materials").select("id", { count: "exact", head: true }).eq("course_id", courseId);
  const { error } = await supabase.from("course_materials").insert({
    course_id: courseId,
    module_id: m.moduleId || null,
    title: m.title.trim().slice(0, 200) || m.fileName,
    file_path: m.path,
    file_name: m.fileName.slice(0, 200),
    file_size: m.size,
    mime_type: m.mime || null,
    visible_from: localDateTimeInTz(m.visibleFrom),
    position: (count ?? 0) + 1,
  });
  if (error) {
    await createAdminClient().storage.from("materiales").remove([m.path]);
    return { error: error.message };
  }
  refresh(courseId);
  return { ok: "Material agregado." };
}

export async function updateMaterial(id: string, courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  if (!str(fd, "title")) return { error: "Ponle un nombre al material." };
  const { error } = await supabase
    .from("course_materials")
    .update({
      title: str(fd, "title"),
      description: strOrNull(fd, "description"),
      module_id: strOrNull(fd, "module_id"),
      visible_from: localDateTimeInTz(str(fd, "visible_from")),
      position: Math.floor(Number(str(fd, "position") || 0)) || 0,
    })
    .eq("id", id);
  if (error) return { error: error.message };
  refresh(courseId);
  return { ok: "Material guardado." };
}

export async function deleteMaterial(id: string, courseId: string) {
  const { supabase } = await assertAdmin();
  const { data } = await supabase.from("course_materials").select("file_path").eq("id", id).single();
  await supabase.from("course_materials").delete().eq("id", id);
  if (data?.file_path) await createAdminClient().storage.from("materiales").remove([data.file_path]);
  refresh(courseId);
}

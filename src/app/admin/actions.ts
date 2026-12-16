"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertAdmin, siteUrl } from "@/lib/auth";
import { endOfDayInTz, localDateTimeInTz, slugify, toDateTimeInput } from "@/lib/format";
import { safeUrl } from "@/lib/blocks";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult, Modality, Plan } from "@/lib/types";
import { parseLessonLines, parseYouTubeId } from "@/lib/youtube";

const PLANS: Plan[] = ["monthly", "full", "scholarship", "courtesy"];
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const strOrNull = (fd: FormData, k: string) => str(fd, k) || null;

// ======================= ALUMNOS =======================

/**
 * Crea (o encuentra) al alumno y opcionalmente lo inscribe. Acceso de una cuenta nueva:
 *  - "invite": le llega el correo para crear su contraseña (como siempre);
 *  - "email": su contraseña es su mismo correo (sin correo); luego la cambia desde Mi cuenta.
 */
export async function createStudent(_: ActionResult, fd: FormData): Promise<ActionResult> {
  await assertAdmin();
  const admin = createAdminClient();
  const email = str(fd, "email").toLowerCase();
  const full_name = str(fd, "full_name");
  const phone = strOrNull(fd, "phone");
  const mode = str(fd, "access_mode") === "email" ? "email" : "invite";
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Correo no válido." };

  let userId: string;
  const { data: existing } = await admin.from("profiles").select("id, full_name").eq("email", email).maybeSingle();
  if (existing && mode === "email") {
    return {
      error: `Este correo ya está registrado en la plataforma${existing.full_name ? ` (${existing.full_name})` : ""}. Su contraseña no se puede cambiar por su correo: elige la opción 1 "Enviarle un correo" para inscribirla.`,
    };
  }
  if (existing) {
    userId = existing.id;
  } else if (mode === "email") {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: email,
      email_confirm: true,
      user_metadata: { full_name, password_is_email: true },
    });
    if (error || !data.user) return { error: `No se pudo crear la cuenta: ${passwordError(error?.message)}` };
    userId = data.user.id;
  } else {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name },
      redirectTo: `${siteUrl()}/auth/confirm?next=/nueva-contrasena`,
    });
    if (error || !data.user) return { error: `No se pudo crear la cuenta: ${error?.message ?? "error desconocido"}` };
    userId = data.user.id;
  }

  await admin.from("profiles").update({ full_name, phone }).eq("id", userId);

  const courseId = str(fd, "course_id");
  if (courseId) {
    const res = await insertEnrollment(userId, courseId, fd);
    if (res?.error) return res;
  }

  // Opción "su correo es su contraseña": correo de bienvenida con sus datos de acceso.
  let aviso = "";
  if (!existing && mode === "email") {
    const { sendWelcomeEmailPassword } = await import("@/lib/email/notices");
    aviso = await sendWelcomeEmailPassword({ email, fullName: full_name, courseId: courseId || null })
      .then((r) => (r.sent ? "enviado" : "sin-correo"))
      .catch((e) => {
        console.error("sendWelcomeEmailPassword", e);
        return "error";
      });
  }

  revalidatePath("/admin/alumnos");
  redirect(`/admin/alumnos/${userId}?creado=${existing ? "existente" : mode === "email" ? "correo" : "nuevo"}${aviso ? `&aviso=${aviso}` : ""}`);
}

/** Para el formulario de alta: ¿ese correo ya tiene cuenta? */
export async function checkStudentEmail(rawEmail: string): Promise<{ exists: boolean; name: string | null }> {
  await assertAdmin();
  const email = String(rawEmail ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { exists: false, name: null };
  const { data } = await createAdminClient().from("profiles").select("full_name").eq("email", email).maybeSingle();
  return { exists: !!data, name: (data?.full_name as string | undefined)?.trim() || null };
}

/** Mensaje claro si Supabase rechaza la contraseña (p. ej. por reglas de seguridad de contraseñas). */
function passwordError(msg?: string) {
  const m = (msg ?? "").toLowerCase();
  if (m.includes("password")) return "Supabase no aceptó el correo como contraseña (revisa Authentication → Policies / Password requirements). Usa mejor la opción de enviar correo.";
  if (m.includes("already") || m.includes("registered")) return "ese correo ya tiene cuenta.";
  return msg ?? "error desconocido";
}

/** Pone el correo del alumno como su contraseña (para cuentas que el admin registra a mano). */
export async function setEmailAsPassword(userId: string): Promise<ActionResult> {
  const { profile: me } = await assertAdmin();
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user?.email) return { error: "No se encontró el usuario." };
  if (data.user.id === me.id) return { error: "No puedes cambiar tu propia contraseña desde aquí." };
  const { data: prof } = await admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (prof?.role === "admin") return { error: "No se puede usar con cuentas de administrador." };
  const email = data.user.email.toLowerCase();
  const { error: upErr } = await admin.auth.admin.updateUserById(userId, {
    password: email,
    email_confirm: true,
    user_metadata: { ...(data.user.user_metadata ?? {}), password_is_email: true },
  });
  if (upErr) return { error: passwordError(upErr.message) };
  return { ok: `Listo. Ahora entra con su correo como usuario y como contraseña: ${email}` };
}

export async function updateStudent(userId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: str(fd, "full_name"), phone: strOrNull(fd, "phone") })
    .eq("id", userId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/alumnos/${userId}`);
  return { ok: "Datos guardados." };
}

/** Reenvía el correo de acceso: invitación si nunca entró, recuperación si ya tenía contraseña. */
export async function sendAccessEmail(userId: string): Promise<ActionResult> {
  await assertAdmin();
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user?.email) return { error: "No se encontró el usuario." };
  const redirectTo = `${siteUrl()}/auth/confirm?next=/nueva-contrasena`;

  if (!data.user.email_confirmed_at) {
    const r = await admin.auth.admin.inviteUserByEmail(data.user.email, { redirectTo });
    if (r.error) return { error: r.error.message };
    return { ok: "Invitación reenviada." };
  }
  const r = await admin.auth.resetPasswordForEmail(data.user.email, { redirectTo });
  if (r.error) return { error: r.error.message };
  return { ok: "Se envió un enlace para crear una nueva contraseña." };
}

// ======================= INSCRIPCIONES =======================

async function insertEnrollment(userId: string, courseId: string, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const plan = str(fd, "plan") as Plan;
  if (!PLANS.includes(plan)) return { error: "Tipo de acceso no válido." };
  const accessDate = str(fd, "access_until");

  const { data: enr, error } = await supabase
    .from("enrollments")
    .insert({
      user_id: userId,
      course_id: courseId,
      plan,
      access_until: accessDate ? endOfDayInTz(accessDate) : null,
      notes: strOrNull(fd, "notes"),
      source: "manual",
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { error: "Ese alumno ya está inscrito en ese curso." };
    return { error: error.message };
  }

  // Opcional: registrar el primer pago al mismo tiempo (extiende 1+ meses desde hoy).
  const months = Number(str(fd, "pay_months") || 0);
  if (plan === "monthly" && months > 0) {
    const { error: payErr } = await supabase.rpc("apply_payment", {
      p_enrollment: enr.id,
      p_months: months,
      p_amount: str(fd, "amount") ? Number(str(fd, "amount")) : null,
      p_currency: str(fd, "currency") || "MXN",
      p_provider: str(fd, "provider") || "manual",
    });
    if (payErr) return { error: payErr.message };
  }
  return null;
}

export async function enrollStudent(userId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const courseId = str(fd, "course_id");
  if (!courseId) return { error: "Elige un curso." };
  const res = await insertEnrollment(userId, courseId, fd);
  if (res?.error) return res;
  revalidatePath(`/admin/alumnos/${userId}`);
  return { ok: "Alumno inscrito." };
}

export async function updateEnrollment(enrollmentId: string, userId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const plan = str(fd, "plan") as Plan;
  if (!PLANS.includes(plan)) return { error: "Tipo de acceso no válido." };
  const accessDate = str(fd, "access_until");
  const lifetime = fd.get("paid_in_full") === "on";

  const { error } = await supabase
    .from("enrollments")
    .update({
      plan,
      status: str(fd, "status") === "revoked" ? "revoked" : "active",
      access_until: accessDate ? endOfDayInTz(accessDate) : null,
      installments_paid: Math.max(0, Number(str(fd, "installments_paid") || 0)),
      paid_in_full: lifetime,
      notes: strOrNull(fd, "notes"),
    })
    .eq("id", enrollmentId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/alumnos/${userId}`);
  return { ok: "Inscripción actualizada." };
}

export async function registerPayment(enrollmentId: string, userId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const months = Number(str(fd, "months") || 1);
  if (!Number.isInteger(months) || months < 0 || months > 24) return { error: "Meses no válidos." };
  const { error } = await supabase.rpc("apply_payment", {
    p_enrollment: enrollmentId,
    p_months: months,
    p_amount: str(fd, "amount") ? Number(str(fd, "amount")) : null,
    p_currency: str(fd, "currency") || "MXN",
    p_provider: str(fd, "provider") || "manual",
    p_notes: strOrNull(fd, "notes"),
  });
  if (error) return { error: error.message };
  revalidatePath(`/admin/alumnos/${userId}`);
  return { ok: `Pago registrado: +${months} mes(es) de acceso.` };
}

export async function deleteEnrollment(enrollmentId: string, userId: string) {
  const { supabase } = await assertAdmin();
  // Antes de quitar la inscripción, detener su cobro automático (si tiene) para que no le sigan cobrando.
  const { data: enr } = await supabase.from("enrollments").select("id, subscription_provider, subscription_id").eq("id", enrollmentId).maybeSingle();
  await stopSubscriptions(enr ? [enr] : []);
  await supabase.from("enrollments").delete().eq("id", enrollmentId);
  revalidatePath(`/admin/alumnos/${userId}`);
}

type SubRow = { id: string; subscription_provider: string | null; subscription_id: string | null };

/** Cancela en Stripe / Mercado Pago / PayPal los cobros mensuales de estas inscripciones. Devuelve cuántos fallaron. */
async function stopSubscriptions(rows: SubRow[]) {
  const withSub = rows.filter((r) => r.subscription_provider && r.subscription_id);
  if (!withSub.length) return 0;
  const { cancelSubscription } = await import("@/lib/payments/subscriptions");
  let failed = 0;
  for (const r of withSub) {
    try {
      await cancelSubscription(r.subscription_provider!, r.subscription_id!);
    } catch (e) {
      failed++;
      console.error("stopSubscriptions", r.subscription_provider, r.subscription_id, e instanceof Error ? e.message : e);
    }
  }
  return failed;
}

/**
 * Borra al alumno por completo: su cuenta (ya no puede entrar), inscripciones y publicaciones del chat.
 * Antes detiene sus cobros automáticos. El historial de pagos se conserva (sin la cuenta).
 */
export async function deleteStudent(userId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { profile: me } = await assertAdmin();
  const admin = createAdminClient();
  const { data: student } = await admin.from("profiles").select("id, email, role").eq("id", userId).maybeSingle();
  if (!student) return { error: "No se encontró al alumno." };
  if (student.id === me.id) return { error: "No puedes borrar tu propia cuenta." };
  if (student.role === "admin") return { error: "Es una cuenta de administrador: no se puede borrar desde aquí." };
  if (str(fd, "confirm").toLowerCase() !== String(student.email).toLowerCase()) {
    return { error: "Para confirmar, escribe exactamente el correo del alumno." };
  }
  const { data: enrs } = await admin.from("enrollments").select("id, subscription_provider, subscription_id").eq("user_id", userId);
  const failed = await stopSubscriptions((enrs ?? []) as SubRow[]);
  if (failed) {
    return { error: `No se pudo cancelar ${failed} cobro(s) automático(s) en el medio de pago. Cancélalo(s) ahí primero (o intenta de nuevo) para que no le sigan cobrando.` };
  }
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return { error: `No se pudo borrar la cuenta: ${error.message}` };
  revalidatePath("/admin/alumnos");
  redirect("/admin/alumnos?borrado=1");
}

/**
 * Borra un curso, taller, evento o membresía con todo su contenido, inscripciones, cupones y chat.
 * Antes detiene los cobros automáticos de sus inscritos. El historial de pagos se conserva.
 */
export async function deleteCourse(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  await assertAdmin();
  const admin = createAdminClient();
  const { data: course } = await admin.from("courses").select("id, title").eq("id", courseId).maybeSingle();
  if (!course) return { error: "No se encontró el curso." };
  if (str(fd, "confirm").toUpperCase() !== "BORRAR") return { error: "Para confirmar, escribe BORRAR en la casilla." };
  const { data: enrs } = await admin.from("enrollments").select("id, subscription_provider, subscription_id").eq("course_id", courseId);
  const failed = await stopSubscriptions((enrs ?? []) as SubRow[]);
  if (failed) {
    return { error: `No se pudo cancelar ${failed} cobro(s) automático(s) en el medio de pago. Intenta de nuevo o cancélalos ahí primero.` };
  }
  const { error } = await admin.from("courses").delete().eq("id", courseId);
  if (error) return { error: `No se pudo borrar: ${error.message}` };
  revalidatePath("/admin/cursos");
  revalidatePath("/inscripcion");
  redirect("/admin/cursos?borrado=1");
}

// ======================= CURSOS =======================

function wixPlanIds(fd: FormData) {
  const fromChecks = fd.getAll("wix_plan_ids").map(String);
  const fromText = String(fd.get("wix_plan_ids_text") ?? "").split(/[\s,]+/);
  return [...new Set([...fromChecks, ...fromText].map((x) => x.trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))];
}

/** Hasta 2 imágenes adicionales; las vacías no se guardan. */
function extraImages(fd: FormData) {
  return [0, 1]
    .map((i) => ({ url: safeUrl(str(fd, `extra_image_${i}`)), caption: str(fd, `extra_caption_${i}`).slice(0, 200) || null }))
    .filter((x): x is { url: string; caption: string | null } => !!x.url);
}

const columnMissing = (msg: string) =>
  msg.includes("extra_images")
    ? "Falta correr el SQL 0006 (imágenes adicionales) en Supabase."
    : msg.includes("_mxn")
      ? "Falta correr el SQL 0007 (precio en pesos) en Supabase."
      : msg;

const priceOrNull = (fd: FormData, k: string) => (Number(str(fd, k)) > 0 ? Math.round(Number(str(fd, k)) * 100) / 100 : null);

/** Precio en pesos: solo se guarda si viene en el formulario (y se vacía si la moneda ya es MXN). */
function mxnPrices(fd: FormData) {
  if (!fd.has("price_full_mxn") && !fd.has("price_monthly_mxn")) return {};
  const isMxn = (str(fd, "currency") || "MXN").toUpperCase() === "MXN";
  const row = {
    price_full_mxn: isMxn ? null : priceOrNull(fd, "price_full_mxn"),
    price_monthly_mxn: isMxn ? null : priceOrNull(fd, "price_monthly_mxn"),
  };
  // Sin precios en pesos ni antes ni ahora: no tocar las columnas (así funciona aunque falte el SQL 0007).
  if (row.price_full_mxn === null && row.price_monthly_mxn === null && fd.get("mxn_prev") !== "1") return {};
  return row;
}

function courseFields(fd: FormData) {
  return {
    title: str(fd, "title"),
    modality: (["recorded", "in_person", "membership"].includes(str(fd, "modality")) ? str(fd, "modality") : "live") as Modality,
    includes_clone: fd.get("includes_clone") === "on",
    installments_total: Math.max(1, Number(str(fd, "installments_total") || 1)),
    event_starts_at: localDateTimeInTz(str(fd, "event_starts_at")),
    event_ends_at: localDateTimeInTz(str(fd, "event_ends_at")),
    starts_on: str(fd, "event_starts_at").slice(0, 10) || null,
    ends_on: str(fd, "event_ends_at").slice(0, 10) || null,
    city: strOrNull(fd, "city"),
    capacity: Number(str(fd, "capacity")) > 0 ? Math.floor(Number(str(fd, "capacity"))) : null,
    price_monthly: Number(str(fd, "price_monthly")) > 0 ? Number(str(fd, "price_monthly")) : null,
    price_full: Number(str(fd, "price_full")) > 0 ? Number(str(fd, "price_full")) : null,
    currency: str(fd, "currency") || "MXN",
    ...mxnPrices(fd),
    enrollment_open: fd.get("enrollment_open") === "on",
    renew_url: strOrNull(fd, "renew_url"),
    hotmart_product_id: strOrNull(fd, "hotmart_product_id"),
    wix_plan_ids: wixPlanIds(fd),
    // Portada y reseña: solo se guardan si vienen en el formulario.
    ...(fd.has("short_description") ? { short_description: strOrNull(fd, "short_description") } : {}),
    ...(fd.has("description") ? { description: strOrNull(fd, "description") } : {}),
    ...(fd.has("cover_url") ? { cover_url: strOrNull(fd, "cover_url") } : {}),
    ...(fd.has("extra_image_0") ? { extra_images: extraImages(fd) } : {}),
  };
}

/** Guarda qué cursos incluye una membresía (y vacía la lista si ya no es membresía). */
async function syncMembershipItems(supabase: Awaited<ReturnType<typeof assertAdmin>>["supabase"], courseId: string, fd: FormData, isMembership: boolean) {
  const ids = isMembership ? [...new Set(fd.getAll("membership_items").map(String))].filter((id) => id !== courseId) : [];
  await supabase.from("membership_items").delete().eq("membership_id", courseId);
  if (ids.length) {
    const { error } = await supabase.from("membership_items").insert(ids.map((id) => ({ membership_id: courseId, course_id: id })));
    if (error) return error.message;
  }
  return null;
}

export async function createCourse(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const fields = courseFields(fd);
  if (!fields.title) return { error: "Escribe el nombre del curso." };
  const slug = slugify(str(fd, "slug") || fields.title);
  // Cupón opcional que se crea junto con el curso.
  let coupon = null;
  if (str(fd, "coupon_code")) {
    const { couponFromForm } = await import("@/lib/payments/coupons");
    const parsed = couponFromForm(fd, endOfDayInTz, "coupon_");
    if ("error" in parsed) return { error: `Cupón: ${parsed.error}` };
    coupon = parsed.row;
  }
  const { data, error } = await supabase.from("courses").insert({ ...fields, slug }).select("id").single();
  if (error) return { error: error.code === "23505" ? "Ya existe un curso con esa dirección (slug)." : columnMissing(error.message) };
  await syncMembershipItems(supabase, data.id, fd, fields.modality === "membership");
  if (coupon) {
    const { error: cErr } = await supabase.from("coupons").insert({ course_id: data.id, ...coupon });
    if (cErr) console.error("createCourse cupón", cErr.message);
  }
  // Taller o curso en vivo: crear su reunión de Zoom de una vez (si Zoom está conectado).
  if (fields.modality === "live") {
    const { zoomConfigured } = await import("@/lib/zoom");
    if (zoomConfigured()) {
      const { createCourseZoom } = await import("./cursos/salon-actions");
      const r = await createCourseZoom(data.id);
      if (r?.error) console.error("createCourse zoom", r.error);
    }
  }
  redirect(`/admin/cursos/${data.id}?tab=salon`);
}

export async function updateCourse(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const fields = courseFields(fd);
  if (!fields.title) return { error: "Escribe el nombre del curso." };
  // Si cambió la fecha de inicio, el recordatorio se vuelve a enviar 24 h antes de la nueva fecha.
  const { data: old } = await supabase.from("courses").select("event_starts_at").eq("id", courseId).single();
  const dateChanged = toDateTimeInput(old?.event_starts_at) !== str(fd, "event_starts_at");
  const { error } = await supabase
    .from("courses")
    .update({
      ...fields,
      slug: slugify(str(fd, "slug") || fields.title),
      published: fd.get("published") === "on",
      ...(dateChanged ? { reminder_sent_at: null } : {}),
    })
    .eq("id", courseId);
  if (error) return { error: error.code === "23505" ? "Ya existe un curso con esa dirección (slug)." : columnMissing(error.message) };
  const itemsError = await syncMembershipItems(supabase, courseId, fd, fields.modality === "membership");
  if (itemsError) return { error: `Curso guardado, pero no se pudo guardar lo que incluye: ${itemsError}` };
  revalidatePath(`/admin/cursos/${courseId}`);
  return { ok: "Curso guardado." };
}

/** Lugar e indicaciones del evento presencial (solo los ven quienes pagaron). */
export async function updateVenue(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase.from("course_venue").upsert({
    course_id: courseId,
    venue_name: strOrNull(fd, "venue_name"),
    address: strOrNull(fd, "address"),
    maps_url: strOrNull(fd, "maps_url"),
    instructions: strOrNull(fd, "instructions"),
    updated_at: new Date().toISOString(),
  });
  if (error) return { error: error.message };
  revalidatePath(`/admin/cursos/${courseId}`);
  if (fd.get("notify") === "on") return notifyEnrolled(courseId);
  return { ok: "Datos del lugar guardados." };
}

/** Envía por correo la información del curso/evento a todos los inscritos con acceso vigente. */
export async function notifyEnrolled(courseId: string): Promise<ActionResult> {
  await assertAdmin();
  const { emailConfigured } = await import("@/lib/email/send");
  if (!emailConfigured()) return { error: "Falta configurar el envío de correos (RESEND_API_KEY y EMAIL_FROM en Netlify)." };
  const { sendPurchaseEmail } = await import("@/lib/email/purchase");
  const { data } = await createAdminClient().from("enrollments").select("id, enrollment_active").eq("course_id", courseId);
  const targets = (data ?? []).filter((e) => e.enrollment_active);
  let sent = 0;
  const failed: string[] = [];
  for (const e of targets) {
    try {
      await sendPurchaseEmail(e.id, { update: true });
      sent++;
    } catch (err) {
      console.error("notifyEnrolled", err);
      failed.push(e.id);
    }
  }
  return failed.length ? { error: `Enviados ${sent}; fallaron ${failed.length}. Intenta de nuevo más tarde.` } : { ok: `Información enviada a ${sent} inscrito(s).` };
}

/** Reenvía la confirmación a un alumno (desde su ficha o la lista de asistentes). */
export async function resendConfirmation(enrollmentId: string) {
  await assertAdmin();
  const { sendPurchaseEmail } = await import("@/lib/email/purchase");
  await sendPurchaseEmail(enrollmentId, { update: true }).catch((e) => console.error("resendConfirmation", e));
}

export async function updateLive(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const next = str(fd, "next_session_at");
  const { error } = await supabase.from("course_live").upsert({
    course_id: courseId,
    zoom_url: strOrNull(fd, "zoom_url"),
    zoom_meeting_id: strOrNull(fd, "zoom_meeting_id"),
    zoom_passcode: strOrNull(fd, "zoom_passcode"),
    schedule_text: strOrNull(fd, "schedule_text"),
    next_session_at: next ? localDateTimeInTz(next) : null,
    updated_at: new Date().toISOString(),
  });
  if (error) return { error: error.message };
  revalidatePath(`/admin/cursos/${courseId}`);
  return { ok: "Datos de Zoom guardados." };
}

/** Devuelve el id del módulo solo si pertenece a este curso. */
async function moduleOfCourse(supabase: Awaited<ReturnType<typeof assertAdmin>>["supabase"], courseId: string, moduleId: string) {
  if (!moduleId) return null;
  const { data } = await supabase.from("course_modules").select("id").eq("id", moduleId).eq("course_id", courseId).maybeSingle();
  return data?.id ?? null;
}

export async function addLessons(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const parsed = parseLessonLines(str(fd, "lines"));
  if (parsed.length === 0) return { error: "Pega al menos un enlace de YouTube." };
  const bad = parsed.filter((p) => !p.youtubeId);
  if (bad.length) return { error: `No reconozco el video en: “${bad[0].line}”` };

  const { data: last } = await supabase
    .from("lessons")
    .select("position")
    .eq("course_id", courseId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { count } = await supabase.from("lessons").select("id", { count: "exact", head: true }).eq("course_id", courseId);
  let pos = (last?.position ?? 0) + 1;
  let n = (count ?? 0) + 1;

  const module_id = await moduleOfCourse(supabase, courseId, str(fd, "module_id"));
  const recorded_on = strOrNull(fd, "recorded_on");
  const rows = parsed.map((p) => ({
    course_id: courseId,
    module_id,
    recorded_on,
    title: p.title || `Clase ${n++}`,
    youtube_id: p.youtubeId!,
    position: pos++,
  }));
  const { error } = await supabase.from("lessons").insert(rows);
  if (error) return { error: error.message };
  revalidatePath(`/admin/cursos/${courseId}`);
  return { ok: `${rows.length} clase(s) agregada(s).` };
}

export async function updateLesson(lessonId: string, courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const youtube_id = parseYouTubeId(str(fd, "youtube"));
  if (!youtube_id) return { error: "Enlace de YouTube no válido." };
  const { error } = await supabase
    .from("lessons")
    .update({
      title: str(fd, "title"),
      module_id: await moduleOfCourse(supabase, courseId, str(fd, "module_id")),
      description: strOrNull(fd, "description"),
      recorded_on: strOrNull(fd, "recorded_on"),
      position: Number(str(fd, "position") || 0),
      youtube_id,
      published: fd.get("published") === "on",
    })
    .eq("id", lessonId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/cursos/${courseId}`);
  return { ok: "Clase guardada." };
}

export async function deleteLesson(lessonId: string, courseId: string) {
  const { supabase } = await assertAdmin();
  await supabase.from("lessons").delete().eq("id", lessonId);
  revalidatePath(`/admin/cursos/${courseId}`);
}

// ======================= PAGOS =======================

/** Vuelve a procesar un aviso de Hotmart con error (p. ej. después de vincular el producto al curso). */
export async function reprocessHotmart(eventRowId: string) {
  await assertAdmin();
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { handleHotmart } = await import("@/lib/payments/handlers/hotmart");
  const { finishWebhook } = await import("@/lib/payments/fulfill");
  const admin = createAdminClient();
  const { data: ev } = await admin.from("webhook_events").select("*").eq("id", eventRowId).single();
  if (!ev || ev.provider !== "hotmart") return;
  try {
    await finishWebhook(ev.id, await handleHotmart(ev.payload));
  } catch (e) {
    await finishWebhook(ev.id, "error", String(e instanceof Error ? e.message : e));
  }
  revalidatePath("/admin/pagos");
}

/** Botones de Admin → Pagos: revisar Wix ahora o importar todo el historial de los planes vinculados. */
export async function runWixSync(mode: "quick" | "full") {
  await assertAdmin();
  const { syncWix } = await import("@/lib/wix/sync");
  await syncWix(mode);
  revalidatePath("/admin", "layout");
}

/** Vuelve a procesar un pedido de Wix con error (p. ej. después de vincular el plan o corregir el correo en Wix). */
export async function reprocessWix(eventRowId: string) {
  await assertAdmin();
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { resyncOrder } = await import("@/lib/wix/sync");
  const { data: ev } = await createAdminClient().from("webhook_events").select("event_id, provider").eq("id", eventRowId).single();
  if (ev?.provider === "wix" && ev.event_id.startsWith("order:")) {
    await resyncOrder(ev.event_id.slice(6)).catch(() => undefined); // el error queda registrado en la lista
  }
  revalidatePath("/admin", "layout");
}

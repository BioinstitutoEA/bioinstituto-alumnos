import "server-only";
import { siteUrl } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Course, CourseLive, CourseVenue } from "@/lib/types";
import { esc, layout, sendEmail } from "./send";

/** Folio corto y fácil de dictar para el boleto. */
export function ticketCode(enrollmentId: string) {
  return enrollmentId.replace(/-/g, "").slice(0, 8).toUpperCase();
}

function row(label: string, value: string | null | undefined) {
  return value ? `<tr><td style="padding:4px 12px 4px 0;color:#6b7a7e;vertical-align:top">${esc(label)}</td><td style="padding:4px 0">${value}</td></tr>` : "";
}

function when(c: Pick<Course, "event_starts_at" | "event_ends_at" | "starts_on">) {
  if (c.event_starts_at) {
    return esc(fmtDate(c.event_starts_at, true) + (c.event_ends_at ? ` a ${fmtDate(c.event_ends_at, true)}` : ""));
  }
  return c.starts_on ? esc(fmtDate(c.starts_on)) : null;
}

/** Arma el correo con todo lo que el alumno necesita según el tipo de curso/evento. */
type PurchaseOpts = {
  update?: boolean;
  /** Ya tenía cuenta: avisarle que el curso quedó agregado y que entra con su usuario y contraseña de siempre. */
  existingAccount?: boolean;
};

export async function buildPurchaseEmail(enrollmentId: string, opts: PurchaseOpts = {}) {
  const admin = createAdminClient();
  const { data: e } = await admin
    .from("enrollments")
    .select("id, plan, paid_in_full, profile:profiles(full_name, email), course:courses(*)")
    .eq("id", enrollmentId)
    .single();
  if (!e) throw new Error("Inscripción no encontrada");
  const course = e.course as unknown as Course;
  const profile = e.profile as unknown as { full_name: string; email: string };
  const hello = `<p>Hola ${esc(profile.full_name?.split(" ")[0] || "")},</p>`;
  const url = `${siteUrl()}/cursos/${course.slug}`;
  const btn = (href: string, text: string) =>
    `<p style="margin:20px 0"><a href="${href}" style="background:#1f2d6b;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${esc(text)}</a></p>`;
  const site = siteUrl();
  const account = opts.existingAccount
    ? `<table cellpadding="0" cellspacing="0" style="margin:12px 0 16px;background:#f4f5fa;border-radius:8px;width:100%"><tr><td style="padding:14px 16px;font-size:14px">
<div style="font-weight:bold;margin-bottom:6px">Ya está agregado a tu cuenta del Bioinstituto</div>
<div>Entra en <a href="${site}/login" style="color:#1f2d6b;font-weight:bold">${esc(site.replace(/^https?:\/\//, ""))}</a> con tu usuario y tu contraseña de siempre.</div>
<div style="margin-top:4px"><b>Usuario:</b> ${esc(profile.email)}</div>
<div style="margin-top:6px;font-size:13px;color:#6b7a7e">¿No recuerdas tu contraseña? <a href="${site}/recuperar" style="color:#1f2d6b">Créala de nuevo aquí</a>.</div>
</td></tr></table>`
    : "";
  const firstTime = opts.existingAccount ? "" : "Si es tu primera vez, revisa también el correo con tus datos de acceso.";
  const subjectAdded = (fallback: string) => (opts.update ? fallback : opts.existingAccount ? "Ya está en tu cuenta" : fallback);

  if (course.modality === "in_person") {
    const { data: v } = await admin.from("course_venue").select("*").eq("course_id", course.id).maybeSingle<CourseVenue>();
    const body = `${hello}
<p>${opts.update ? "Te compartimos la información actualizada de" : "¡Tu lugar está confirmado en"} <strong>${esc(course.title)}</strong>.</p>
${account}
<table cellpadding="0" cellspacing="0" style="font-size:14px;margin:12px 0">
${row("Folio", `<strong style="font-size:16px;letter-spacing:1px">${ticketCode(e.id)}</strong>`)}
${row("Cuándo", when(course))}
${row("Lugar", esc(v?.venue_name))}
${row("Dirección", esc(v?.address))}
${row("Mapa", v?.maps_url ? `<a href="${esc(v.maps_url)}">Abrir en el mapa</a>` : null)}
</table>
${v?.instructions ? `<h2 style="font-size:16px;margin:16px 0 6px">Indicaciones</h2><p style="white-space:pre-line">${esc(v.instructions)}</p>` : ""}
<p>Presenta tu folio al llegar. Esta información también está siempre disponible en tu cuenta:</p>
${btn(url, "Ver mi boleto")}`;
    return { to: profile.email, subject: `${opts.update ? "Actualización" : subjectAdded("Confirmación")}: ${course.title}`, html: layout(course.title, body) };
  }

  const clone = course.includes_clone && (await import("@/lib/clone/access").then((m) => m.cloneOpen()));
  if (course.modality === "membership") {
    const body = `${hello}
<p>${opts.update ? "Te compartimos la información de tu membresía" : "¡Bienvenido(a) a tu membresía"} <strong>${esc(course.title)}</strong>.</p>
${account}
${clone ? `<p>Ya puedes consultar sin límite en Pregúntale a Erik (Clon IA de Erik Arias): cuéntale tus síntomas o lo que estás viviendo.</p>${btn(`${siteUrl()}/clon`, "Abrir Pregúntale a Erik")}` : btn(url, "Entrar a la academia")}
<p style="font-size:13px;color:#6b7a7e">${firstTime} Puedes cancelar la renovación cuando quieras desde “Mi cuenta”.</p>`;
    return { to: profile.email, subject: `${opts.update ? "Tu membresía" : subjectAdded("Membresía activada")}: ${course.title}`, html: layout(course.title, body) };
  }

  const { data: live } = await admin.from("course_live").select("schedule_text, next_session_at").eq("course_id", course.id).maybeSingle<Pick<CourseLive, "schedule_text" | "next_session_at">>();
  const body = `${hello}
<p>${opts.update ? "Te compartimos la información actualizada de" : "¡Bienvenido(a) a"} <strong>${esc(course.title)}</strong>.</p>
${account}
<table cellpadding="0" cellspacing="0" style="font-size:14px;margin:12px 0">
${row("Inicio", when(course))}
${row("Horario", esc(live?.schedule_text))}
${row("Próxima sesión", live?.next_session_at ? esc(fmtDate(live.next_session_at, true)) : null)}
</table>
<p>En la academia encuentras ${course.modality === "live" ? "el enlace permanente de Zoom, " : ""}las grabaciones y los materiales.
${firstTime}</p>
${btn(url, "Entrar a la academia")}
${clone ? `<p>Tu inscripción incluye consultas ilimitadas en <a href="${siteUrl()}/clon">Pregúntale a Erik (Clon IA de Erik Arias)</a>.</p>` : ""}`;
  return { to: profile.email, subject: `${opts.update ? "Actualización" : subjectAdded("Inscripción confirmada")}: ${course.title}`, html: layout(course.title, body) };
}

export async function sendPurchaseEmail(enrollmentId: string, opts: PurchaseOpts = {}) {
  const m = await buildPurchaseEmail(enrollmentId, opts);
  return sendEmail(m.to, m.subject, m.html);
}

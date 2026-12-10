import "server-only";
import { siteUrl } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Course, CourseLive, CourseModule, CourseVenue } from "@/lib/types";
import { emailConfigured, esc, layout, sendEmail } from "./send";

export type NoticeKind = "start" | "module" | "zoom";

const btn = (href: string, text: string) =>
  `<p style="margin:20px 0"><a href="${href}" style="background:#1f2d6b;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${esc(text)}</a></p>`;

function zoomBox(url: string | null | undefined, meetingId?: string | null, passcode?: string | null) {
  if (!url) return "";
  return `<table cellpadding="0" cellspacing="0" style="width:100%;background:#eef1fa;border-radius:10px;margin:16px 0"><tr><td style="padding:16px">
<div style="font-weight:bold;margin-bottom:6px">Clase en vivo por Zoom</div>
<div style="margin-bottom:8px"><a href="${esc(url)}" style="color:#1f2d6b;font-weight:bold">Entrar a la reunión</a></div>
${meetingId ? `<div style="font-size:13px;color:#555">ID de reunión: <strong>${esc(meetingId)}</strong></div>` : ""}
${passcode ? `<div style="font-size:13px;color:#555">Código de acceso: <strong>${esc(passcode)}</strong></div>` : ""}
</td></tr></table>`;
}

/**
 * Avisos a todos los inscritos con acceso vigente:
 * - "start": el curso inicia (24 h antes);
 * - "module": inicia un módulo (24 h antes);
 * - "zoom": cambió el enlace de Zoom.
 */
export async function sendCourseNotice(courseId: string, kind: NoticeKind, moduleId?: string) {
  if (!emailConfigured()) return { sent: 0, failed: 0, skipped: "email" as const };
  const admin = createAdminClient();
  const [{ data: course }, { data: live }, { data: mod }, { data: venue }, { data: enr }] = await Promise.all([
    admin.from("courses").select("*").eq("id", courseId).single<Course>(),
    admin.from("course_live").select("*").eq("course_id", courseId).maybeSingle<CourseLive>(),
    moduleId ? admin.from("course_modules").select("*").eq("id", moduleId).maybeSingle<CourseModule>() : Promise.resolve({ data: null }),
    admin.from("course_venue").select("*").eq("course_id", courseId).maybeSingle<CourseVenue>(),
    admin.from("enrollments").select("enrollment_active, profile:profiles(full_name, email)").eq("course_id", courseId),
  ]);
  if (!course) return { sent: 0, failed: 0 };

  const url = `${siteUrl()}/cursos/${course.slug}`;
  const zoomUrl = mod?.zoom_url || live?.zoom_url;
  const zoomCode = mod?.zoom_url ? mod.zoom_passcode : live?.zoom_passcode;
  const zoomId = mod?.zoom_url ? null : live?.zoom_meeting_id;
  const zoom = course.modality === "in_person" ? "" : zoomBox(zoomUrl, zoomId, zoomCode);
  const place =
    course.modality === "in_person" && venue?.address
      ? `<p><strong>${esc(venue.venue_name)}</strong><br>${esc(venue.address)}${venue.maps_url ? `<br><a href="${esc(venue.maps_url)}">Abrir en el mapa</a>` : ""}</p>`
      : "";

  let subject: string;
  let title: string;
  let intro: string;
  if (kind === "module" && mod) {
    subject = `Inicia el módulo “${mod.title}” · ${course.title}`;
    title = `Inicia: ${mod.title}`;
    intro = `<p>El módulo <strong>${esc(mod.title)}</strong> de <strong>${esc(course.title)}</strong> inicia el <strong>${esc(fmtDate(mod.starts_at, true))}</strong>.</p>
<p>Ya puedes ver su bienvenida, materiales y clases en tu salón.</p>`;
  } else if (kind === "zoom") {
    subject = `Nuevo enlace de Zoom · ${course.title}`;
    title = "Cambió el enlace de Zoom";
    intro = `<p>Actualizamos el enlace de la clase en vivo de <strong>${esc(course.title)}</strong>. Usa este a partir de ahora:</p>`;
  } else {
    const when = course.event_starts_at ?? course.starts_on;
    subject = `Tu curso inicia pronto · ${course.title}`;
    title = `¡${course.title} inicia pronto!`;
    intro = `<p>Te recordamos que <strong>${esc(course.title)}</strong> inicia el <strong>${esc(fmtDate(when, true))}</strong>.</p>
${live?.schedule_text ? `<p>Horario: ${esc(live.schedule_text)}</p>` : ""}`;
  }

  const recipients = (enr ?? [])
    .filter((e) => e.enrollment_active)
    .map((e) => e.profile as unknown as { full_name: string; email: string } | null)
    .filter((p): p is { full_name: string; email: string } => !!p?.email);

  let sent = 0;
  let failed = 0;
  for (const p of recipients) {
    const body = `<p>Hola ${esc(p.full_name?.split(" ")[0] || "")},</p>${intro}${zoom}${place}${btn(url, "Entrar a mi salón")}`;
    try {
      await sendEmail(p.email, subject, layout(title, body));
      sent++;
    } catch (e) {
      console.error("sendCourseNotice", p.email, e);
      failed++;
    }
  }
  return { sent, failed };
}

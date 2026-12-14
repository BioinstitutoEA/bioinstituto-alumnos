import "server-only";
import { siteUrl } from "@/lib/auth";
import { money } from "@/lib/format";
import { PROVIDER_LABEL } from "@/lib/payments/config";
import { createAdminClient } from "@/lib/supabase/admin";
import { esc, layout, sendEmail } from "./send";

/**
 * Aviso al administrador cuando alguien se inscribe pagando (no en cada renovación mensual).
 * Destinatarios: ADMIN_NOTIFY_EMAILS (separados por coma) o, si no existe, todos los administradores.
 */
export async function notifyAdminsNewEnrollment(p: {
  enrollmentId: string;
  provider: string;
  kind: "monthly" | "full";
  amount: number | null;
  currency: string;
  checkoutId?: string | null;
  upgrade?: boolean;
}) {
  const admin = createAdminClient();
  const [{ data: e }, { data: checkout }] = await Promise.all([
    admin
      .from("enrollments")
      .select("id, course_id, profile:profiles(full_name, email, phone), course:courses(title, capacity)")
      .eq("id", p.enrollmentId)
      .single(),
    p.checkoutId ? admin.from("checkouts").select("coupon_code, list_amount").eq("id", p.checkoutId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!e) return;
  const profile = e.profile as unknown as { full_name: string | null; email: string; phone: string | null };
  const course = e.course as unknown as { title: string; capacity: number | null };

  const env = (process.env.ADMIN_NOTIFY_EMAILS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  let to = env;
  if (!to.length) {
    const { data: admins } = await admin.from("profiles").select("email").eq("role", "admin");
    to = (admins ?? []).map((a) => a.email as string).filter(Boolean);
  }
  if (!to.length) return;

  const { data: taken } = await admin.rpc("seats_taken", { p_course: e.course_id });
  const seats = course.capacity ? `${taken ?? 0} de ${course.capacity} lugares` : `${taken ?? 0} inscritos con acceso`;
  const cupon = (checkout as { coupon_code: string | null; list_amount: number | null } | null)?.coupon_code;
  const plan = p.provider === "cupon" ? "Cupón 100 % (gratis)" : p.kind === "full" ? "Pago completo" : "Mensualidad (cobro automático)";
  const row = (k: string, v: string) => `<tr><td style="padding:5px 14px 5px 0;color:#6b7a7e;vertical-align:top">${esc(k)}</td><td style="padding:5px 0"><strong>${v}</strong></td></tr>`;
  const phone = profile.phone ? `${esc(profile.phone)} · <a href="https://wa.me/${profile.phone.replace(/\D/g, "")}">WhatsApp</a>` : "—";
  const url = `${siteUrl()}/admin/cursos/${e.course_id}?tab=inscritos`;

  const html = layout(
    p.upgrade ? "Un alumno pagó el curso completo" : "Nueva inscripción",
    `<table cellpadding="0" cellspacing="0" style="font-size:14px">
      ${row("Curso o evento", esc(course.title))}
      ${row("Nombre", esc(profile.full_name || "—"))}
      ${row("Correo", esc(profile.email))}
      ${row("Teléfono", phone)}
      ${row("Forma de pago", esc(plan))}
      ${row("Monto", p.amount != null ? esc(money(p.amount, p.currency)) : "—")}
      ${row("Medio", esc(PROVIDER_LABEL[p.provider] ?? p.provider))}
      ${cupon ? row("Cupón", esc(cupon)) : ""}
      ${row("Llevas", esc(seats))}
    </table>
    <p style="margin:20px 0"><a href="${url}" style="background:#1f2d6b;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Ver inscritos</a></p>`,
  );
  const subject = `${p.upgrade ? "Pago completo" : "Nueva inscripción"}: ${profile.full_name || profile.email} · ${course.title}`;
  for (const addr of to) await sendEmail(addr, subject, html).catch((err) => console.error("notifyAdmins", addr, err));
}

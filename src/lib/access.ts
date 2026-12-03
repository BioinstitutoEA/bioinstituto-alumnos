import type { Course, Enrollment, Plan } from "./types";
import { fmtDate } from "./format";

export const PLAN_LABEL: Record<Plan, string> = {
  monthly: "Mensualidades",
  full: "Pago completo",
  scholarship: "Beca",
  courtesy: "Cortesía",
};

export type Tone = "ok" | "life" | "warn" | "bad" | "muted";

/**
 * Texto y color del estado de acceso. La decisión de acceso real la toma la base de datos
 * (public.enrollment_active); aquí solo se describe.
 */
export function accessInfo(e: Enrollment): { active: boolean; label: string; tone: Tone } {
  const active = e.enrollment_active ?? false;
  if (e.status === "revoked") return { active: false, label: "Acceso retirado", tone: "bad" };
  if (e.paid_in_full) return { active, label: "Acceso de por vida", tone: "life" };
  if (e.plan !== "monthly" && !e.access_until)
    return { active, label: `Acceso permanente (${PLAN_LABEL[e.plan].toLowerCase()})`, tone: "life" };
  if (!e.access_until) return { active: false, label: "Pendiente de pago", tone: "bad" };
  if (!active) return { active, label: `Vencido el ${fmtDate(e.access_until)}`, tone: "bad" };
  const days = (new Date(e.access_until).getTime() - Date.now()) / 86_400_000;
  return { active, label: `Activo hasta ${fmtDate(e.access_until)}`, tone: days <= 5 ? "warn" : "ok" };
}

/** A dónde mandar al alumno para pagar/renovar: el enlace del curso o, si no tiene, la página de planes en Wix. */
export function renewHref(course: Pick<Course, "renew_url">) {
  return course.renew_url || process.env.NEXT_PUBLIC_PAY_URL || null;
}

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

const AUTO_PROVIDERS = ["stripe", "mercadopago", "paypal"];

/**
 * ¿El alumno debe pagar su mensualidad desde la plataforma?
 *  · "overdue": venció y no tiene acceso.
 *  · "soon": vence en 7 días o menos y no tiene cobro automático (puede pagar por adelantado).
 * Las mensualidades que cobra Wix u Hotmart se pagan en esas plataformas (null).
 */
export function renewState(e: Enrollment): "overdue" | "soon" | null {
  if (e.status !== "active" || e.plan !== "monthly" || e.paid_in_full) return null;
  if (e.subscription_provider === "wix" || e.subscription_provider === "hotmart") return null;
  if (!e.enrollment_active) return "overdue";
  const auto = !!e.subscription_id && AUTO_PROVIDERS.includes(e.subscription_provider ?? "");
  if (!auto && e.access_until && new Date(e.access_until).getTime() - Date.now() < 7 * 86_400_000) return "soon";
  return null;
}

export const renewPath = (e: Pick<Enrollment, "id">) => `/renovar/${e.id}`;

/** A dónde mandar al alumno para pagar/renovar: enlace propio del curso, la página de inscripción o el sitio de pagos. */
export function renewHref(course: Pick<Course, "slug" | "renew_url" | "enrollment_open" | "price_monthly" | "price_full">) {
  if (course.renew_url) return course.renew_url;
  if (course.enrollment_open && (course.price_monthly || course.price_full)) return `/inscripcion/${course.slug}`;
  return process.env.NEXT_PUBLIC_PAY_URL || null;
}

export const MODALITY_LABEL = {
  live: "En línea · en vivo",
  recorded: "En línea · grabado",
  in_person: "Presencial",
  membership: "Membresía",
} as const;

import "server-only";
import { siteUrl } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Enrollment } from "@/lib/types";
import { addMonths, subscriptionMarginMs, type AnyProvider } from "./config";
import { cancelSubscription } from "./subscriptions";

/**
 * Busca al alumno por correo; si no existe, crea su cuenta y le envía la invitación.
 * Con passwordIsEmail, la cuenta nueva queda lista con contraseña = su correo (sin invitación).
 */
export async function ensureStudent(emailRaw: string, fullName: string, phone: string | null, opts: { passwordIsEmail?: boolean } = {}) {
  const admin = createAdminClient();
  const email = emailRaw.trim().toLowerCase();
  const { data: existing } = await admin.from("profiles").select("id, full_name, phone").eq("email", email).maybeSingle();
  if (existing) {
    const patch: Record<string, string> = {};
    if (!existing.full_name && fullName) patch.full_name = fullName;
    if (!existing.phone && phone) patch.phone = phone;
    if (Object.keys(patch).length) await admin.from("profiles").update(patch).eq("id", existing.id);
    return { userId: existing.id as string, isNew: false };
  }
  const { data, error } = opts.passwordIsEmail
    ? await admin.auth.admin.createUser({
        email,
        password: email,
        email_confirm: true,
        user_metadata: { full_name: fullName, password_is_email: true },
      })
    : await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName },
        redirectTo: `${siteUrl()}/auth/confirm?next=/nueva-contrasena`,
      });
  if (error || !data.user) throw new Error(`No se pudo crear la cuenta de ${email}: ${error?.message ?? "?"}`);
  await admin.from("profiles").update({ full_name: fullName, phone }).eq("id", data.user.id);
  return { userId: data.user.id, isNew: true };
}

export type FulfillInput = {
  provider: AnyProvider;
  courseId: string;
  email: string;
  fullName?: string | null;
  phone?: string | null;
  kind: "monthly" | "full";
  /** Mensualidades que cubre este pago (por defecto 1 si es mensual). */
  months?: number;
  /** Id único del pago en el procesador (evita aplicarlo dos veces). */
  externalPaymentId: string;
  amount: number | null;
  currency: string;
  /** Fecha del pago (por defecto, ahora). */
  paidAt?: Date | null;
  /** Fin del periodo pagado según el procesador (si lo informa). */
  periodEnd?: Date | null;
  /** Suscripción que cobra la mensualidad (Stripe/MP/PayPal), pedido de Wix o suscriptor de Hotmart. */
  subscriptionId?: string | null;
  checkoutId?: string | null;
  /** Fin del acceso ya calculado (incluye margen). Si se da, reemplaza al cálculo por periodEnd. */
  accessUntil?: Date | null;
  raw?: unknown;
  /** Pago de mensualidad vencida: detener el cobro automático anterior (falló) aunque no haya uno nuevo. */
  replaceSubscription?: boolean;
  /** No enviar correo de confirmación (p. ej. al importar historial). */
  silent?: boolean;
  /** Si la cuenta es nueva: contraseña = su correo y se le envían esos datos (ventas de Hotmart). */
  passwordIsEmail?: boolean;
};

/**
 * Aplica un pago confirmado: cuenta + inscripción + acceso.
 * Es idempotente: si el mismo pago llega dos veces, la segunda no hace nada.
 */
export async function fulfillPayment(original: FulfillInput) {
  const admin = createAdminClient();
  let input = original;
  // Membresía pagada de una sola vez = 12 meses (no de por vida) y sin cobro automático.
  const { data: courseRow } = await admin.from("courses").select("modality").eq("id", input.courseId).maybeSingle();
  const annual = courseRow?.modality === "membership" && input.kind === "full";
  if (annual) input = { ...input, kind: "monthly", months: 12, subscriptionId: null, periodEnd: null, accessUntil: null };

  const { data: dup } = await admin
    .from("payments")
    .select("id, enrollment_id")
    .eq("provider", input.provider)
    .eq("external_id", input.externalPaymentId)
    .maybeSingle();
  if (dup) return { duplicate: true as const, enrollmentId: dup.enrollment_id as string | null };

  const { userId, isNew } = await ensureStudent(input.email, input.fullName ?? "", input.phone ?? null, {
    passwordIsEmail: input.passwordIsEmail,
  });

  const { data: found } = await admin
    .from("enrollments")
    .select("*")
    .eq("user_id", userId)
    .eq("course_id", input.courseId)
    .maybeSingle<Enrollment>();
  let enrollment = found;

  if (!enrollment) {
    const { data, error } = await admin
      .from("enrollments")
      .insert({
        user_id: userId,
        course_id: input.courseId,
        plan: input.kind === "full" ? "full" : "monthly",
        source: input.provider,
        subscription_provider: input.subscriptionId ? input.provider : null,
        subscription_id: input.subscriptionId ?? null,
      })
      .select("*")
      .single<Enrollment>();
    if (error) throw error;
    enrollment = data;
  } else {
    const patch: Partial<Enrollment> = { status: "active" };
    const oldSub = enrollment.subscription_id && enrollment.subscription_provider
      ? { provider: enrollment.subscription_provider, id: enrollment.subscription_id }
      : null;
    const isNewSub = input.kind === "monthly" && input.subscriptionId &&
      (!oldSub || oldSub.id !== input.subscriptionId || oldSub.provider !== input.provider);
    // Se reinscribió con otra suscripción, o pagó el curso completo: detener la anterior para no cobrar doble.
    if (oldSub && (isNewSub || input.kind === "full" || annual || input.replaceSubscription)) {
      await cancelSubscription(oldSub.provider, oldSub.id).catch((e) => console.error("cancelSubscription", e));
      patch.subscription_provider = null;
      patch.subscription_id = null;
    }
    if (isNewSub) {
      patch.subscription_provider = input.provider;
      patch.subscription_id = input.subscriptionId!;
    }
    if (input.kind === "full") patch.plan = "full";
    const { data, error } = await admin.from("enrollments").update(patch).eq("id", enrollment.id).select("*").single<Enrollment>();
    if (error) throw error;
    enrollment = data;
  }

  const paidAt = input.paidAt ?? new Date();
  const periodEnd =
    input.kind !== "monthly" || annual
      ? null // sin fecha del procesador: apply_payment suma los meses desde el fin del acceso actual
      : input.accessUntil ?? new Date((input.periodEnd ?? addMonths(paidAt, 1)).getTime() + subscriptionMarginMs());

  const { data: after, error: payErr } = await admin.rpc("apply_payment", {
    p_enrollment: enrollment.id,
    p_months: input.kind === "monthly" ? Math.max(1, input.months ?? 1) : 0,
    p_amount: input.amount,
    p_currency: input.currency.toUpperCase(),
    p_provider: input.provider,
    p_external_id: input.externalPaymentId,
    p_raw: (input.raw ?? null) as object | null,
    p_period_end: periodEnd?.toISOString() ?? null,
    p_paid_at: paidAt.toISOString(),
  });
  if (payErr) throw payErr;
  const final = after as Enrollment;

  if (input.checkoutId) {
    await admin
      .from("checkouts")
      .update({ status: "paid", user_id: userId, enrollment_id: final.id, completed_at: new Date().toISOString() })
      .eq("id", input.checkoutId);
  }

  // Completó todas las mensualidades → acceso de por vida y se detienen los cobros.
  if (final.paid_in_full && final.subscription_id && final.subscription_provider) {
    await cancelSubscription(final.subscription_provider, final.subscription_id).catch((e) => console.error("cancelSubscription", e));
    await admin.from("enrollments").update({ subscription_provider: null, subscription_id: null }).eq("id", final.id);
  }

  // Confirmación por correo en la compra inicial o al pagar completo (no en cada renovación mensual).
  if (!input.silent && isNew && input.passwordIsEmail) {
    const { sendWelcomeEmailPassword } = await import("@/lib/email/notices");
    await sendWelcomeEmailPassword({ email: input.email.trim().toLowerCase(), fullName: input.fullName ?? "", courseId: input.courseId })
      .catch((e) => console.error("sendWelcomeEmailPassword", e));
  }
  if (!input.silent && (!found || original.kind === "full")) {
    const { sendPurchaseEmail } = await import("@/lib/email/purchase");
    await sendPurchaseEmail(final.id, { existingAccount: !isNew }).catch((e) => console.error("sendPurchaseEmail", e));
    const { notifyAdminsNewEnrollment } = await import("@/lib/email/admin-notice");
    await notifyAdminsNewEnrollment({
      enrollmentId: final.id,
      provider: input.provider,
      kind: original.kind,
      amount: input.amount,
      currency: input.currency,
      checkoutId: input.checkoutId,
      upgrade: !!found,
    }).catch((e) => console.error("notifyAdminsNewEnrollment", e));
  }

  return { duplicate: false as const, enrollmentId: final.id, userId };
}

/** Reembolso o contracargo: marca el pago y retira el acceso (el admin puede restaurarlo). */
export async function revokeForRefund(provider: AnyProvider, externalIds: string[], reason: string) {
  const admin = createAdminClient();
  const ids = externalIds.filter(Boolean);
  if (!ids.length) return false;
  const { data: pays } = await admin
    .from("payments")
    .select("id, enrollment_id")
    .eq("provider", provider)
    .in("external_id", ids);
  if (!pays?.length) return false;
  for (const p of pays) {
    await admin.from("payments").update({ status: "refunded" }).eq("id", p.id);
    if (p.enrollment_id) {
      const { data: e } = await admin.from("enrollments").select("notes").eq("id", p.enrollment_id).single();
      const note = `[${new Date().toISOString().slice(0, 10)}] Acceso retirado automáticamente: ${reason}.`;
      await admin
        .from("enrollments")
        .update({ status: "revoked", notes: [e?.notes, note].filter(Boolean).join(" ") })
        .eq("id", p.enrollment_id);
    }
  }
  return true;
}

// ---------- Bitácora de webhooks ----------

export async function logWebhook(provider: AnyProvider, eventId: string, eventType: string, payload: unknown) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("webhook_events")
    .insert({ provider, event_id: eventId, event_type: eventType, payload })
    .select("id")
    .single();
  if (!error) return { id: data.id as string, skip: false };
  if (error.code !== "23505") throw error;
  // Ya lo recibimos antes: solo se reintenta si falló.
  const { data: prev } = await admin
    .from("webhook_events")
    .select("id, status")
    .eq("provider", provider)
    .eq("event_id", eventId)
    .single();
  return { id: prev!.id as string, skip: prev!.status === "processed" || prev!.status === "ignored" };
}

/** Aviso con firma inválida: queda uno por día en Admin → Pagos → "Avisos con error" para poder corregir la llave. */
export async function logBadSignature(provider: AnyProvider, message: string) {
  await createAdminClient()
    .from("webhook_events")
    .insert({ provider, event_id: `firma-invalida:${new Date().toISOString().slice(0, 10)}`, event_type: "aviso rechazado (firma inválida)", status: "error", error: message })
    .then(() => undefined);
}

export async function finishWebhook(id: string, status: "processed" | "ignored" | "error", error?: string) {
  await createAdminClient().from("webhook_events").update({ status, error: error ?? null }).eq("id", id);
}

export async function getCheckout(id: string | null | undefined) {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await createAdminClient().from("checkouts").select("*").eq("id", id).maybeSingle();
  return data as CheckoutRow | null;
}

export type CheckoutRow = {
  id: string;
  course_id: string;
  kind: "monthly" | "full" | "renewal";
  provider: "stripe" | "mercadopago" | "paypal" | "cupon";
  email: string;
  full_name: string;
  phone: string | null;
  amount: number;
  currency: string;
  status: "pending" | "paid" | "failed" | "cancelled";
  provider_ref: string | null;
  user_id: string | null;
  enrollment_id: string | null;
  created_at: string;
  completed_at: string | null;
  coupon_id: string | null;
  coupon_code: string | null;
  /** Precio sin descuento (si se usó cupón). */
  list_amount: number | null;
  /** Pago de vencido ("renewal"): cuántas mensualidades cubre. */
  months?: number | null;
};

/**
 * Pago de mensualidad(es) vencida(s) o por adelantado ("renewal").
 * El acceso se extiende desde la fecha en que venció (no desde hoy): se respeta el día de pago pactado.
 * Si el pago trae una suscripción nueva (tarjeta), queda como el cobro automático; la anterior se detiene.
 */
export async function fulfillRenewal(
  c: CheckoutRow,
  p: { externalPaymentId: string; amount: number | null; currency: string; paidAt?: Date | null; subscriptionId?: string | null; raw?: unknown },
) {
  const admin = createAdminClient();
  const months = Math.max(1, c.months ?? 1);
  const { data: e } = c.enrollment_id
    ? await admin.from("enrollments").select("access_until").eq("id", c.enrollment_id).maybeSingle<{ access_until: string | null }>()
    : { data: null };
  const base = e?.access_until ? new Date(e.access_until) : new Date();
  return fulfillPayment({
    provider: c.provider as AnyProvider,
    courseId: c.course_id,
    email: c.email,
    fullName: c.full_name,
    phone: c.phone,
    kind: "monthly",
    months,
    externalPaymentId: p.externalPaymentId,
    amount: p.amount,
    currency: p.currency,
    paidAt: p.paidAt ?? null,
    accessUntil: addMonths(base, months),
    subscriptionId: p.subscriptionId ?? null,
    replaceSubscription: true,
    checkoutId: c.id,
    raw: p.raw,
  });
}

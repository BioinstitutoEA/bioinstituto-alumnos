import "server-only";
import { siteUrl } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Enrollment } from "@/lib/types";
import { addMonths, subscriptionMarginMs, type AnyProvider } from "./config";

/** Busca al alumno por correo; si no existe, crea su cuenta y le envía la invitación. */
export async function ensureStudent(emailRaw: string, fullName: string, phone: string | null) {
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
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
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
  /** Pedido de Wix o código de suscriptor de Hotmart (para identificar la mensualidad automática). */
  subscriptionId?: string | null;
  /** Fin del acceso ya calculado (incluye margen). Si se da, reemplaza al cálculo por periodEnd. */
  accessUntil?: Date | null;
  raw?: unknown;
};

/**
 * Aplica un pago confirmado: cuenta + inscripción + acceso.
 * Es idempotente: si el mismo pago llega dos veces, la segunda no hace nada.
 */
export async function fulfillPayment(input: FulfillInput) {
  const admin = createAdminClient();

  const { data: dup } = await admin
    .from("payments")
    .select("id, enrollment_id")
    .eq("provider", input.provider)
    .eq("external_id", input.externalPaymentId)
    .maybeSingle();
  if (dup) return { duplicate: true as const, enrollmentId: dup.enrollment_id as string | null };

  const { userId } = await ensureStudent(input.email, input.fullName ?? "", input.phone ?? null);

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
    if (input.subscriptionId && input.kind === "monthly") {
      patch.subscription_provider = input.provider;
      patch.subscription_id = input.subscriptionId;
    }
    if (input.kind === "full") {
      patch.plan = "full";
      patch.subscription_provider = null;
      patch.subscription_id = null;
    }
    const { data, error } = await admin.from("enrollments").update(patch).eq("id", enrollment.id).select("*").single<Enrollment>();
    if (error) throw error;
    enrollment = data;
  }

  const paidAt = input.paidAt ?? new Date();
  const periodEnd =
    input.kind !== "monthly"
      ? null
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

  // Completó todas las mensualidades → acceso de por vida.
  if (final.paid_in_full && final.subscription_id) {
    await admin.from("enrollments").update({ subscription_provider: null, subscription_id: null }).eq("id", final.id);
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

export async function finishWebhook(id: string, status: "processed" | "ignored" | "error", error?: string) {
  await createAdminClient().from("webhook_events").update({ status, error: error ?? null }).eq("id", id);
}

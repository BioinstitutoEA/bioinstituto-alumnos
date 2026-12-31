import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { addMonths } from "../config";
import { fulfillPayment, revokeForRefund } from "../fulfill";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export type HotmartParsed = {
  event: string;
  productId: string | null;
  email: string | null;
  name: string;
  phone: string | null;
  transaction: string | null;
  amount: number | null;
  currency: string;
  subscriberCode: string | null;
  isSubscription: boolean;
  approvedAt: Date | null;
};

/** Extrae lo que necesitamos del aviso de Hotmart (formato "Postback 2.0"). */
export function parseHotmart(body: Json): HotmartParsed {
  const d = body?.data ?? {};
  const purchase = d.purchase ?? {};
  const subscriberCode = d.subscription?.subscriber?.code ?? null;
  const approved = purchase.approved_date ?? purchase.order_date ?? null;
  return {
    event: String(body?.event ?? ""),
    productId: d.product?.id != null ? String(d.product.id) : null,
    email: d.buyer?.email ? String(d.buyer.email).toLowerCase() : null,
    name: String(d.buyer?.name ?? ""),
    phone: d.buyer?.checkout_phone ? String(d.buyer.checkout_phone) : null,
    transaction: purchase.transaction ? String(purchase.transaction) : null,
    amount: purchase.price?.value != null ? Number(purchase.price.value) : null,
    currency: String(purchase.price?.currency_value ?? "MXN").toUpperCase(),
    subscriberCode: subscriberCode ? String(subscriberCode) : null,
    isSubscription: !!subscriberCode || purchase.recurrence_number != null,
    approvedAt: approved ? new Date(Number(approved)) : null,
  };
}

const APPROVED = ["PURCHASE_APPROVED", "PURCHASE_COMPLETE"];
const REVOKE = ["PURCHASE_REFUNDED", "PURCHASE_CHARGEBACK"];

export async function handleHotmart(body: Json): Promise<"processed" | "ignored"> {
  const h = parseHotmart(body);

  if (REVOKE.includes(h.event)) {
    const ok = await revokeForRefund("hotmart", [h.transaction ?? ""], h.event === "PURCHASE_CHARGEBACK" ? "contracargo en Hotmart" : "reembolso en Hotmart");
    return ok ? "processed" : "ignored";
  }
  if (!APPROVED.includes(h.event)) return "ignored"; // cancelaciones, atrasos, etc.: el acceso vence solo por fecha

  if (!h.productId || !h.email || !h.transaction) throw new Error("Aviso de Hotmart incompleto (producto, correo o transacción).");
  const { data: course } = await createAdminClient()
    .from("courses")
    .select("id")
    .eq("hotmart_product_id", h.productId)
    .maybeSingle();
  if (!course) throw new Error(`El producto de Hotmart ${h.productId} no está vinculado a ningún curso. Escribe ese número en Admin → Cursos → (el curso) → "Ventas fuera de esta plataforma" y reprocesa.`);

  const paidAt = h.approvedAt ?? new Date();
  await fulfillPayment({
    provider: "hotmart",
    courseId: course.id,
    email: h.email,
    fullName: h.name,
    phone: h.phone,
    kind: h.isSubscription ? "monthly" : "full",
    externalPaymentId: h.transaction,
    amount: h.amount,
    currency: h.currency,
    paidAt,
    periodEnd: h.isSubscription ? addMonths(paidAt, 1) : null,
    subscriptionId: h.subscriberCode,
    raw: { event: h.event, product: h.productId, transaction: h.transaction },
    // Cuenta nueva: usuario y contraseña = su correo de Hotmart. Si ya tenía cuenta, solo se le agrega el curso.
    passwordIsEmail: true,
  });
  return "processed";
}

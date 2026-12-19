import { NextResponse, type NextRequest } from "next/server";
import { siteUrl } from "@/lib/auth";
import { fulfillPayment, fulfillRenewal, getCheckout } from "@/lib/payments/fulfill";
import { capturePaypalOrder } from "@/lib/payments/paypal";

/** El alumno regresa de PayPal. En pago único se cobra (captura) aquí mismo. */
export async function GET(req: NextRequest) {
  const checkoutId = req.nextUrl.searchParams.get("c");
  const orderId = req.nextUrl.searchParams.get("token");
  const checkout = await getCheckout(checkoutId);
  const thanks = `${siteUrl()}/inscripcion/gracias?c=${checkoutId ?? ""}`;
  if (!checkout) return NextResponse.redirect(`${siteUrl()}/inscripcion`);

  if (checkout.kind !== "monthly" && orderId && checkout.provider_ref === orderId && checkout.status === "pending") {
    try {
      const order = await capturePaypalOrder(orderId);
      const capture = order.purchase_units?.[0]?.payments?.captures?.[0];
      if (order.status === "COMPLETED" && capture?.status === "COMPLETED" && checkout.kind === "renewal") {
        await fulfillRenewal(checkout, {
          externalPaymentId: capture.id,
          amount: Number(capture.amount.value),
          currency: capture.amount.currency_code,
          raw: { order: orderId, capture: capture.id },
        });
      } else if (order.status === "COMPLETED" && capture?.status === "COMPLETED") {
        await fulfillPayment({
          provider: "paypal",
          courseId: checkout.course_id,
          email: checkout.email,
          fullName: checkout.full_name,
          phone: checkout.phone,
          kind: "full",
          externalPaymentId: capture.id,
          amount: Number(capture.amount.value),
          currency: capture.amount.currency_code,
          checkoutId: checkout.id,
          raw: { order: orderId, capture: capture.id },
        });
      }
    } catch (e) {
      console.error("PayPal capture", e);
    }
  }
  return NextResponse.redirect(thanks);
}

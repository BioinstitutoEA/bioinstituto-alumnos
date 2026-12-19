import "server-only";
import { cancelMpSubscription } from "./mercadopago";
import { cancelPaypalSubscription } from "./paypal";
import { stripe } from "./stripe";

/** Detiene una suscripción en su procesador. Hotmart se controla desde Hotmart (número de cobros del producto). */
export async function cancelSubscription(provider: string, id: string) {
  if (provider === "stripe") {
    const sub = await stripe().subscriptions.retrieve(id);
    if (sub.status !== "canceled" && sub.status !== "incomplete_expired") await stripe().subscriptions.cancel(id);
    // Mensualidades que quedaron pendientes (cobro rechazado): se anulan para que Stripe no las vuelva a intentar.
    const open = await stripe().invoices.list({ subscription: id, status: "open", limit: 12 });
    for (const inv of open.data) if (inv.id) await stripe().invoices.voidInvoice(inv.id).catch((e) => console.error("voidInvoice", inv.id, e));
  } else if (provider === "mercadopago") await cancelMpSubscription(id);
  else if (provider === "paypal") await cancelPaypalSubscription(id);
}

import "server-only";
import { cancelMpSubscription } from "./mercadopago";
import { cancelPaypalSubscription } from "./paypal";
import { stripe } from "./stripe";

/** Detiene una suscripción en su procesador. Hotmart se controla desde Hotmart (número de cobros del producto). */
export async function cancelSubscription(provider: string, id: string) {
  if (provider === "stripe") await stripe().subscriptions.cancel(id);
  else if (provider === "mercadopago") await cancelMpSubscription(id);
  else if (provider === "paypal") await cancelPaypalSubscription(id);
}

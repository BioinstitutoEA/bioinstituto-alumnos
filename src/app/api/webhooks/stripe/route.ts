import { NextResponse } from "next/server";
import { finishWebhook, logWebhook } from "@/lib/payments/fulfill";
import { handleStripeEvent } from "@/lib/payments/handlers/stripe";
import { stripe } from "@/lib/payments/stripe";

export async function POST(req: Request) {
  const body = await req.text();
  let event;
  try {
    event = stripe().webhooks.constructEvent(body, req.headers.get("stripe-signature") ?? "", process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return NextResponse.json({ error: "firma inválida" }, { status: 400 });
  }
  const log = await logWebhook("stripe", event.id, event.type, event);
  if (log.skip) return NextResponse.json({ ok: true, duplicate: true });
  try {
    await finishWebhook(log.id, await handleStripeEvent(event));
    return NextResponse.json({ ok: true });
  } catch (e) {
    await finishWebhook(log.id, "error", String(e instanceof Error ? e.message : e));
    return NextResponse.json({ error: "error al procesar" }, { status: 500 }); // Stripe reintentará
  }
}

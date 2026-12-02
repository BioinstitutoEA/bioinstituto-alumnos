import { NextResponse } from "next/server";
import { finishWebhook, logWebhook } from "@/lib/payments/fulfill";
import { handlePaypalEvent } from "@/lib/payments/handlers/paypal";
import { verifyPaypalWebhook } from "@/lib/payments/paypal";

export async function POST(req: Request) {
  const event = await req.json().catch(() => null);
  if (!event?.id) return NextResponse.json({ error: "aviso inválido" }, { status: 400 });
  if (!(await verifyPaypalWebhook(req.headers, event).catch(() => false))) {
    return NextResponse.json({ error: "firma inválida" }, { status: 401 });
  }
  const log = await logWebhook("paypal", event.id, event.event_type, event);
  if (log.skip) return NextResponse.json({ ok: true, duplicate: true });
  try {
    await finishWebhook(log.id, await handlePaypalEvent(event));
    return NextResponse.json({ ok: true });
  } catch (e) {
    await finishWebhook(log.id, "error", String(e instanceof Error ? e.message : e));
    return NextResponse.json({ error: "error al procesar" }, { status: 500 });
  }
}

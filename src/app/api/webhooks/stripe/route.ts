import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { finishWebhook, logBadSignature, logWebhook } from "@/lib/payments/fulfill";
import { handleStripeEvent } from "@/lib/payments/handlers/stripe";
import { stripe } from "@/lib/payments/stripe";

const BAD_SIGNATURE =
  'Stripe envió un aviso pero la firma no coincide: revisa que STRIPE_WEBHOOK_SECRET en Netlify sea el "Signing secret" (whsec_…) de este mismo destino de eventos, en modo real (no de prueba).';

/**
 * Avisos de Stripe. Acepta los dos formatos que Stripe puede mandar:
 *  · el clásico (el evento completo, "object": "event");
 *  · el "ligero" de los destinos de eventos nuevos ("object": "v2.core.event"): solo trae el tipo y el
 *    id del objeto, así que el objeto (sesión de pago, factura, cargo…) se pide a Stripe con nuestra llave.
 */
export async function POST(req: Request) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature") ?? "";
  const secret = process.env.STRIPE_WEBHOOK_SECRET!;
  let thin = false;
  try {
    thin = (JSON.parse(body) as { object?: string })?.object === "v2.core.event";
  } catch {
    return NextResponse.json({ error: "aviso no válido" }, { status: 400 });
  }

  let event: Stripe.Event;
  if (!thin) {
    try {
      event = stripe().webhooks.constructEvent(body, sig, secret);
    } catch {
      await logBadSignature("stripe", BAD_SIGNATURE);
      return NextResponse.json({ error: "firma inválida" }, { status: 400 });
    }
  } else {
    let note: { id: string; type: string; related_object?: { id: string; type: string } | null };
    try {
      note = stripe().parseEventNotification(body, sig, secret) as unknown as typeof note;
    } catch {
      await logBadSignature("stripe", BAD_SIGNATURE);
      return NextResponse.json({ error: "firma inválida" }, { status: 400 });
    }
    const type = String(note.type ?? "").replace(/^v1\./, "");
    let object: unknown = null;
    try {
      object = await fetchRelated(note.related_object ?? null);
    } catch (e) {
      // Stripe reintentará más tarde.
      console.error("stripe webhook: no se pudo leer el objeto", note.related_object, e);
      return NextResponse.json({ error: "no se pudo leer el objeto en Stripe" }, { status: 500 });
    }
    if (!object) return NextResponse.json({ ok: true, ignored: type });
    event = { id: note.id, type, data: { object } } as unknown as Stripe.Event;
  }

  const log = await logWebhook("stripe", event.id, event.type, thin ? { thin: true, type: event.type, object: (event.data.object as { id?: string }).id } : event);
  if (log.skip) return NextResponse.json({ ok: true, duplicate: true });
  try {
    await finishWebhook(log.id, await handleStripeEvent(event));
    return NextResponse.json({ ok: true });
  } catch (e) {
    await finishWebhook(log.id, "error", String(e instanceof Error ? e.message : e));
    return NextResponse.json({ error: "error al procesar" }, { status: 500 }); // Stripe reintentará
  }
}

/** Trae de Stripe el objeto del aviso ligero (solo los que la plataforma usa). */
async function fetchRelated(rel: { id: string; type: string } | null) {
  if (!rel?.id) return null;
  const s = stripe();
  switch (rel.type) {
    case "checkout.session":
      return s.checkout.sessions.retrieve(rel.id);
    case "invoice":
      return s.invoices.retrieve(rel.id);
    case "charge":
      return s.charges.retrieve(rel.id);
    case "dispute":
      return s.disputes.retrieve(rel.id);
    default:
      return null;
  }
}

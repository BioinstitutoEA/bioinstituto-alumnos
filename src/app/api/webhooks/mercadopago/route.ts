import { NextResponse } from "next/server";
import { finishWebhook, logBadSignature, logWebhook } from "@/lib/payments/fulfill";
import { handleMercadoPago } from "@/lib/payments/handlers/mercadopago";
import { verifyMpSignature } from "@/lib/payments/mercadopago";

export async function POST(req: Request) {
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({}));
  const type: string = body.type ?? body.topic ?? url.searchParams.get("type") ?? url.searchParams.get("topic") ?? "";
  const dataId: string = String(url.searchParams.get("data.id") ?? body.data?.id ?? url.searchParams.get("id") ?? "");
  if (!type || !dataId) return NextResponse.json({ ok: true, ignored: true });
  if (!verifyMpSignature(req.headers, dataId)) {
    await logBadSignature("mercadopago", "Mercado Pago envió un aviso pero la firma no coincide: revisa que MP_WEBHOOK_SECRET en Netlify sea la \"clave secreta\" de Webhooks de tu aplicación en modo productivo (o bórrala).");
    return NextResponse.json({ error: "firma inválida" }, { status: 401 });
  }

  const log = await logWebhook("mercadopago", `${type}:${dataId}:${body.action ?? ""}`, type, body);
  if (log.skip) return NextResponse.json({ ok: true, duplicate: true });
  try {
    await finishWebhook(log.id, await handleMercadoPago(type, dataId));
    return NextResponse.json({ ok: true });
  } catch (e) {
    await finishWebhook(log.id, "error", String(e instanceof Error ? e.message : e));
    return NextResponse.json({ error: "error al procesar" }, { status: 500 });
  }
}

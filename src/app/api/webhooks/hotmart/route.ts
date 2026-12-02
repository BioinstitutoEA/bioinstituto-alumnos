import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { finishWebhook, logWebhook } from "@/lib/payments/fulfill";
import { handleHotmart } from "@/lib/payments/handlers/hotmart";

function validHottok(received: string | null) {
  const expected = process.env.HOTMART_HOTTOK;
  if (!expected || !received || received.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "aviso inválido" }, { status: 400 });
  if (!validHottok(req.headers.get("x-hotmart-hottok") ?? body.hottok ?? null)) {
    return NextResponse.json({ error: "hottok inválido" }, { status: 401 });
  }
  const eventId = String(body.id ?? `${body.event}:${body.data?.purchase?.transaction}`);
  const log = await logWebhook("hotmart", eventId, String(body.event ?? ""), body);
  if (log.skip) return NextResponse.json({ ok: true, duplicate: true });
  try {
    await finishWebhook(log.id, await handleHotmart(body));
  } catch (e) {
    // Se registra el error para verlo en Admin → Pagos (p. ej. producto no vinculado) y reprocesarlo.
    await finishWebhook(log.id, "error", String(e instanceof Error ? e.message : e));
  }
  return NextResponse.json({ ok: true });
}

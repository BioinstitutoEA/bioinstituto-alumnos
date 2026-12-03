import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { syncWix } from "@/lib/wix/sync";

/**
 * Lo llaman:
 *  · Wix Automations ("Enviar solicitud HTTP") cuando alguien compra o renueva un plan → sincroniza al instante.
 *  · La tarea programada de Netlify cada 15 minutos (netlify/functions/sync-wix.mts).
 * Se protege con WIX_SYNC_SECRET, en la URL (?key=...) o como "Authorization: Bearer ...".
 * El contenido del aviso no se usa: la academia siempre consulta los pedidos directamente a Wix.
 */
function authorized(req: Request) {
  const expected = process.env.WIX_SYNC_SECRET;
  if (!expected) return false;
  const url = new URL(req.url);
  const auth = req.headers.get("authorization");
  const received = url.searchParams.get("key") ?? (auth?.startsWith("Bearer ") ? auth.slice(7) : null);
  if (!received || received.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  await req.text().catch(() => ""); // se descarta
  const summary = await syncWix("quick");
  return NextResponse.json({ ok: summary.errors === 0, ...summary });
}

export const GET = POST;
export const dynamic = "force-dynamic";
export const maxDuration = 26;

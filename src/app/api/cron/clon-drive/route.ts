import { NextResponse } from "next/server";
import { syncDrive } from "@/lib/clone/drive-sync";
import { cronAuthorized } from "@/lib/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Cada 15 minutos (función programada de Netlify): trae a la biblioteca del clon lo nuevo de las carpetas de Drive. */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    return NextResponse.json(await syncDrive({ budgetMs: 20_000 }));
  } catch (e) {
    console.error("clon-drive", e);
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

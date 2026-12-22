import { NextResponse } from "next/server";
import { syncDrive } from "@/lib/clone/drive-sync";
import { cronAuthorized } from "@/lib/cron";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vuelta corta manual (la tarea programada ya no la usa: sincroniza por su cuenta). Las páginas en Netlify se cortan a los ~10 s. */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  try {
    return NextResponse.json(await syncDrive({ budgetMs: 8_000 }));
  } catch (e) {
    console.error("clon-drive", e);
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

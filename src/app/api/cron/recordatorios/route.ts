import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cron";
import { sendCourseNotice } from "@/lib/email/notices";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Cada hora (función programada de Netlify): avisa por correo a los inscritos
 * cuando un curso o un módulo inicia en las próximas 24 horas. Cada aviso se manda una sola vez.
 */
export async function POST(req: Request) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const admin = createAdminClient();
  const now = new Date();
  const from = new Date(now.getTime() - 3600_000).toISOString(); // margen por si una ejecución se saltó
  const until = new Date(now.getTime() + 24 * 3600_000).toISOString();
  const report: string[] = [];

  const { data: courses } = await admin
    .from("courses")
    .select("id, title")
    .is("reminder_sent_at", null)
    .eq("published", true)
    .gte("event_starts_at", from)
    .lte("event_starts_at", until);
  for (const c of courses ?? []) {
    // Se marca primero: si algo falla a la mitad, no se repite el correo a quienes ya lo recibieron.
    const { data: claimed } = await admin.from("courses").update({ reminder_sent_at: now.toISOString() }).eq("id", c.id).is("reminder_sent_at", null).select("id");
    if (!claimed?.length) continue;
    const r = await sendCourseNotice(c.id, "start");
    report.push(`curso ${c.title}: ${JSON.stringify(r)}`);
  }

  const { data: mods } = await admin
    .from("course_modules")
    .select("id, title, course_id")
    .is("reminder_sent_at", null)
    .gte("starts_at", from)
    .lte("starts_at", until);
  for (const m of mods ?? []) {
    const { data: claimed } = await admin.from("course_modules").update({ reminder_sent_at: now.toISOString() }).eq("id", m.id).is("reminder_sent_at", null).select("id");
    if (!claimed?.length) continue;
    const r = await sendCourseNotice(m.course_id, "module", m.id);
    report.push(`módulo ${m.title}: ${JSON.stringify(r)}`);
  }

  return NextResponse.json({ ok: true, report });
}

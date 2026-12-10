import { siteUrl } from "@/lib/auth";
import { loadCourse } from "../data";

const TWO_HOURS = 2 * 3600_000;
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** Las líneas de un .ics no deben pasar de 75 bytes (los acentos ocupan 2). */
function fold(line: string) {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** Archivo de calendario (.ics) con las fechas del curso: inicio, próxima sesión e inicio de cada módulo. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { course, live, venue, modules, hasAccess } = await loadCourse(slug);
  if (!hasAccess) return new Response("Sin acceso", { status: 403 });

  const url = `${siteUrl()}/cursos/${course.slug}`;
  const zoom = course.modality === "in_person" ? null : live?.zoom_url;
  const location = course.modality === "in_person" ? [venue?.venue_name, venue?.address].filter(Boolean).join(", ") : zoom ?? "";
  const desc = (extra?: string | null) =>
    [extra, zoom ? `Entrar a la clase: ${zoom}` : null, live?.zoom_passcode ? `Código: ${live.zoom_passcode}` : null, `Tu salón: ${url}`]
      .filter(Boolean)
      .join("\n");

  const events: { uid: string; title: string; start: Date; end: Date; description: string; location: string }[] = [];
  if (course.event_starts_at) {
    const start = new Date(course.event_starts_at);
    const endRaw = course.event_ends_at ? new Date(course.event_ends_at) : null;
    // Si el "fin" es días después (curso largo), el evento del calendario es solo la primera sesión.
    const end = endRaw && endRaw > start && endRaw.getTime() - start.getTime() <= 12 * 3600_000 ? endRaw : new Date(start.getTime() + TWO_HOURS);
    events.push({ uid: `${course.id}-inicio`, title: course.title, start, end, description: desc(live?.schedule_text), location });
  }
  if (live?.next_session_at && live.next_session_at !== course.event_starts_at) {
    const start = new Date(live.next_session_at);
    events.push({ uid: `${course.id}-sesion-${start.getTime()}`, title: `${course.title} · sesión en vivo`, start, end: new Date(start.getTime() + TWO_HOURS), description: desc(live.schedule_text), location });
  }
  for (const m of modules) {
    if (!m.starts_at) continue;
    const start = new Date(m.starts_at);
    const mz = m.zoom_url ?? zoom;
    events.push({
      uid: `${m.id}-modulo`,
      title: `${course.title} · ${m.title}`,
      start,
      end: new Date(start.getTime() + TWO_HOURS),
      description: [mz ? `Entrar a la clase: ${mz}` : null, m.zoom_passcode ? `Código: ${m.zoom_passcode}` : null, `Tu salón: ${url}`].filter(Boolean).join("\n"),
      location: mz ?? location,
    });
  }

  const now = stamp(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bioinstituto Erik Arias//Academia//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${text(course.title)}`,
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:${e.uid}@bioinstitutoerikarias.com`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(e.start)}`,
      `DTEND:${stamp(e.end)}`,
      `SUMMARY:${text(e.title)}`,
      `DESCRIPTION:${text(e.description)}`,
      ...(e.location ? [`LOCATION:${text(e.location)}`] : []),
      `URL:${url}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT30M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${text(e.title)}`,
      "END:VALARM",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ].map(fold);

  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${course.slug}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}

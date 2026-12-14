import "server-only";

/**
 * Zoom (app "Server-to-Server OAuth" de tu cuenta).
 * Variables en Netlify: ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET.
 */
export function zoomConfigured() {
  return Boolean(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET);
}

let cached: { token: string; until: number } | null = null;

async function token() {
  if (cached && cached.until > Date.now()) return cached.token;
  const basic = Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(
    `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(process.env.ZOOM_ACCOUNT_ID ?? "")}`,
    { method: "POST", headers: { Authorization: `Basic ${basic}` }, cache: "no-store" },
  );
  if (!res.ok) throw new Error(`Zoom no aceptó las llaves (${res.status}). Revisa ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID y ZOOM_CLIENT_SECRET.`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, until: Date.now() + (data.expires_in - 120) * 1000 };
  return data.access_token;
}

export type ZoomMeeting = { id: string; join_url: string; password: string | null };

/**
 * Crea una reunión permanente (recurrente "sin hora fija"): el mismo enlace sirve para todas las sesiones
 * del taller o curso. La hora la manda la plataforma (horario, próxima sesión, recordatorios).
 */
export async function createZoomMeeting(topic: string, retried = false): Promise<ZoomMeeting> {
  const res = await fetch("https://api.zoom.us/v2/users/me/meetings", {
    method: "POST",
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: topic.slice(0, 200),
      type: 3,
      timezone: process.env.NEXT_PUBLIC_TIMEZONE || "America/Mexico_City",
      settings: {
        host_video: true,
        participant_video: false,
        join_before_host: false,
        mute_upon_entry: true,
        waiting_room: true,
        approval_type: 2, // sin registro previo
        auto_recording: "none",
      },
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 300);
    const scopeError = (res.status === 400 || res.status === 401) && /scope|access token/i.test(text);
    // La llave guardada pudo pedirse antes de agregar los permisos en Zoom: se pide una nueva y se reintenta una vez.
    if (scopeError && !retried) {
      cached = null;
      return createZoomMeeting(topic, true);
    }
    throw new Error(
      scopeError
        ? "A la app de Zoom le faltan permisos (scopes) para crear reuniones. En marketplace.zoom.us agrega el permiso meeting:write:meeting:admin y vuelve a intentar."
        : `Zoom respondió ${res.status}: ${text}`,
    );
  }
  const m = (await res.json()) as { id: number; join_url: string; password?: string };
  return { id: String(m.id), join_url: m.join_url, password: m.password ?? null };
}

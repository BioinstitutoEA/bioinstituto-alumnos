// Tarea programada de Netlify: cada 15 minutos trae a la biblioteca del clon de Erik
// lo nuevo o modificado de sus carpetas de Google Drive.
// Docs: https://docs.netlify.com/build/functions/scheduled-functions/
import { createHash } from "node:crypto";

export default async function clonDrive() {
  const base = process.env.URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key || !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) return; // Drive todavía no está configurado
  const token = createHash("sha256").update(`${key}:recordatorios`).digest("hex");
  const res = await fetch(`${base}/api/cron/clon-drive`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  console.log("clon-drive", res.status, (await res.text()).slice(0, 1000));
}

export const config = { schedule: "*/15 * * * *" };

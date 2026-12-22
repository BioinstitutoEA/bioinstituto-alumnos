// Tarea programada de Netlify: cada 15 minutos trae a la biblioteca del clon de Erik
// lo nuevo o modificado de sus carpetas de Google Drive.
// Lanza la función de fondo clon-drive-background (hasta 15 min de trabajo). Si no responde,
// hace una vuelta corta como antes.
// Docs: https://docs.netlify.com/build/functions/scheduled-functions/
import { createHash } from "node:crypto";

export default async function clonDrive() {
  const base = process.env.URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key || !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) return; // Drive todavía no está configurado
  const token = createHash("sha256").update(`${key}:recordatorios`).digest("hex");
  const headers = { Authorization: `Bearer ${token}` };
  const bg = await fetch(`${base}/.netlify/functions/clon-drive-background`, {
    method: "POST",
    headers,
  }).catch(() => null);
  if (bg?.status === 202) return console.log("clon-drive: vuelta larga en marcha");
  console.log("clon-drive: la función de fondo respondió", bg?.status, "; vuelta corta");
  const res = await fetch(`${base}/api/cron/clon-drive`, {
    method: "POST",
    headers,
  });
  console.log("clon-drive", res.status, (await res.text()).slice(0, 1000));
}

export const config = { schedule: "*/15 * * * *" };

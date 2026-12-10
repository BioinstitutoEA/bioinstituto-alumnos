// Tarea programada de Netlify: cada hora manda los recordatorios de inicio de cursos y módulos.
// Docs: https://docs.netlify.com/build/functions/scheduled-functions/
import { createHash } from "node:crypto";

export default async function recordatorios() {
  const base = process.env.URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) {
    console.error("recordatorios: falta URL o SUPABASE_SERVICE_ROLE_KEY");
    return;
  }
  const token = createHash("sha256").update(`${key}:recordatorios`).digest("hex");
  const res = await fetch(`${base}/api/cron/recordatorios`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  console.log("recordatorios", res.status, (await res.text()).slice(0, 1000));
}

export const config = { schedule: "@hourly" };

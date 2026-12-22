// Tarea programada de Netlify: UNA VEZ AL DÍA, a las 00:00 del centro de México (06:00 UTC; México ya no
// cambia de horario), trae a la biblioteca del clon de Erik lo nuevo o modificado de sus carpetas de Google Drive.
// Es la hora de menos tráfico: correr cada minuto saturó la base de datos (plan Nano) y nadie podía iniciar sesión.
// Primero lanza la vuelta larga de fondo (clon-drive-background, hasta ~13 min) si el plan de Netlify la permite;
// si no, trabaja aquí mismo ~22 s (las tareas programadas tienen hasta 30 s).
// Para apagarla, en Netlify crea la variable CLON_DRIVE_AUTO = off (y vuelve a publicar).
// "Sincronizar ahora" en Admin → Clon sigue funcionando a mano en cualquier momento.
// Docs: https://docs.netlify.com/build/functions/scheduled-functions/
import { createHash } from "node:crypto";
import { syncDrive } from "../../src/lib/clone/drive-sync";

export default async function clonDrive() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) return; // Drive todavía no está configurado
  if (process.env.CLON_DRIVE_AUTO === "off") return;
  const base = process.env.URL;
  if (base) {
    const token = createHash("sha256").update(`${key}:recordatorios`).digest("hex");
    const bg = await fetch(`${base}/.netlify/functions/clon-drive-background`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(
      (e: Error) => e,
    );
    console.log("clon-drive: función de fondo", bg instanceof Error ? bg.message : bg.status);
    if (!(bg instanceof Error) && bg.status === 202) return; // la vuelta larga hace todo el trabajo
  }
  try {
    const r = await syncDrive({ budgetMs: 22_000 });
    console.log("clon-drive", r.report.slice(0, 800));
  } catch (e) {
    console.error("clon-drive", e);
  }
}

// 06:00 UTC = 00:00 en el centro de México.
export const config = { schedule: "0 6 * * *" };

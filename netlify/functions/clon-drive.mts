// Tarea programada de Netlify: cada minuto trae a la biblioteca del clon de Erik
// lo nuevo o modificado de sus carpetas de Google Drive.
// Trabaja aquí mismo (las tareas programadas tienen hasta 30 s) en lugar de llamar a la página,
// porque las páginas de Netlify se cortan a los ~10 s y a las sesiones hay que quitarles los datos con IA.
// Cada 15 minutos además intenta la vuelta larga de fondo (clon-drive-background), si el plan de Netlify la permite;
// mientras esa corre, el candado hace que estas vueltas cortas se salten.
// Docs: https://docs.netlify.com/build/functions/scheduled-functions/
import { createHash } from "node:crypto";
import { syncDrive } from "../../src/lib/clone/drive-sync";

export default async function clonDrive() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) return; // Drive todavía no está configurado
  // En pausa: correr cada minuto saturó la base de datos (plan Nano) y nadie podía iniciar sesión.
  // Para volver a activarla, en Netlify crea la variable CLON_DRIVE_AUTO = on (y vuelve a publicar).
  // Mientras tanto, "Sincronizar ahora" en Admin → Clon sigue funcionando a mano.
  if (process.env.CLON_DRIVE_AUTO !== "on") return;
  const base = process.env.URL;
  if (base && new Date().getUTCMinutes() % 15 === 0) {
    const token = createHash("sha256").update(`${key}:recordatorios`).digest("hex");
    const bg = await fetch(`${base}/.netlify/functions/clon-drive-background`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(
      (e: Error) => e,
    );
    console.log("clon-drive: función de fondo", bg instanceof Error ? bg.message : bg.status);
    if (!(bg instanceof Error) && bg.status === 202) await new Promise((r) => setTimeout(r, 3_000)); // que tome el candado primero
  }
  try {
    const r = await syncDrive({ budgetMs: 22_000 });
    console.log("clon-drive", r.report.slice(0, 800));
  } catch (e) {
    console.error("clon-drive", e);
  }
}

export const config = { schedule: "* * * * *" };

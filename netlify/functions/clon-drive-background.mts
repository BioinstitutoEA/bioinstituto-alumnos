// Función de fondo de Netlify (el "-background" del nombre le da hasta 15 minutos):
// lee de una vez todo lo nuevo o modificado de las carpetas de Drive de Erik.
// La lanzan la tarea programada clon-drive (cada día a las 00:00, centro de México) y el botón "Sincronizar ahora".
// Docs: https://docs.netlify.com/build/functions/background-functions/
import { createHash, timingSafeEqual } from "node:crypto";
import { syncDrive } from "../../src/lib/clone/drive-sync";

export default async function clonDriveBackground(req: Request) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return;
  const want = Buffer.from(createHash("sha256").update(`${key}:recordatorios`).digest("hex"));
  const got = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  if (got.length !== want.length || !timingSafeEqual(got, want)) {
    console.error("clon-drive-background: no autorizado");
    return;
  }
  try {
    // 13 minutos de trabajo; deja margen antes del límite de 15 y de la siguiente vuelta.
    const r = await syncDrive({ budgetMs: 13 * 60_000 });
    console.log("clon-drive-background", r.report.slice(0, 1500));
  } catch (e) {
    console.error("clon-drive-background", e);
  }
}

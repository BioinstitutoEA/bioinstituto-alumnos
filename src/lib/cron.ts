import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Clave para las tareas programadas, derivada de la llave de servicio de Supabase
 * (así no hace falta otra variable en Netlify). La función programada calcula la misma.
 */
export function cronToken() {
  return createHash("sha256").update(`${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ""}:recordatorios`).digest("hex");
}

export function cronAuthorized(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return false;
  const got = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(cronToken());
  return got.length === want.length && timingSafeEqual(got, want);
}

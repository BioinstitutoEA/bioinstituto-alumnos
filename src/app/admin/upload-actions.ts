"use server";

import { randomUUID } from "node:crypto";
import { assertAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export type UploadTicket = { path: string; token: string; publicUrl: string | null } | { error: string };

const LIMITS = { publico: 10 * 1024 * 1024, materiales: 50 * 1024 * 1024 } as const;

function cleanName(name: string) {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) : "";
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "archivo";
  return ext ? `${base}.${ext}` : base;
}

/**
 * Permiso de un solo uso para que el navegador del admin suba un archivo directo al almacenamiento
 * (sin pasar por el servidor, así no hay límite de tamaño de Netlify).
 */
export async function createUploadUrl(bucket: "publico" | "materiales", fileName: string, size: number, folder?: string): Promise<UploadTicket> {
  await assertAdmin();
  if (bucket !== "publico" && bucket !== "materiales") return { error: "Destino no válido." };
  if (size > LIMITS[bucket])
    return { error: bucket === "publico" ? "La imagen pesa más de 10 MB. Redúcela e intenta de nuevo." : "El archivo pesa más de 50 MB." };
  const dir = (folder ?? "").replace(/[^a-zA-Z0-9-]/g, "") || new Date().toISOString().slice(0, 7);
  const path = `${dir}/${randomUUID().slice(0, 8)}-${cleanName(fileName)}`;
  const storage = createAdminClient().storage.from(bucket);
  const { data, error } = await storage.createSignedUploadUrl(path);
  if (error || !data) {
    console.error("createUploadUrl", error);
    return { error: "No se pudo preparar la subida. ¿Ya corriste el SQL 0003 en Supabase?" };
  }
  return { path: data.path, token: data.token, publicUrl: bucket === "publico" ? storage.getPublicUrl(data.path).data.publicUrl : null };
}

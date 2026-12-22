"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import type { Chunk } from "@/lib/clone/chunk";

type Result = { ok?: boolean; error?: string; id?: string };

/**
 * Biblioteca del clon: el navegador lee el archivo (PDF o texto), lo parte en fichas y las manda
 * por tandas. Así un diccionario de 1,200 páginas no choca con el límite de tamaño de Netlify.
 */

const MAX_BATCH = 400;
const MAX_CHUNK = 4000;

export async function startLibraryDocument(input: { title: string; tier: number; sourceName: string; chars: number }): Promise<Result> {
  const { supabase } = await assertAdmin();
  const title = input.title.trim().slice(0, 200);
  const tier = Math.min(4, Math.max(1, Math.floor(Number(input.tier)) || 2));
  if (!title) return { error: "Falta el título." };
  const { data, error } = await supabase
    .from("clone_documents")
    .insert({
      title,
      content: "",
      mode: "search",
      tier,
      chars: Math.max(0, Math.floor(Number(input.chars)) || 0),
      source_name: input.sourceName.slice(0, 300) || null,
      enabled: false, // se activa al terminar de subir todas las fichas
    })
    .select("id")
    .single<{ id: string }>();
  if (error) return { error: error.message };
  return { id: data.id };
}

export async function addLibraryChunks(documentId: string, startPosition: number, chunks: Chunk[], anonymizeNames: string[] | null = null): Promise<Result> {
  const { supabase } = await assertAdmin();
  if (!Array.isArray(chunks) || chunks.length > MAX_BATCH) return { error: "Tanda inválida." };
  if (anonymizeNames) {
    // Transcripción con consultantes: se quitan sus datos antes de guardar; si falla, no se guarda nada.
    if (chunks.length > 16) return { error: "Tanda inválida." };
    const { anonymizeChunks, anonymizerConfigured } = await import("@/lib/clone/anonymize");
    if (!anonymizerConfigured()) return { error: "Falta la llave de Anthropic para quitar los datos de los consultantes." };
    try {
      chunks = await anonymizeChunks(chunks, anonymizeNames.map(String).slice(0, 50));
    } catch (e) {
      return { error: `No se pudieron quitar los datos personales: ${(e as Error).message}` };
    }
  }
  const rows = chunks
    .map((c, i) => ({
      document_id: documentId,
      position: startPosition + i,
      heading: String(c.heading ?? "").slice(0, 200),
      content: String(c.content ?? "").slice(0, MAX_CHUNK),
    }))
    .filter((r) => r.content.trim());
  if (!rows.length) return { ok: true };
  const { error } = await supabase.from("clone_chunks").insert(rows);
  if (error) return { error: error.message };
  return { ok: true };
}

export async function finishLibraryDocument(documentId: string): Promise<Result> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase
    .from("clone_documents")
    .update({ enabled: true, updated_at: new Date().toISOString() })
    .eq("id", documentId);
  if (error) return { error: error.message };
  revalidatePath("/admin/clon");
  return { ok: true };
}

/** Si la subida falla a la mitad, se borra lo que alcanzó a subir para no dejar un documento incompleto. */
export async function abortLibraryDocument(documentId: string) {
  const { supabase } = await assertAdmin();
  await supabase.from("clone_documents").delete().eq("id", documentId).eq("mode", "search");
  revalidatePath("/admin/clon");
}

export async function setDocumentTier(id: string, fd: FormData) {
  const { supabase } = await assertAdmin();
  const tier = Math.min(4, Math.max(1, Math.floor(Number(fd.get("tier"))) || 2));
  await supabase.from("clone_documents").update({ tier, updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/admin/clon");
  revalidatePath(`/admin/clon/documentos/${id}`);
}

/** Guarda las carpetas de Drive (se aceptan enlaces o ids). */
export async function saveDriveFolders(_: unknown, fd: FormData): Promise<{ ok?: string; error?: string }> {
  const { supabase } = await assertAdmin();
  const { folderIdFrom } = await import("@/lib/clone/drive");
  const folders: Record<string, string> = {};
  for (const tier of ["1", "2", "3", "4"]) {
    const raw = String(fd.get(`folder_${tier}`) ?? "").trim();
    if (!raw) continue;
    const id = folderIdFrom(raw);
    if (!id) return { error: `El enlace de la carpeta del nivel ${tier} no parece de Google Drive.` };
    folders[tier] = id;
  }
  const { error } = await supabase.from("clone_settings").update({ drive_folders: folders, updated_at: new Date().toISOString() }).eq("id", 1);
  if (error) return { error: error.message };
  revalidatePath("/admin/clon");
  return { ok: "Carpetas guardadas. En unos minutos empieza a leerlas (o pulsa “Sincronizar ahora”)." };
}

/**
 * "Sincronizar ahora": intenta lanzar la vuelta larga de fondo. No sincroniza aquí mismo,
 * porque en Netlify esta acción se corta a los ~10 s y la página fallaría.
 * Aunque no se pueda lanzar, la tarea programada sincroniza sola una vez al día (00:00, centro de México).
 */
export async function syncDriveNow(): Promise<{ ok?: string; error?: string }> {
  await assertAdmin();
  const { cronToken } = await import("@/lib/cron");
  let started = false;
  if (process.env.URL) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5_000);
    const bg = await fetch(`${process.env.URL}/.netlify/functions/clon-drive-background`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cronToken()}` },
      signal: ctrl.signal,
    }).catch(() => null);
    clearTimeout(timer);
    started = bg?.status === 202;
  }
  revalidatePath("/admin/clon");
  return {
    ok: started
      ? "Sincronización larga en marcha (hasta 15 minutos). Recarga esta página en unos minutos para ver cómo va."
      : "No se pudo lanzar la sincronización larga ahora. La automática corre sola cada día a las 00:00 (centro de México).",
  };
}

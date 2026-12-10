"use client";

import { createClient } from "@supabase/supabase-js";
import { createUploadUrl } from "@/app/admin/upload-actions";

let client: ReturnType<typeof createClient> | null = null;
function browserClient() {
  if (!client)
    client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  return client;
}

/** Sube un archivo desde el navegador del admin. Devuelve la ruta guardada (y la URL pública si es imagen). */
export async function uploadFile(bucket: "publico" | "materiales", file: File, folder?: string) {
  const ticket = await createUploadUrl(bucket, file.name, file.size, folder);
  if ("error" in ticket) throw new Error(ticket.error);
  const { error } = await browserClient()
    .storage.from(bucket)
    .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error(`No se pudo subir “${file.name}”: ${error.message}`);
  return { path: ticket.path, publicUrl: ticket.publicUrl };
}

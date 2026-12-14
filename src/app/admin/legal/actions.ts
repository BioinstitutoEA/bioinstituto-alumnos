"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { defaultLegalText, INFO_FIELDS, LEGAL_DOCS, type LegalInfo, type LegalSettings } from "@/lib/legal";
import type { ActionResult } from "@/lib/types";

const norm = (s: string) => s.replace(/\r\n?/g, "\n").trim();

export async function saveLegal(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { data: row, error: readErr } = await supabase.from("site_settings").select("legal").eq("id", 1).maybeSingle<{ legal: LegalSettings }>();
  if (readErr) return { error: readErr.message.includes("legal") ? "Falta correr el SQL 0005 en Supabase." : readErr.message };
  const prev = row?.legal ?? {};

  const info = Object.fromEntries(INFO_FIELDS.map((f) => [f.key, String(fd.get(f.key) ?? "").trim().slice(0, 300)])) as LegalInfo;
  const texts: LegalSettings["texts"] = {};
  const updated: LegalSettings["updated"] = { ...(prev.updated ?? {}) };
  const now = new Date().toISOString();
  const infoChanged = JSON.stringify(prev.info ?? {}) !== JSON.stringify(info);

  for (const doc of LEGAL_DOCS) {
    const value = norm(String(fd.get(`text_${doc}`) ?? "")).slice(0, 60_000);
    // Igual al sugerido o vacío → se guarda vacío (así recibe las mejoras futuras del texto sugerido).
    texts[doc] = value === norm(defaultLegalText(doc)) ? "" : value;
    if (infoChanged || (texts[doc] ?? "") !== (prev.texts?.[doc] ?? "") || !updated[doc]) updated[doc] = now;
  }

  const { error } = await supabase.from("site_settings").upsert({ id: 1, legal: { info, texts, updated } });
  if (error) return { error: error.message.includes("legal") ? "Falta correr el SQL 0005 en Supabase." : error.message };
  revalidatePath("/legal/[slug]", "page");
  revalidatePath("/admin/legal");
  return { ok: "Textos legales guardados." };
}

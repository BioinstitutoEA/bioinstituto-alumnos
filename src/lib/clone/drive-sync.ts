import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { anonymizeChunks, anonymizerConfigured } from "./anonymize";
import { chunkText, prepareTranscript, scrubNames } from "./chunk";
import { downloadText, driveConfigured, isReadable, listFolderFiles, type DriveFile } from "./drive";
import { baseName, INTERNAL_NAME } from "./tiers";

/**
 * Sincroniza la biblioteca del clon con las carpetas de Drive de Erik.
 * Corre cada 15 minutos (función programada de Netlify) y con el botón "Sincronizar ahora".
 * Trabaja por tiempo: si un archivo es muy grande, sigue donde se quedó en la siguiente vuelta.
 */

const BATCH = 500;
/** Las fichas que se anonimizan van de 16 en 16, todas a la vez (cada tanda tarda unos segundos con la IA). */
const ANON_BATCH = 16;
/**
 * Versión del lector. Al subirla, todo lo de Drive se vuelve a leer en las siguientes vueltas.
 * 1: las transcripciones con consultantes o alumnos se guardan sin sus datos personales.
 */
const SYNC_VERSION = 1;

type Doc = { id: string; drive_file_id: string; drive_modified_at: string | null; tier: number; title: string; enabled: boolean; sync_pending: boolean; sync_progress: number; sync_version: number };

export async function syncDrive({ budgetMs = 20_000 } = {}) {
  const started = Date.now();
  const timeLeft = () => budgetMs - (Date.now() - started);
  const admin = createAdminClient();
  const report: string[] = [];

  const { data: settings } = await admin.from("clone_settings").select("drive_folders").eq("id", 1).single<{ drive_folders: Record<string, string> }>();
  const folders = Object.entries(settings?.drive_folders ?? {})
    .map(([tier, id]) => ({ tier: Number(tier), id }))
    .filter((f) => f.id && f.tier >= 1 && f.tier <= 4)
    .sort((a, b) => a.tier - b.tier);
  if (!driveConfigured() || !folders.length) return { ok: false, report: "Drive no está configurado." };

  // 1. Qué hay en Drive (si un archivo está en dos carpetas, gana el nivel más alto).
  const wanted = new Map<string, { file: DriveFile; tier: number }>();
  let listedAll = true;
  for (const folder of folders) {
    try {
      for (const file of await listFolderFiles(folder.id)) {
        if (!isReadable(file)) continue;
        if (INTERNAL_NAME.test(file.name)) continue;
        if (!wanted.has(file.id)) wanted.set(file.id, { file, tier: folder.tier });
      }
    } catch (e) {
      listedAll = false;
      report.push(`✗ Carpeta del nivel ${folder.tier}: ${(e as Error).message}`);
    }
  }

  // 2. Qué hay ya en la biblioteca.
  const { data: rows } = await admin
    .from("clone_documents")
    .select("id, drive_file_id, drive_modified_at, tier, title, enabled, sync_pending, sync_progress, sync_version")
    .not("drive_file_id", "is", null);
  const docs = (rows ?? []) as Doc[];
  const current = new Map(docs.filter((d) => !d.sync_pending).map((d) => [d.drive_file_id, d]));
  const pending = new Map(docs.filter((d) => d.sync_pending).map((d) => [d.drive_file_id, d]));

  // 3. Lo que ya no está en Drive sale de la biblioteca (solo si se pudieron leer todas las carpetas).
  if (listedAll) {
    const gone = docs.filter((d) => !wanted.has(d.drive_file_id));
    if (gone.length) {
      await admin.from("clone_documents").delete().in("id", gone.map((d) => d.id));
      report.push(`− ${gone.length} archivo(s) quitados de la biblioteca porque ya no están en Drive`);
    }
  }

  // 4. Cambios de carpeta (nivel) sin cambio de contenido.
  for (const [fileId, { tier }] of wanted) {
    const d = current.get(fileId);
    if (d && d.tier !== tier) await admin.from("clone_documents").update({ tier }).eq("id", d.id);
  }

  // 5. Archivos nuevos o modificados: primero los que ya iban a la mitad, luego los más chicos.
  const todo = [...wanted.values()]
    .filter(({ file }) => {
      const d = current.get(file.id);
      return (
        !d ||
        !d.drive_modified_at ||
        new Date(d.drive_modified_at).getTime() !== new Date(file.modifiedTime).getTime() ||
        (d.sync_version ?? 0) < SYNC_VERSION
      );
    })
    .sort((a, b) => Number(pending.has(b.file.id)) - Number(pending.has(a.file.id)) || Number(a.file.size ?? 0) - Number(b.file.size ?? 0));

  let imported = 0;
  let left = todo.length;
  for (const { file, tier } of todo) {
    if (timeLeft() < 6_000) break;
    try {
      const done = await importFile(file, tier, current.get(file.id), pending.get(file.id), timeLeft);
      if (done) {
        imported++;
        left--;
        report.push(`✓ ${baseName(file.name)}`);
      } else {
        report.push(`… ${baseName(file.name)}: se sigue leyendo en la próxima vuelta`);
        break;
      }
    } catch (e) {
      left--;
      report.push(`✗ ${file.name}: ${(e as Error).message}`);
    }
  }

  const summary = [
    `${wanted.size} archivo(s) en tus carpetas de Drive`,
    imported ? `${imported} actualizado(s) ahora` : "",
    left > 0 ? `${left} pendiente(s) para la próxima vuelta` : "todo al día",
  ]
    .filter(Boolean)
    .join(" · ");
  const full = [summary, ...report.slice(0, 30)].join("\n");
  await admin.from("clone_settings").update({ drive_synced_at: new Date().toISOString(), drive_report: full }).eq("id", 1);
  return { ok: true, report: full };
}

/**
 * Lee un archivo y lo guarda como documento "pendiente"; cuando terminan todas sus fichas, reemplaza al anterior.
 * Devuelve false si se acabó el tiempo (se sigue en la próxima vuelta).
 */
async function importFile(file: DriveFile, tier: number, old: Doc | undefined, resume: Doc | undefined, timeLeft: () => number) {
  const admin = createAdminClient();
  const raw = await downloadText(file);
  const isPdf = file.mimeType === "application/pdf" || /\.pdf$/i.test(file.name);
  // Transcripciones con consultantes o alumnos: se quitan sus nombres y datos antes de guardar.
  const prep = isPdf ? { text: raw, needsAnonymization: false, names: [] as string[] } : prepareTranscript(raw);
  if (prep.needsAnonymization && !anonymizerConfigured()) throw new Error("falta ANTHROPIC_API_KEY para quitar los datos de los consultantes");
  const title = scrubNames(baseName(file.name), prep.names);
  const text = prep.text;
  const chunks = chunkText(text, title);
  const batch = prep.needsAnonymization ? ANON_BATCH : BATCH;
  if (!chunks.length) throw new Error("no tiene texto que se pueda leer (¿PDF escaneado?)");

  // Si el archivo cambió mientras iba a la mitad, se empieza de nuevo.
  let doc = resume;
  if (
    doc &&
    ((doc.drive_modified_at && new Date(doc.drive_modified_at).getTime() !== new Date(file.modifiedTime).getTime()) || (doc.sync_version ?? 0) < SYNC_VERSION)
  ) {
    await admin.from("clone_documents").delete().eq("id", doc.id);
    doc = undefined;
  }
  if (!doc) {
    const { data, error } = await admin
      .from("clone_documents")
      .insert({
        title,
        content: "",
        mode: "search",
        tier,
        chars: text.length,
        source_name: prep.needsAnonymization ? title : file.name,
        drive_file_id: file.id,
        drive_modified_at: file.modifiedTime,
        enabled: old?.enabled ?? true,
        sync_pending: true,
        sync_progress: 0,
        sync_version: SYNC_VERSION,
      })
      .select("id, drive_file_id, drive_modified_at, tier, title, enabled, sync_pending, sync_progress, sync_version")
      .single<Doc>();
    if (error) throw new Error(error.message);
    doc = data;
  }

  for (let i = doc.sync_progress; i < chunks.length; i += batch) {
    if (timeLeft() < (prep.needsAnonymization ? 12_000 : 3_000)) return false;
    let part = chunks.slice(i, i + batch);
    if (prep.needsAnonymization) part = await anonymizeChunks(part, prep.names);
    const rows = part.map((c, j) => ({ document_id: doc.id, position: i + j, heading: c.heading.slice(0, 200), content: c.content.slice(0, 4000) }));
    // Por si una vuelta anterior se cortó después de guardar parte de esta tanda.
    await admin.from("clone_chunks").delete().eq("document_id", doc.id).gte("position", i);
    const { error } = await admin.from("clone_chunks").insert(rows);
    if (error) throw new Error(error.message);
    await admin.from("clone_documents").update({ sync_progress: i + rows.length }).eq("id", doc.id);
  }

  // Listo: se quita la versión anterior y se activa la nueva.
  if (old) await admin.from("clone_documents").delete().eq("id", old.id);
  const { error } = await admin.from("clone_documents").update({ sync_pending: false, tier, updated_at: new Date().toISOString() }).eq("id", doc.id);
  if (error) throw new Error(error.message);
  return true;
}

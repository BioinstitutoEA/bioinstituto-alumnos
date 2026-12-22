// Sin "server-only" ni alias "@/": lo usa también la función de fondo de Netlify (netlify/functions/clon-drive-background.mts).
import { createClient } from "@supabase/supabase-js";
import { anonymizeChunks, anonymizerConfigured } from "./anonymize";
import { chunkText, prepareTranscript, scrubNames } from "./chunk";
import { downloadText, driveConfigured, isReadable, listFolderFiles, type DriveFile } from "./drive";
import { baseName, INTERNAL_NAME } from "./tiers";

/**
 * Sincroniza la biblioteca del clon con las carpetas de Drive de Erik.
 * Corre una vez al día (00:00 centro de México) en la tarea programada de Netlify: en la función de fondo si el plan lo permite (hasta ~13 min), o ~22 s ahí mismo.
 * Trabaja por tiempo: si un archivo es muy grande, sigue donde se quedó en la siguiente vuelta.
 */

const BATCH = 500;
/** Las fichas que se anonimizan van de 8 en 8, todas a la vez (cada tanda tarda unos segundos con la IA). */
const ANON_BATCH = 8;
/**
 * Versión del lector. Al subirla, todo lo de Drive se vuelve a leer en las siguientes vueltas.
 * 1: las transcripciones con consultantes o alumnos se guardan sin sus datos personales.
 */
const SYNC_VERSION = 1;
/** Un archivo que falló hace menos de esto se deja al final de la fila, para que no detenga a los demás. */
const RETRY_AFTER_MS = 3 * 60 * 60_000;

type Doc = {
  id: string;
  drive_file_id: string;
  drive_modified_at: string | null;
  tier: number;
  title: string;
  enabled: boolean;
  sync_pending: boolean;
  sync_progress: number;
  sync_version: number;
  created_at?: string;
  updated_at?: string;
};
const DOC_FIELDS = "id, drive_file_id, drive_modified_at, tier, title, enabled, sync_pending, sync_progress, sync_version, created_at, updated_at";

function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
type Admin = ReturnType<typeof createAdminClient>;

/** Un documento a medias cuyo último intento falló (al fallar se mueve su updated_at). */
function failedRecently(d: Doc | undefined) {
  if (!d?.created_at || !d.updated_at) return false;
  const updated = new Date(d.updated_at).getTime();
  return updated - new Date(d.created_at).getTime() > 5_000 && Date.now() - updated < RETRY_AFTER_MS;
}

/**
 * Evita que dos vueltas trabajen a la vez (la automática y "Sincronizar ahora").
 * Si la columna drive_lock_until todavía no existe (falta la migración 0015), sigue sin candado.
 */
async function takeLock(admin: Admin, ms: number) {
  const until = new Date(Date.now() + ms).toISOString();
  // Dos pasos atómicos (sin "or", que PostgREST no acepta bien en un update): candado libre, o vencido.
  let res = await admin.from("clone_settings").update({ drive_lock_until: until }).eq("id", 1).is("drive_lock_until", null).select("id");
  if (!res.error && !res.data?.length) {
    res = await admin.from("clone_settings").update({ drive_lock_until: until }).eq("id", 1).lt("drive_lock_until", new Date().toISOString()).select("id");
  }
  if (res.error) return { ok: true, release: async () => {} };
  return {
    ok: Boolean(res.data?.length),
    release: async () => {
      await admin.from("clone_settings").update({ drive_lock_until: null }).eq("id", 1);
    },
  };
}

export async function syncDrive({ budgetMs = 20_000 } = {}) {
  const admin = createAdminClient();
  // Si una vuelta se corta a la fuerza, el candado vence solo a los pocos segundos.
  const lock = await takeLock(admin, budgetMs + 15_000);
  if (!lock.ok) return { ok: true, report: "Ya hay una sincronización en marcha; en unos minutos se ve el resultado.", left: -1, imported: 0 };
  try {
    return await runSync(admin, budgetMs);
  } finally {
    await lock.release();
  }
}

async function runSync(admin: Admin, budgetMs: number) {
  const started = Date.now();
  const timeLeft = () => budgetMs - (Date.now() - started);
  const report: string[] = [];

  const { data: settings } = await admin.from("clone_settings").select("drive_folders").eq("id", 1).single<{ drive_folders: Record<string, string> }>();
  const folders = Object.entries(settings?.drive_folders ?? {})
    .map(([tier, id]) => ({ tier: Number(tier), id }))
    .filter((f) => f.id && f.tier >= 1 && f.tier <= 4)
    .sort((a, b) => a.tier - b.tier);
  if (!driveConfigured() || !folders.length) return { ok: false, report: "Drive no está configurado.", left: 0, imported: 0 };

  // 1. Qué hay en Drive (si un archivo está en dos carpetas, gana el nivel más alto).
  const wanted = new Map<string, { file: DriveFile; tier: number }>();
  let listedAll = true;
  const listed = await Promise.all(folders.map((folder) => listFolderFiles(folder.id).then((files) => ({ folder, files }), (e: Error) => ({ folder, error: e }))));
  for (const r of listed) {
    if ("error" in r) {
      listedAll = false;
      report.push(`✗ Carpeta del nivel ${r.folder.tier}: ${r.error.message}`);
      continue;
    }
    for (const file of r.files) {
      if (!isReadable(file)) continue;
      if (INTERNAL_NAME.test(file.name)) continue;
      if (!wanted.has(file.id)) wanted.set(file.id, { file, tier: r.folder.tier });
    }
  }

  // 2. Qué hay ya en la biblioteca.
  const { data: rows } = await admin.from("clone_documents").select(DOC_FIELDS).not("drive_file_id", "is", null);
  let docs = (rows ?? []) as Doc[];
  const current = new Map(docs.filter((d) => !d.sync_pending).map((d) => [d.drive_file_id, d]));
  // Si quedaron dos lecturas a medias del mismo archivo, se queda la más avanzada.
  const pending = new Map<string, Doc>();
  const extra: string[] = [];
  for (const d of docs.filter((d) => d.sync_pending)) {
    const other = pending.get(d.drive_file_id);
    if (!other) pending.set(d.drive_file_id, d);
    else if (d.sync_progress > other.sync_progress) {
      extra.push(other.id);
      pending.set(d.drive_file_id, d);
    } else extra.push(d.id);
  }
  if (extra.length) {
    await admin.from("clone_documents").delete().in("id", extra);
    docs = docs.filter((d) => !extra.includes(d.id));
  }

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

  // 5. Archivos nuevos o modificados: primero los que ya iban a la mitad, luego los más chicos,
  //    y al final los que fallaron hace poco (así un archivo con problemas no detiene a los demás).
  const rank = (id: string) => (failedRecently(pending.get(id)) ? 2 : pending.has(id) ? 0 : 1);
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
    .sort((a, b) => rank(a.file.id) - rank(b.file.id) || Number(a.file.size ?? 0) - Number(b.file.size ?? 0));

  let imported = 0;
  let failed = 0;
  let left = todo.length;
  const summary = () =>
    [
      `${wanted.size} archivo(s) en tus carpetas de Drive`,
      imported ? `${imported} actualizado(s) ahora` : "",
      failed ? `${failed} con error (se reintentan en 3 horas)` : "",
      left > 0 ? `${left} pendiente(s) para la próxima vuelta` : "todo al día",
    ]
      .filter(Boolean)
      .join(" · ");
  // Primero los errores, para que se vean.
  const details = () => [...report.filter((l) => l.startsWith("✗")), ...report.filter((l) => !l.startsWith("✗")).reverse()].slice(0, 40);
  const save = (text: string) => admin.from("clone_settings").update({ drive_synced_at: new Date().toISOString(), drive_report: text }).eq("id", 1);

  let lastSave = Date.now();
  for (const { file, tier } of todo) {
    if (timeLeft() < 6_000) break;
    // En las vueltas largas, el panel muestra cada minuto cómo va.
    if (Date.now() - lastSave > 60_000) {
      lastSave = Date.now();
      await save([`Sincronizando… ${summary()}`, ...details()].join("\n"));
    }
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
      failed++;
      report.push(`✗ ${baseName(file.name)}: ${(e as Error).message}`);
      // Se marca el intento fallido para que el archivo pase al final de la fila en las próximas vueltas.
      await admin.from("clone_documents").update({ updated_at: new Date().toISOString() }).eq("drive_file_id", file.id).eq("sync_pending", true);
    }
  }

  const full = [summary(), ...details()].join("\n");
  await save(full);
  return { ok: true, report: full, left, imported };
}

/**
 * Lee un archivo y lo guarda como documento "pendiente"; cuando terminan todas sus fichas, reemplaza al anterior.
 * Devuelve false si se acabó el tiempo (se sigue en la próxima vuelta).
 */
async function importFile(file: DriveFile, tier: number, old: Doc | undefined, resume: Doc | undefined, timeLeft: () => number) {
  const admin = createAdminClient();
  // Se marca el intento antes de lo pesado: si Netlify corta la vuelta a la fuerza (archivo enorme),
  // el archivo cuenta como fallido y pasa al final de la fila en vez de tapar a los demás.
  if (resume) await admin.from("clone_documents").update({ updated_at: new Date().toISOString() }).eq("id", resume.id);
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
      .select(DOC_FIELDS)
      .single<Doc>();
    if (error) throw new Error(error.message);
    doc = data;
  }

  for (let i = doc.sync_progress; i < chunks.length; i += batch) {
    if (timeLeft() < (prep.needsAnonymization ? 16_000 : 3_000)) {
      // Se acabó el tiempo sin error: no cuenta como fallo.
      if (doc.created_at) await admin.from("clone_documents").update({ updated_at: doc.created_at }).eq("id", doc.id);
      return false;
    }
    let part = chunks.slice(i, i + batch);
    if (prep.needsAnonymization) part = await anonymizeChunks(part, prep.names);
    const rows = part.map((c, j) => ({ document_id: doc.id, position: i + j, heading: c.heading.slice(0, 200), content: c.content.slice(0, 4000) }));
    // Por si una vuelta anterior se cortó después de guardar parte de esta tanda.
    await admin.from("clone_chunks").delete().eq("document_id", doc.id).gte("position", i);
    const { error } = await admin.from("clone_chunks").insert(rows);
    if (error) throw new Error(error.message);
    // updated_at vuelve a created_at: el intento salió bien (ver failedRecently).
    await admin
      .from("clone_documents")
      .update({ sync_progress: i + rows.length, ...(doc.created_at ? { updated_at: doc.created_at } : {}) })
      .eq("id", doc.id);
  }

  // Listo: se quita la versión anterior y se activa la nueva.
  if (old) await admin.from("clone_documents").delete().eq("id", old.id);
  const { error } = await admin.from("clone_documents").update({ sync_pending: false, tier, updated_at: new Date().toISOString() }).eq("id", doc.id);
  if (error) throw new Error(error.message);
  return true;
}

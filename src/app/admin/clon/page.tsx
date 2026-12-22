import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { requireAdmin } from "@/lib/auth";
import { claudeConfigured, CLONE_EFFORT, CLONE_MODEL, estimateCostUsd } from "@/lib/clone/claude";
import { fmtDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CloneConversation, CloneDocument, CloneSettings, Course } from "@/lib/types";
import { tierLabel } from "@/lib/clone/tiers";
import { addCloneDocument, saveCloneSettings, toggleCloneDocument } from "./actions";
import { LibraryImporter } from "./LibraryImporter";
import { saveDriveFolders, syncDriveNow } from "./library-actions";
import { driveConfigured, driveServiceEmail } from "@/lib/clone/drive";
import { TIERS } from "@/lib/clone/tiers";

export const metadata = { title: "Clon de Erik" };
export const dynamic = "force-dynamic";
export const maxDuration = 60; // "Sincronizar ahora" con Drive

type Usage = {
  conversations: number;
  people: number;
  user_messages: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
};

const tokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} M` : n >= 1000 ? `${Math.round(n / 1000)} mil` : String(n));

export default async function AdminClonePage() {
  await requireAdmin();
  const admin = createAdminClient();
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const [{ data: s }, { data: docs }, { data: courses }, { data: convs }, { data: usageRows }, { data: memberRows }] = await Promise.all([
    admin.from("clone_settings").select("*").eq("id", 1).single<CloneSettings>(),
    admin
      .from("clone_documents")
      .select("id, title, enabled, position, mode, tier, chars, source_name, drive_file_id, drive_modified_at, sync_pending, sync_progress, created_at, updated_at, clone_chunks(count)")
      .order("mode")
      .order("tier")
      .order("position")
      .order("created_at"),
    admin.from("courses").select("id, title, modality, includes_clone").order("title"),
    admin
      .from("clone_conversations")
      .select("*, profile:profiles(full_name, email), clone_messages(count)")
      .order("updated_at", { ascending: false })
      .limit(40),
    admin.rpc("clone_usage", { p_since: monthStart.toISOString() }),
    admin.from("enrollments").select("user_id, enrollment_active, course:courses!inner(includes_clone)").eq("course.includes_clone", true),
  ]);
  const settings = s!;
  const documents = (docs ?? []) as (Omit<CloneDocument, "content"> & { clone_chunks: { count: number }[] })[];
  const promptDocs = documents.filter((d) => d.mode === "prompt");
  const libraryDocs = documents.filter((d) => d.mode === "search");
  const libraryChunks = libraryDocs.filter((d) => d.enabled).reduce((n, d) => n + (d.clone_chunks?.[0]?.count ?? 0), 0);
  const libraryTokens = Math.round(libraryDocs.filter((d) => d.enabled).reduce((n, d) => n + d.chars, 0) / 3.5);
  const allCourses = (courses ?? []) as Pick<Course, "id" | "title" | "modality" | "includes_clone">[];
  const conversations = (convs ?? []) as (CloneConversation & {
    profile: { full_name: string; email: string } | null;
    clone_messages: { count: number }[];
  })[];
  const usage = ((usageRows as Usage[] | null) ?? [])[0];
  const members = new Set((memberRows ?? []).filter((r) => (r as { enrollment_active: boolean }).enrollment_active).map((r) => r.user_id)).size;
  const knowledgeChars = promptDocs.filter((d) => d.enabled).reduce((n, d) => n + d.chars, 0) + settings.persona.length;
  const knowledgeTokens = Math.round(knowledgeChars / 3.5);
  const cloneCourses = allCourses.filter((c) => c.includes_clone);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1">Clon de Erik</h1>
          <p className="text-sm text-black/60">
            Chat con IA que responde como Erik. 1 consulta gratis por persona; consultas ilimitadas con la membresía.
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/consulta" target="_blank" className="btn-secondary">Página pública ↗</a>
          <Link href="/clon" className="btn-primary">Probar el clon</Link>
        </div>
      </div>

      {!claudeConfigured() && (
        <div className="card border-amber-200 bg-amber-50 text-sm text-amber-900">
          Falta la llave de Anthropic: agrega la variable <code>ANTHROPIC_API_KEY</code> en Netlify (Site configuration → Environment variables) y
          vuelve a publicar el sitio. Sin ella el clon no puede responder.
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Estado" value={settings.enabled ? "Abierto al público" : "Cerrado (solo tú)"} tone={settings.enabled ? "ok" : "warn"} />
        <Stat label="Miembros vigentes" value={String(members)} />
        <Stat label="Consultas este mes" value={String(usage?.conversations ?? 0)} hint={`${usage?.people ?? 0} personas`} />
        <Stat label="Mensajes este mes" value={String(usage?.user_messages ?? 0)} />
        <Stat
          label="Costo IA este mes (aprox.)"
          value={`US$ ${usage ? estimateCostUsd(usage).toFixed(2) : "0.00"}`}
          hint={usage ? `${tokens(Number(usage.input_tokens) + Number(usage.cache_read_tokens) + Number(usage.cache_write_tokens))} entrada · ${tokens(Number(usage.output_tokens))} salida` : undefined}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-4">
          <h2 className="h2">Configuración</h2>
          <ActionForm action={saveCloneSettings} className="space-y-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="enabled" defaultChecked={settings.enabled} />
              <strong>Abierto al público</strong> (si no, solo tú puedes probarlo)
            </label>
            <div>
              <label className="label">Documento maestro (personalidad y método de Erik)</label>
              <textarea
                name="persona"
                rows={14}
                defaultValue={settings.persona}
                className="input"
                placeholder={"Cómo habla Erik, qué preguntas hace, frases que usa, cómo explica la biodescodificación, qué recomienda y qué no…\nEj.: \"Hablo de tú, con calidez. Siempre pregunto qué estaba pasando en la vida de la persona cuando empezó el síntoma…\""}
              />
              <p className="mt-1 text-xs text-black/50">
                Pega aquí tu documento maestro de instrucciones completo (desde Word: seleccionar todo, copiar y pegar). Las reglas de seguridad
                (no diagnosticar, nunca dejar un tratamiento, urgencias, crisis) ya vienen incluidas, no se pueden quitar y tienen prioridad.
              </p>
            </div>
            <div>
              <label className="label">Mensaje de bienvenida</label>
              <textarea name="welcome" rows={2} defaultValue={settings.welcome} className="input" placeholder="Hola, soy el clon de Erik. Cuéntame qué estás viviendo…" />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label">Mensajes en la consulta gratis</label>
                <input type="number" name="free_messages" min={1} max={50} defaultValue={settings.free_messages} className="input" />
              </div>
              <div>
                <label className="label">Tope diario por miembro</label>
                <input type="number" name="member_daily_messages" min={1} max={1000} defaultValue={settings.member_daily_messages} className="input" />
              </div>
              <div>
                <label className="label">Máx. mensajes por consulta</label>
                <input type="number" name="conversation_max_messages" min={4} max={200} defaultValue={settings.conversation_max_messages} className="input" />
              </div>
            </div>
            <div>
              <label className="label">Membresía que se ofrece al terminar la consulta gratis</label>
              <select name="membership_course_id" defaultValue={settings.membership_course_id ?? ""} className="input">
                <option value="">— Ninguna (se pide escribir al equipo) —</option>
                {allCourses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                    {c.modality === "membership" ? " (membresía)" : ""}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-black/50">
                Dan acceso ilimitado al clon:{" "}
                {cloneCourses.length ? cloneCourses.map((c) => c.title).join(", ") : <strong>ningún curso todavía</strong>}. Se marca en Cursos y eventos →
                “Incluye el clon de Erik”.
              </p>
            </div>
            <p className="text-xs text-black/50">Modelo: {CLONE_MODEL} · razonamiento: {CLONE_EFFORT}</p>
            <button className="btn-primary">Guardar</button>
          </ActionForm>
        </section>

        <section className="card space-y-4">
          <div>
            <h2 className="h2">Conocimiento de Erik</h2>
            <p className="text-sm text-black/60">
              Todo lo que el clon sabe sale de aquí. La <strong>biblioteca</strong> guarda tus libros, diccionarios y transcripciones partidos en fichas;
              en cada pregunta el clon busca las fichas que necesita, con prioridad a tu obra, luego tus clases, la NMG y al final otros autores.
            </p>
            <p className="mt-1 text-xs text-black/50">
              Biblioteca: {libraryChunks.toLocaleString("es-MX")} fichas (~{tokens(libraryTokens)} tokens). Instrucciones fijas (documento maestro + textos
              siempre presentes): ~{tokens(knowledgeTokens)} tokens por mensaje, con 95% de descuento gracias al caché.
            </p>
          </div>
          <ul className="divide-y divide-black/5">
            {[...libraryDocs, ...promptDocs].map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <Link href={`/admin/clon/documentos/${d.id}`} className="link font-medium">{d.title}</Link>
                  <div className="text-xs text-black/50">
                    {d.mode === "search"
                      ? `Biblioteca · ${tierLabel(d.tier)} · ${(d.clone_chunks?.[0]?.count ?? 0).toLocaleString("es-MX")} fichas${d.drive_file_id ? " · desde Drive" : ""}${d.sync_pending ? " · leyéndose…" : ""}`
                      : `Siempre presente · ~${tokens(Math.round(d.chars / 3.5))} tokens`}{" "}
                    · {fmtDate(d.updated_at)}
                  </div>
                </div>
                <form action={toggleCloneDocument.bind(null, d.id, !d.enabled)}>
                  <button className="text-xs">
                    <Badge tone={d.enabled ? "ok" : "muted"}>{d.enabled ? "Activo" : "Apagado"}</Badge>
                  </button>
                </form>
              </li>
            ))}
            {documents.length === 0 && <li className="py-2 text-sm text-black/50">Aún no hay material. Agrega el primero abajo.</li>}
          </ul>
          <LibraryImporter />
          <details className="rounded-lg border border-black/10 p-3">
            <summary className="cursor-pointer text-sm font-medium">Agregar un texto corto siempre presente (avisos, preguntas frecuentes)</summary>
            <ActionForm action={addCloneDocument} className="mt-3 space-y-3" resetOnSuccess>
              <p className="text-xs text-black/50">Va completo en cada mensaje: úsalo solo para textos cortos que el clon siempre debe tener a la mano.</p>
              <input name="title" className="input" placeholder="Título (p. ej. “Próximos eventos”)" />
              <textarea name="content" rows={5} className="input" placeholder="Pega aquí el texto…" />
              <div>
                <label className="label">…o sube un archivo de texto (.txt, .md)</label>
                <input type="file" name="file" accept=".txt,.md,.markdown,.srt,.vtt,text/plain" className="text-sm" />
              </div>
              <button className="btn-primary">Agregar</button>
            </ActionForm>
          </details>
        </section>
      </div>

      <section className="card space-y-4">
        <div>
          <h2 className="h2">Actualización automática desde Google Drive</h2>
          <p className="text-sm text-black/60">
            El clon crece solo: cada día a las 00:00 (centro de México) revisa estas carpetas (y sus subcarpetas). Lo que agregues entra a la biblioteca, lo que cambies se vuelve
            a leer y lo que borres sale. Lee PDF con texto, Google Docs, .txt, .md, .srt y .vtt. Las sesiones personales o familiares se omiten solas.
          </p>
        </div>
        {!driveConfigured() ? (
          <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            Falta conectar Google Drive: agrega la variable <code>GOOGLE_SERVICE_ACCOUNT_JSON</code> en Netlify (ver README → “Clon de Erik — Google
            Drive”) y vuelve a publicar el sitio.
          </div>
        ) : (
          <p className="text-sm">
            Comparte cada carpeta en Drive (botón Compartir → como <em>Lector</em>) con:{" "}
            <code className="rounded bg-black/5 px-1 select-all">{driveServiceEmail()}</code>
          </p>
        )}
        <ActionForm action={saveDriveFolders} className="grid gap-3 sm:grid-cols-2">
          {TIERS.map((t) => (
            <div key={t.value}>
              <label className="label">{t.label}</label>
              <input
                name={`folder_${t.value}`}
                defaultValue={settings.drive_folders?.[String(t.value)] ? `https://drive.google.com/drive/folders/${settings.drive_folders[String(t.value)]}` : ""}
                className="input"
                placeholder="Enlace de la carpeta de Drive"
              />
              <p className="mt-1 text-xs text-black/50">{t.hint}</p>
            </div>
          ))}
          <div className="sm:col-span-2">
            <button className="btn-primary">Guardar carpetas</button>
          </div>
        </ActionForm>
        {driveConfigured() && Object.keys(settings.drive_folders ?? {}).length > 0 && (
          <div className="space-y-2">
            <ActionForm action={syncDriveNow}>
              <button className="btn-secondary">Sincronizar ahora</button>
            </ActionForm>
            <p className="text-xs text-black/50">Última revisión: {settings.drive_synced_at ? fmtDate(settings.drive_synced_at, true) : "todavía no"}</p>
            {settings.drive_report && <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded bg-black/[0.03] p-2 text-xs">{settings.drive_report}</pre>}
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="h2 mb-3">Consultas recientes</h2>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th>Persona</th><th>Consulta</th><th>Mensajes</th><th>Tipo</th><th>Última actividad</th></tr>
            </thead>
            <tbody>
              {conversations.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.profile?.full_name || "—"}
                    <div className="text-xs text-black/50">{c.profile?.email}</div>
                  </td>
                  <td><Link href={`/admin/clon/conversaciones/${c.id}`} className="link">{c.title}</Link></td>
                  <td>{c.clone_messages?.[0]?.count ?? 0}</td>
                  <td>{c.is_free ? <Badge tone="warn">Gratis</Badge> : <Badge tone="ok">Miembro</Badge>}</td>
                  <td>{fmtDate(c.updated_at, true)}</td>
                </tr>
              ))}
              {conversations.length === 0 && <tr><td colSpan={5} className="text-black/50">Todavía no hay consultas.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "ok" | "warn" }) {
  return (
    <div className={`card ${tone === "ok" ? "border-emerald-200" : tone === "warn" ? "border-amber-200" : ""}`}>
      <div className="text-xs font-medium tracking-wide text-black/50 uppercase">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
      {hint && <div className="text-xs text-black/50">{hint}</div>}
    </div>
  );
}

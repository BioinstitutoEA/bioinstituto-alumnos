import Link from "next/link";
import { Badge } from "@/components/Badge";
import { requireAdmin } from "@/lib/auth";
import { communityMissing } from "@/lib/community";
import { fmtDate } from "@/lib/format";
import { setCommunityEnabled } from "@/app/(app)/cursos/[slug]/comunidad/actions";

export const metadata = { title: "Comunidades" };
export const dynamic = "force-dynamic";

type Row = { id: string; slug: string; title: string; published: boolean; community_enabled: boolean };

/** Todas las comunidades: actividad reciente y acceso directo para moderar. */
export default async function CommunitiesPage() {
  const { supabase } = await requireAdmin();
  const { data: courses, error } = await supabase
    .from("courses")
    .select("id, slug, title, published, community_enabled")
    .order("created_at", { ascending: false });
  const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const { data: recent, error: postsErr } = await supabase
    .from("community_posts")
    .select("course_id, created_at")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(2000);
  const { data: lastAny } = await supabase.from("community_posts").select("course_id, created_at").order("created_at", { ascending: false }).limit(500);

  const missing = error || postsErr ? communityMissing((error ?? postsErr)!.message) : null;
  const week = new Map<string, number>();
  for (const p of recent ?? []) week.set(p.course_id, (week.get(p.course_id) ?? 0) + 1);
  const last = new Map<string, string>();
  for (const p of lastAny ?? []) if (!last.has(p.course_id)) last.set(p.course_id, p.created_at);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Comunidades</h1>
        <p className="mt-1 text-sm text-black/60">
          Cada curso tiene su comunidad, donde los inscritos con acceso vigente publican y se responden. Entra para leer, publicar avisos y moderar
          (fijar, ocultar, borrar o silenciar a alguien). Las comunidades nuevas se abren solas al crear el curso.
        </p>
      </div>
      {missing ? (
        <p className="card text-sm text-red-700">{missing}</p>
      ) : (
        <section className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr><th>Curso o evento</th><th>Estado</th><th>Publicaciones (7 días)</th><th>Última actividad</th><th></th></tr>
            </thead>
            <tbody>
              {((courses ?? []) as Row[]).map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="font-medium">{c.title}</div>
                    {!c.published && <div className="text-xs text-black/50">Curso no publicado</div>}
                  </td>
                  <td>{c.community_enabled ? <Badge tone="ok">Abierta</Badge> : <Badge tone="muted">Cerrada</Badge>}</td>
                  <td>{week.get(c.id) ?? 0}</td>
                  <td>{last.has(c.id) ? fmtDate(last.get(c.id)!, true) : "—"}</td>
                  <td className="whitespace-nowrap text-right">
                    <div className="flex justify-end gap-2">
                      <form action={setCommunityEnabled.bind(null, c.id, !c.community_enabled)}>
                        <button className="btn-secondary">{c.community_enabled ? "Cerrar" : "Abrir"}</button>
                      </form>
                      <Link href={`/cursos/${c.slug}/comunidad`} className="btn-primary">Entrar y moderar</Link>
                    </div>
                  </td>
                </tr>
              ))}
              {(courses ?? []).length === 0 && <tr><td colSpan={5} className="text-black/50">Aún no hay cursos.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type CommunityPost = {
  id: string;
  course_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  pinned: boolean;
  hidden: boolean;
  created_at: string;
};

export type CommunityAuthor = { id: string; name: string; isTeam: boolean; email?: string };

export const POST_MAX = 4000;
export const PAGE_SIZE = 30;

/** "Falta correr el SQL" cuando la tabla aún no existe. */
export const communityMissing = (msg: string) =>
  /community_|relation .* does not exist|schema cache/i.test(msg) ? "Falta correr el SQL 0013 (comunidad) en Supabase." : msg;

/**
 * Publicaciones de la comunidad de un curso (las más recientes primero, las fijadas arriba) con sus respuestas.
 * Se lee con la llave del servidor DESPUÉS de comprobar que quien mira tiene acceso al curso.
 */
export async function loadCommunity(courseId: string, opts: { isAdmin: boolean; before?: string | null; viewerId: string }) {
  const admin = createAdminClient();
  let q = admin
    .from("community_posts")
    .select("*")
    .eq("course_id", courseId)
    .is("parent_id", null)
    .order("created_at", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (!opts.isAdmin) q = q.eq("hidden", false);
  if (opts.before) q = q.lt("created_at", opts.before);
  const { data: tops, error } = await q;
  if (error) return { error: communityMissing(error.message) } as const;

  const page = (tops ?? []) as CommunityPost[];
  const hasMore = page.length > PAGE_SIZE;
  const posts = page.slice(0, PAGE_SIZE);

  // Fijadas: siempre arriba en la primera página.
  let pinned: CommunityPost[] = [];
  if (!opts.before) {
    let pq = admin.from("community_posts").select("*").eq("course_id", courseId).is("parent_id", null).eq("pinned", true).order("created_at", { ascending: false });
    if (!opts.isAdmin) pq = pq.eq("hidden", false);
    pinned = ((await pq).data ?? []) as CommunityPost[];
  }
  const pinnedIds = new Set(pinned.map((p) => p.id));
  const list = [...pinned, ...posts.filter((p) => !pinnedIds.has(p.id))];

  const ids = list.map((p) => p.id);
  let replies: CommunityPost[] = [];
  if (ids.length) {
    let rq = admin.from("community_posts").select("*").in("parent_id", ids).order("created_at", { ascending: true });
    if (!opts.isAdmin) rq = rq.eq("hidden", false);
    replies = ((await rq).data ?? []) as CommunityPost[];
  }

  const userIds = [...new Set([...list, ...replies].map((p) => p.user_id))];
  const authors = new Map<string, CommunityAuthor>();
  if (userIds.length) {
    const { data: profiles } = await admin.from("profiles").select("id, full_name, email, role").in("id", userIds);
    for (const p of profiles ?? []) {
      authors.set(p.id, {
        id: p.id,
        name: (p.full_name as string)?.trim() || "Alumno",
        isTeam: p.role === "admin",
        ...(opts.isAdmin ? { email: p.email as string } : {}),
      });
    }
  }

  const [{ data: mutes }, { data: myMute }] = await Promise.all([
    opts.isAdmin ? admin.from("community_mutes").select("user_id").eq("course_id", courseId) : Promise.resolve({ data: [] as { user_id: string }[] }),
    admin.from("community_mutes").select("user_id").eq("course_id", courseId).eq("user_id", opts.viewerId).maybeSingle(),
  ]);

  const byParent = new Map<string, CommunityPost[]>();
  for (const r of replies) byParent.set(r.parent_id!, [...(byParent.get(r.parent_id!) ?? []), r]);

  return {
    posts: list.map((p) => ({ ...p, replies: byParent.get(p.id) ?? [] })),
    authors,
    mutedIds: new Set((mutes ?? []).map((m) => m.user_id as string)),
    viewerMuted: !!myMute,
    hasMore,
    oldest: posts[posts.length - 1]?.created_at ?? null,
  } as const;
}

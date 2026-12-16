"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { communityMissing, POST_MAX } from "@/lib/community";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "@/lib/types";

const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

/** Quién está actuando y si puede entrar a la comunidad de este curso. */
async function viewer(courseId: string) {
  const s = await getSession();
  if (!s.user || !s.profile) return null;
  const isAdmin = s.profile.role === "admin";
  if (!isAdmin) {
    const { data: access } = await s.supabase.rpc("has_course_access", { p_course: courseId });
    if (access !== true) return null;
  }
  return { userId: s.profile.id, isAdmin };
}

async function courseSlug(courseId: string) {
  const { data } = await createAdminClient().from("courses").select("slug, community_enabled").eq("id", courseId).maybeSingle();
  return data as { slug: string; community_enabled: boolean } | null;
}

const refresh = (slug: string) => revalidatePath(`/cursos/${slug}/comunidad`);

/** Publicar (o responder, con parentId) en la comunidad del curso. */
export async function createPost(courseId: string, parentId: string | null, _: ActionResult, fd: FormData): Promise<ActionResult> {
  if (!isUuid(courseId) || (parentId !== null && !isUuid(parentId))) return { error: "Publicación no válida." };
  const v = await viewer(courseId);
  if (!v) return { error: "No tienes acceso a este curso." };
  const course = await courseSlug(courseId);
  if (!course) return { error: "Curso no encontrado." };
  if (!course.community_enabled && !v.isAdmin) return { error: "La comunidad de este curso está cerrada." };

  const body = String(fd.get("body") ?? "").replace(/\r\n?/g, "\n").trim();
  if (!body) return { error: "Escribe algo antes de publicar." };
  if (body.length > POST_MAX) return { error: `Máximo ${POST_MAX} caracteres.` };

  const admin = createAdminClient();
  if (!v.isAdmin) {
    const { data: muted, error: muteErr } = await admin.from("community_mutes").select("user_id").eq("course_id", courseId).eq("user_id", v.userId).maybeSingle();
    if (muteErr) return { error: communityMissing(muteErr.message) };
    if (muted) return { error: "Un moderador pausó tus publicaciones en esta comunidad." };
    // Límite contra mensajes repetidos o en ráfaga.
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { data: recent } = await admin
      .from("community_posts")
      .select("created_at, body")
      .eq("user_id", v.userId)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(30);
    if ((recent ?? []).length >= 30) return { error: "Publicaste muchos mensajes en la última hora. Espera un poco." };
    if (recent?.[0] && Date.now() - new Date(recent[0].created_at).getTime() < 15_000) return { error: "Espera unos segundos antes de volver a publicar." };
    if (recent?.some((r) => r.body === body)) return { error: "Ya publicaste ese mismo mensaje." };
  }

  if (parentId) {
    const { data: parent } = await admin.from("community_posts").select("course_id, parent_id, hidden").eq("id", parentId).maybeSingle();
    if (!parent || parent.course_id !== courseId || (parent.hidden && !v.isAdmin)) return { error: "La publicación ya no existe." };
    if (parent.parent_id) return { error: "Responde a la publicación principal." };
  }

  const { error } = await admin.from("community_posts").insert({ course_id: courseId, user_id: v.userId, parent_id: parentId, body });
  if (error) return { error: communityMissing(error.message) };
  refresh(course.slug);
  return { ok: parentId ? "Respuesta publicada." : "Publicado." };
}

async function loadPost(postId: string) {
  if (!isUuid(postId)) return null;
  const { data } = await createAdminClient().from("community_posts").select("id, course_id, user_id").eq("id", postId).maybeSingle();
  return data as { id: string; course_id: string; user_id: string } | null;
}

/** Borrar: el autor su propia publicación, o el admin cualquiera (se borran también sus respuestas). */
export async function deletePost(postId: string) {
  const post = await loadPost(postId);
  if (!post) return;
  const v = await viewer(post.course_id);
  if (!v || (!v.isAdmin && v.userId !== post.user_id)) return;
  await createAdminClient().from("community_posts").delete().eq("id", post.id);
  const course = await courseSlug(post.course_id);
  if (course) refresh(course.slug);
}

/** Moderación (solo admin): fijar arriba u ocultar una publicación. */
export async function moderatePost(postId: string, change: "pin" | "unpin" | "hide" | "show") {
  const post = await loadPost(postId);
  if (!post) return;
  const v = await viewer(post.course_id);
  if (!v?.isAdmin) return;
  const patch = change === "pin" ? { pinned: true } : change === "unpin" ? { pinned: false } : { hidden: change === "hide" };
  await createAdminClient().from("community_posts").update(patch).eq("id", post.id);
  const course = await courseSlug(post.course_id);
  if (course) refresh(course.slug);
}

/** Moderación (solo admin): pausar o reanudar las publicaciones de una persona en este curso. */
export async function setMuted(courseId: string, userId: string, muted: boolean) {
  if (!isUuid(courseId) || !isUuid(userId)) return;
  const v = await viewer(courseId);
  if (!v?.isAdmin || userId === v.userId) return;
  const admin = createAdminClient();
  if (muted) await admin.from("community_mutes").upsert({ course_id: courseId, user_id: userId });
  else await admin.from("community_mutes").delete().eq("course_id", courseId).eq("user_id", userId);
  const course = await courseSlug(courseId);
  if (course) refresh(course.slug);
  revalidatePath(`/admin/cursos/${courseId}`);
}

/** Abrir o cerrar la comunidad del curso (solo admin). */
export async function setCommunityEnabled(courseId: string, enabled: boolean) {
  if (!isUuid(courseId)) return;
  const v = await viewer(courseId);
  if (!v?.isAdmin) return;
  await createAdminClient().from("courses").update({ community_enabled: enabled }).eq("id", courseId);
  const course = await courseSlug(courseId);
  if (course) {
    refresh(course.slug);
    revalidatePath(`/cursos/${course.slug}`);
  }
  revalidatePath(`/admin/cursos/${courseId}`);
  revalidatePath("/admin/comunidades");
}

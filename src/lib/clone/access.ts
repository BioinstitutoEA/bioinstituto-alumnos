import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CloneConversation, CloneSettings, Course } from "@/lib/types";

export async function getCloneSettings() {
  const { data } = await createAdminClient().from("clone_settings").select("*").eq("id", 1).single<CloneSettings>();
  return data!;
}

/** ¿Tiene una membresía (o curso) vigente que incluye el clon? */
export async function hasCloneMembership(userId: string) {
  const { data } = await createAdminClient()
    .from("enrollments")
    .select("id, enrollment_active, course:courses!inner(includes_clone)")
    .eq("user_id", userId)
    .eq("course.includes_clone", true);
  return (data ?? []).some((e) => (e as { enrollment_active: boolean }).enrollment_active);
}

export type CloneStatus = {
  settings: CloneSettings;
  isAdmin: boolean;
  isMember: boolean;
  /** Ilimitado (miembro o admin), con tope diario de mensajes. */
  unlimited: boolean;
  freeConversation: CloneConversation | null;
  freeMessagesUsed: number;
  freeMessagesLeft: number;
  /** ¿Puede iniciar una consulta nueva? */
  canStartNew: boolean;
  dailyUsed: number;
};

export async function getCloneStatus(userId: string, role: string): Promise<CloneStatus> {
  const admin = createAdminClient();
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [settings, isMember, { data: free }, { count: dailyUsed }] = await Promise.all([
    getCloneSettings(),
    hasCloneMembership(userId),
    admin.from("clone_conversations").select("*").eq("user_id", userId).eq("is_free", true).maybeSingle<CloneConversation>(),
    admin.from("clone_messages").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("role", "user").gte("created_at", since),
  ]);
  let freeMessagesUsed = 0;
  if (free) {
    const { count } = await admin
      .from("clone_messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", free.id)
      .eq("role", "user");
    freeMessagesUsed = count ?? 0;
  }
  const isAdmin = role === "admin";
  const unlimited = isAdmin || isMember;
  return {
    settings,
    isAdmin,
    isMember,
    unlimited,
    freeConversation: free ?? null,
    freeMessagesUsed,
    freeMessagesLeft: free ? Math.max(0, settings.free_messages - freeMessagesUsed) : settings.free_messages,
    canStartNew: unlimited || !free,
    dailyUsed: dailyUsed ?? 0,
  };
}

/** Enlace para comprar la membresía (página de venta de la plataforma o enlace externo). */
export async function membershipHref(settings: CloneSettings) {
  if (!settings.membership_course_id) return null;
  const { data } = await createAdminClient()
    .from("courses")
    .select("slug, renew_url, enrollment_open, price_monthly, price_full")
    .eq("id", settings.membership_course_id)
    .maybeSingle<Pick<Course, "slug" | "renew_url" | "enrollment_open" | "price_monthly" | "price_full">>();
  if (!data) return null;
  if (data.renew_url) return data.renew_url;
  if (data.enrollment_open && (data.price_monthly || data.price_full)) return `/inscripcion/${data.slug}`;
  return null;
}

/** ¿El clon está listo y abierto al público? Mientras no, no se muestra ningún enlace para alumnos. */
export async function cloneOpen() {
  const { claudeConfigured } = await import("./claude");
  if (!claudeConfigured()) return false;
  try {
    return Boolean((await getCloneSettings())?.enabled);
  } catch (e) {
    // Si la base de datos no responde, las páginas públicas siguen funcionando y el clon simplemente no se muestra.
    console.error("cloneOpen:", e);
    return false;
  }
}

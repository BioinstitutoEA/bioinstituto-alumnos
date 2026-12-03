import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const getSession = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, profile: null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
  return { supabase, user, profile };
});

export async function requireUser() {
  const s = await getSession();
  if (!s.user) redirect("/login");
  // Con sesión pero sin perfil legible: mandar a /login causaría un ciclo (el middleware regresa a "/").
  if (!s.profile) redirect("/auth/sin-perfil");
  return { supabase: s.supabase, user: s.user, profile: s.profile };
}

export async function requireAdmin() {
  const s = await requireUser();
  if (s.profile.role !== "admin") redirect("/");
  return s;
}

/** Para server actions: lanza error en lugar de redirigir. */
export async function assertAdmin() {
  const s = await getSession();
  if (!s.user || s.profile?.role !== "admin") throw new Error("No autorizado");
  return { supabase: s.supabase, user: s.user, profile: s.profile };
}

export function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

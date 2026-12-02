"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { siteUrl } from "@/lib/auth";
import type { ActionResult } from "@/lib/types";

function safeNext(next: unknown) {
  const n = typeof next === "string" ? next : "/";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

export async function signIn(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const email = String(fd.get("email") || "").trim().toLowerCase();
  const password = String(fd.get("password") || "");
  if (!email || !password) return { error: "Escribe tu correo y contraseña." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.message.toLowerCase().includes("email not confirmed"))
      return { error: "Aún no activas tu cuenta. Revisa el correo de invitación o usa “Olvidé mi contraseña”." };
    return { error: "Correo o contraseña incorrectos." };
  }
  redirect(safeNext(fd.get("next")));
}

export async function requestPasswordReset(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const email = String(fd.get("email") || "").trim().toLowerCase();
  if (!email) return { error: "Escribe tu correo." };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl()}/auth/confirm?next=/nueva-contrasena`,
  });
  // Mismo mensaje exista o no la cuenta (no revelamos qué correos están registrados).
  return { ok: "Si el correo está registrado, te enviamos un enlace para crear una nueva contraseña." };
}

export async function updatePassword(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const password = String(fd.get("password") || "");
  const confirm = String(fd.get("confirm") || "");
  if (password.length < 8) return { error: "La contraseña debe tener al menos 8 caracteres." };
  if (password !== confirm) return { error: "Las contraseñas no coinciden." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "No se pudo guardar. El enlace pudo haber expirado; solicita uno nuevo." };
  redirect("/?bienvenida=1");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

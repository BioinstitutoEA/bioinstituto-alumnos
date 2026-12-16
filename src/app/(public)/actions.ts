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
  let { error } = await supabase.auth.signInWithPassword({ email, password });
  // Cuentas cuya contraseña es su correo: aceptar mayúsculas o espacios de más al escribirlo.
  if (error && password.includes("@") && password.trim().toLowerCase() !== password) {
    ({ error } = await supabase.auth.signInWithPassword({ email, password: password.trim().toLowerCase() }));
  }
  if (error) {
    if (error.message.toLowerCase().includes("email not confirmed"))
      return { error: "Aún no activas tu cuenta. Revisa el correo de invitación o usa “Olvidé mi contraseña”." };
    if (error.code === "invalid_credentials" || error.status === 400) return { error: "Correo o contraseña incorrectos." };
    // No es la contraseña: la plataforma no pudo hablar con Supabase (dirección o llave mal puestas en Netlify, o Supabase caído).
    console.error("signIn:", error.status, error.code, error.message);
    return { error: `No pudimos conectar con el sistema de cuentas (código ${error.status ?? error.code ?? "red"}). Intenta en un momento.` };
  }
  redirect(safeNext(fd.get("next")));
}

export async function requestPasswordReset(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const email = String(fd.get("email") || "").trim().toLowerCase();
  if (!email) return { error: "Escribe tu correo." };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl()}/auth/confirm?next=/nueva-contrasena`,
  });
  if (error) {
    console.error("requestPasswordReset:", error.status, error.code, error.message);
    if (error.status === 429) return { error: "Se pidieron demasiados correos seguidos. Espera unos minutos e intenta de nuevo." };
    if (error.status !== 400 && error.status !== 404)
      return { error: `No se pudo enviar el correo (código ${error.status ?? error.code ?? "red"}). Avísale al equipo.` };
  }
  // Mismo mensaje exista o no la cuenta (no revelamos qué correos están registrados).
  return { ok: "Si el correo está registrado, te enviamos un enlace para crear una nueva contraseña." };
}

export async function updatePassword(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const password = String(fd.get("password") || "");
  const confirm = String(fd.get("confirm") || "");
  if (password.length < 8) return { error: "La contraseña debe tener al menos 8 caracteres." };
  if (password !== confirm) return { error: "Las contraseñas no coinciden." };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password, data: { password_is_email: false } });
  if (error) return { error: "No se pudo guardar. El enlace pudo haber expirado; solicita uno nuevo." };
  redirect("/?bienvenida=1");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/**
 * Entrada al clon de Erik: con solo su nombre y correo, la persona recibe un enlace para entrar
 * (si no tenía cuenta, se crea). Así cada consulta gratuita queda ligada a un correo verificado.
 */
export async function requestCloneAccess(_: ActionResult, fd: FormData): Promise<ActionResult> {
  if (String(fd.get("website") || "")) return { ok: "Listo. Revisa tu correo." }; // trampa para bots
  const { cloneOpen } = await import("@/lib/clone/access");
  if (!(await cloneOpen())) return { error: "Pregúntale a Erik (Clon IA de Erik Arias) estará disponible muy pronto." };
  const email = String(fd.get("email") || "").trim().toLowerCase();
  const fullName = String(fd.get("full_name") || "").trim().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Escribe un correo válido." };
  if (!fullName) return { error: "Escribe tu nombre." };
  const next = "/clon";
  const done = { ok: `Te enviamos un enlace a ${email}. Ábrelo desde este mismo dispositivo para entrar a tu consulta. Si no lo ves, revisa tu carpeta de spam.` };

  const { emailConfigured, sendEmail, layout, esc } = await import("@/lib/email/send");
  if (emailConfigured()) {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    // Crea la cuenta si no existe y genera un enlace de un solo uso; el correo sale con el diseño de Bioinstituto Erik Arias.
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { data: { full_name: fullName } } });
    if (error || !data.properties?.hashed_token) {
      console.error("generateLink", error);
      return { error: "No pudimos enviar el enlace. Intenta de nuevo en unos minutos." };
    }
    const { data: prof } = await admin.from("profiles").select("full_name").eq("id", data.user.id).maybeSingle();
    if (prof && !prof.full_name) await admin.from("profiles").update({ full_name: fullName }).eq("id", data.user.id);
    const url = `${siteUrl()}/auth/confirm?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=magiclink&next=${encodeURIComponent(next)}`;
    const sent = await sendEmail(
      email,
      "Tu acceso a Pregúntale a Erik (Clon IA de Erik Arias)",
      layout(
        `Hola, ${fullName.split(" ")[0]}`,
        `<p>Da clic en el botón para entrar a tu consulta en Pregúntale a Erik (Clon IA de Erik Arias).</p>
<p style="margin:24px 0"><a href="${esc(url)}" style="background:#1f2d6b;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Entrar a mi consulta</a></p>
<p style="font-size:13px;color:#6b7a7e">El enlace funciona una sola vez y vence en una hora. Si tú no lo pediste, ignora este correo.</p>`,
      ),
    ).catch((e) => {
      console.error("sendEmail clon", e);
      return null;
    });
    return sent ? done : { error: "No pudimos enviar el correo. Intenta de nuevo en unos minutos." };
  }

  // Sin Resend: Supabase envía su correo estándar de "Magic Link".
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, data: { full_name: fullName }, emailRedirectTo: `${siteUrl()}/auth/confirm?next=${next}` },
  });
  if (error) {
    console.error("signInWithOtp", error);
    return { error: "No pudimos enviar el enlace. Intenta de nuevo en unos minutos." };
  }
  return done;
}

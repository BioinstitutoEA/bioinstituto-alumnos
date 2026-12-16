import Link from "next/link";
import { Brand } from "@/components/Brand";
import { requireUser } from "@/lib/auth";
import { cloneOpen } from "@/lib/clone/access";
import { signOut } from "../(public)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, profile } = await requireUser();
  // Cuenta registrada por el admin con su correo como contraseña: invitar a cambiarla.
  const passwordIsEmail = user.user_metadata?.password_is_email === true;
  const showClone = profile.role === "admin" || (await cloneOpen());

  // Registra la última visita (como máximo cada 10 minutos).
  const last = profile.last_seen_at ? new Date(profile.last_seen_at).getTime() : 0;
  if (Date.now() - last > 10 * 60_000) {
    await supabase.from("profiles").update({ last_seen_at: new Date().toISOString() }).eq("id", profile.id);
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-black/5 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Brand />
          <nav className="flex flex-wrap items-center gap-1 text-sm">
            <Link href="/" className="rounded-lg px-3 py-2 hover:bg-black/5">Mis cursos</Link>
            {showClone && <Link href="/clon" className="rounded-lg px-3 py-2 hover:bg-black/5">Pregúntale a Erik</Link>}
            <Link href="/cuenta" className="rounded-lg px-3 py-2 hover:bg-black/5">Mi cuenta</Link>
            {profile.role === "admin" && (
              <Link href="/admin" className="rounded-lg bg-brand-soft px-3 py-2 font-medium text-brand hover:bg-brand/10">
                Administración
              </Link>
            )}
            <form action={signOut}>
              <button className="rounded-lg px-3 py-2 text-black/60 hover:bg-black/5">Salir</button>
            </form>
          </nav>
        </div>
      </header>
      {passwordIsEmail && (
        <div className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm text-amber-900">
            <span>Tu contraseña es tu correo. Para proteger tu cuenta, cámbiala por una tuya.</span>
            <Link href="/nueva-contrasena" className="font-medium underline">Cambiar contraseña</Link>
          </div>
        </div>
      )}
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}

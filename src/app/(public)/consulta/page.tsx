import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { getSession } from "@/lib/auth";
import { cloneOpen } from "@/lib/clone/access";
import { requestCloneAccess } from "../actions";

export const metadata = {
  title: "Pregúntale a Erik (Clon IA de Erik Arias)",
  description: "Pregúntale a Erik, el clon de inteligencia artificial de Erik Arias, sobre tus síntomas y situaciones. Tu primera consulta es gratis.",
};

export default async function CloneLandingPage() {
  const { user } = await getSession();
  if (user) redirect("/clon");
  if (!(await cloneOpen())) {
    return (
      <>
        <h1 className="h2 mb-2">Pregúntale a Erik (Clon IA de Erik Arias)</h1>
        <p className="text-sm text-black/70">Muy pronto. Estamos preparando este espacio.</p>
      </>
    );
  }

  return (
    <>
      <h1 className="h2 mb-1">Pregúntale a Erik (Clon IA de Erik Arias)</h1>
      <p className="mb-3 text-sm text-black/70">
        Cuéntale tus síntomas o lo que estás viviendo y recibe una orientación con el enfoque de Erik Arias. Es una inteligencia artificial
        entrenada con sus enseñanzas.
      </p>
      <p className="mb-5 rounded-lg bg-brand-soft p-3 text-sm text-brand">
        <strong>Tu primera consulta es gratis.</strong> Para consultas ilimitadas, activa la membresía.
      </p>
      <ActionForm action={requestCloneAccess} className="space-y-4">
        <div>
          <label className="label" htmlFor="full_name">Tu nombre</label>
          <input className="input" id="full_name" name="full_name" autoComplete="name" required />
        </div>
        <div>
          <label className="label" htmlFor="email">Tu correo</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
        <button className="btn-primary w-full">Enviarme el enlace para entrar</button>
        <p className="text-xs text-black/50">
          No es un diagnóstico médico ni sustituye a tu médico. Al continuar aceptas el{" "}
          <a href="/legal/privacidad" target="_blank" className="link">aviso de privacidad</a>.
        </p>
      </ActionForm>
      <p className="mt-4 text-center text-sm">
        ¿Ya tienes contraseña? <Link href="/login?next=/clon" className="link">Inicia sesión</Link>
      </p>
    </>
  );
}

import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { requestPasswordReset } from "../actions";

export const metadata = { title: "Recuperar contraseña" };

export default async function RecoverPage({ searchParams }: { searchParams: Promise<{ expirado?: string }> }) {
  const { expirado } = await searchParams;
  return (
    <>
      {expirado && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          El enlace ya expiró o ya fue usado. Solicita uno nuevo aquí abajo.
        </p>
      )}
      <h1 className="h2 mb-1">Crear o recuperar contraseña</h1>
      <p className="mb-5 text-sm text-black/60">
        Escribe el correo con el que te inscribiste. Te enviaremos un enlace para crear tu contraseña.
      </p>
      <ActionForm action={requestPasswordReset} className="space-y-4">
        <div>
          <label className="label" htmlFor="email">Correo</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <button className="btn-primary w-full">Enviar enlace</button>
      </ActionForm>
      <p className="mt-4 text-center text-sm">
        <Link href="/login" className="link">Volver a iniciar sesión</Link>
      </p>
    </>
  );
}

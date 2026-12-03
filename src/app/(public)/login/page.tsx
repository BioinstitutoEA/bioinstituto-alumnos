import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { cloneOpen } from "@/lib/clone/access";
import { signIn } from "../actions";

export const metadata = { title: "Iniciar sesión" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const showClone = await cloneOpen();
  return (
    <>
      <h1 className="h2 mb-1">Iniciar sesión</h1>
      <p className="mb-5 text-sm text-black/60">Accede a tus cursos, clases grabadas y materiales.</p>
      <ActionForm action={signIn} className="space-y-4">
        <input type="hidden" name="next" value={next ?? "/"} />
        <div>
          <label className="label" htmlFor="email">Correo</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Contraseña</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <button className="btn-primary w-full">Entrar</button>
      </ActionForm>
      <p className="mt-4 text-center text-sm">
        <Link href="/recuperar" className="link">Olvidé mi contraseña / Activar mi cuenta</Link>
      </p>
      {showClone && (
        <p className="mt-2 text-center text-sm">
          <Link href="/consulta" className="link">¿Vienes a la consulta con el clon de Erik? Entra con tu correo</Link>
        </p>
      )}
    </>
  );
}

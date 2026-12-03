import { Brand } from "@/components/Brand";
import { signOut } from "../../(public)/actions";

export const metadata = { title: "Cuenta sin perfil" };

/** Hay sesión pero no se pudo leer el perfil: se muestra aquí en lugar de mandar a /login (evita un ciclo de redirecciones). */
export default function NoProfilePage() {
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-dark via-brand to-accent px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Brand light />
        </div>
        <div className="card space-y-4 p-6">
          <h1 className="h2">No pudimos cargar tu cuenta</h1>
          <p className="text-sm text-black/70">
            Iniciaste sesión, pero no encontramos tu perfil de alumno. Escríbenos a{" "}
            <a href="mailto:contacto@erikarias.com" className="link">contacto@erikarias.com</a> y lo revisamos.
          </p>
          <form action={signOut}>
            <button className="btn-secondary w-full">Cerrar sesión</button>
          </form>
        </div>
      </div>
    </main>
  );
}

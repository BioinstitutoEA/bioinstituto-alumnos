import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Brand } from "@/components/Brand";
import { getSession } from "@/lib/auth";
import { updatePassword } from "../(public)/actions";

export const metadata = { title: "Nueva contraseña" };

export default async function NewPasswordPage() {
  const { user } = await getSession();
  if (!user) redirect("/recuperar");
  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-br from-brand-dark via-brand to-accent px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Brand light />
        </div>
        <div className="card p-6">
          <h1 className="h2 mb-1">Crea tu contraseña</h1>
          <p className="mb-5 text-sm text-black/60">Cuenta: {user.email}</p>
          <ActionForm action={updatePassword} className="space-y-4">
            <div>
              <label className="label" htmlFor="password">Nueva contraseña</label>
              <input className="input" id="password" name="password" type="password" minLength={8} autoComplete="new-password" required />
            </div>
            <div>
              <label className="label" htmlFor="confirm">Repite la contraseña</label>
              <input className="input" id="confirm" name="confirm" type="password" minLength={8} autoComplete="new-password" required />
            </div>
            <button className="btn-primary w-full">Guardar y entrar</button>
          </ActionForm>
        </div>
      </div>
    </main>
  );
}

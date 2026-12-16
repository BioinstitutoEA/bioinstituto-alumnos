"use client";

import { useEffect, useState, type ReactNode } from "react";
import { checkStudentEmail } from "../actions";

/**
 * Correo + "¿Cómo entrará por primera vez?" del alta de alumno.
 * Si el correo ya tiene cuenta, avisa y deja solo la opción 1 (no se le cambia la contraseña).
 * `children` (nombre, teléfono…) va entre el correo y las opciones.
 */
export function NewStudentAccess({ children }: { children?: ReactNode }) {
  const [email, setEmail] = useState("");
  const [mode, setMode] = useState<"invite" | "email">("invite");
  const [found, setFound] = useState<{ email: string; name: string | null } | null>(null);

  useEffect(() => {
    const value = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(value)) {
      setFound(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(async () => {
      const r = await checkStudentEmail(value).catch(() => null);
      if (cancelled || !r) return;
      setFound(r.exists ? { email: value, name: r.name } : null);
      if (r.exists) setMode("invite");
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [email]);

  return (
    <>
      <div>
        <label className="label">Correo *</label>
        <input name="email" type="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        {found && (
          <p className="mt-1 text-xs text-amber-800">
            Este correo ya está registrado{found.name ? ` (${found.name})` : ""}. Se inscribirá en su cuenta actual: usa la opción 1.
          </p>
        )}
      </div>
      {children}
      <fieldset className="space-y-2 rounded-lg border border-black/10 p-3 sm:col-span-2">
        <legend className="px-1 text-xs text-black/60">¿Cómo entrará por primera vez?</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="access_mode" value="invite" checked={mode === "invite"} onChange={() => setMode("invite")} className="mt-1" />
          <span><b>1. Enviarle un correo</b> para que cree su contraseña.</span>
        </label>
        <label className={`flex items-start gap-2 text-sm ${found ? "opacity-50" : ""}`}>
          <input type="radio" name="access_mode" value="email" checked={mode === "email"} onChange={() => setMode("email")} disabled={!!found} className="mt-1" />
          <span>
            <b>2. Su contraseña será su mismo correo.</b> Le llega un correo de bienvenida con su usuario y contraseña; dentro de la plataforma verá un
            aviso para cambiarla cuando quiera.
          </span>
        </label>
        {found && <p className="text-xs text-amber-800">La opción 2 no está disponible: esta persona ya tiene cuenta y su contraseña no se cambia.</p>}
      </fieldset>
    </>
  );
}

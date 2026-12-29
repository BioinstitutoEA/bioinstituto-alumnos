import type { Course } from "@/lib/types";

/** Campos para inscribir a un alumno (se usan al crear alumno y en su ficha). */
export function EnrollmentFields({ courses, required = false }: { courses: Pick<Course, "id" | "title">[]; required?: boolean }) {
  return (
    <>
      <div className="sm:col-span-2">
        <label className="label">Curso</label>
        <select name="course_id" className="input" required={required} defaultValue="">
          <option value="">{required ? "Elige un curso…" : "— Sin inscribir por ahora —"}</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Tipo de acceso</label>
        <select name="plan" className="input" defaultValue="monthly">
          <option value="monthly">Mensualidades (acceso mientras pague)</option>
          <option value="full">Pago completo (acceso de por vida)</option>
          <option value="scholarship">Beca</option>
          <option value="courtesy">Cortesía</option>
        </select>
      </div>
      <div>
        <label className="label">Acceso hasta (opcional)</label>
        <input type="date" name="access_until" className="input" />
        <p className="mt-1 text-xs text-black/50">Beca/cortesía sin fecha = permanente. En mensualidades se calcula al registrar el pago.</p>
      </div>
      <fieldset className="grid gap-3 rounded-lg border border-black/10 p-3 sm:col-span-2 sm:grid-cols-4">
        <legend className="px-1 text-xs text-black/60">Solo mensualidades: registrar pago ahora</legend>
        <div>
          <label className="label">Meses pagados</label>
          <input type="number" name="pay_months" min={0} max={24} defaultValue={1} className="input" />
        </div>
        <div>
          <label className="label">Monto</label>
          <input type="number" step="0.01" name="amount" className="input" />
        </div>
        <div>
          <label className="label">Moneda</label>
          <select name="currency" className="input" defaultValue="MXN">
            <option>MXN</option><option>USD</option><option>COP</option><option>PEN</option><option>EUR</option>
          </select>
        </div>
        <div>
          <label className="label">Medio</label>
          <ProviderSelect />
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <label className="label">Notas internas</label>
        <input name="notes" className="input" placeholder="Ej. pagó completo por transferencia el 2 de dic." />
      </div>
    </>
  );
}

export function ProviderSelect({ name = "provider" }: { name?: string }) {
  return (
    <select name={name} className="input" defaultValue="manual">
      <option value="manual">Manual / otro</option>
      <option value="transferencia">Transferencia</option>
      <option value="efectivo">Efectivo</option>
      <option value="stripe">Stripe / tarjeta</option>
      <option value="mercadopago">Mercado Pago</option>
      <option value="paypal">PayPal</option>
      <option value="wix">Wix (erikarias.com)</option>
      <option value="hotmart">Hotmart</option>
    </select>
  );
}

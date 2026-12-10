/** Campos para crear un cupón (se usan en la pestaña Cupones y en "Nuevo curso"). */
export function CouponFields({ prefix = "", required = true }: { prefix?: string; required?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div className="lg:col-span-2">
        <label className="label" htmlFor={`${prefix}code`}>Código</label>
        <input
          id={`${prefix}code`}
          name={`${prefix}code`}
          className="input uppercase"
          placeholder="p. ej. ERIK20"
          maxLength={30}
          required={required}
          autoComplete="off"
        />
        <p className="mt-1 text-xs text-black/50">Letras y números, sin espacios. Es lo que la persona escribe al pagar.</p>
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}percent`}>Descuento (%)</label>
        <input id={`${prefix}percent`} name={`${prefix}percent`} type="number" min={1} max={100} step={1} className="input" placeholder="20" required={required} />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}max_uses`}>Usos máximos</label>
        <input id={`${prefix}max_uses`} name={`${prefix}max_uses`} type="number" min={1} step={1} className="input" placeholder="Sin límite" />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}expires_on`}>Vence el</label>
        <input id={`${prefix}expires_on`} name={`${prefix}expires_on`} type="date" className="input" />
      </div>
      <div className="sm:col-span-2 lg:col-span-5">
        <label className="label" htmlFor={`${prefix}applies_to`}>Aplica a</label>
        <select id={`${prefix}applies_to`} name={`${prefix}applies_to`} className="input" defaultValue="all">
          <option value="all">Cualquier forma de pago (completo y mensualidades)</option>
          <option value="full">Solo pago completo / boleto</option>
          <option value="monthly">Solo mensualidades (el descuento se aplica cada mes)</option>
        </select>
      </div>
    </div>
  );
}

import type { Course } from "@/lib/types";

export function CourseFields({ course }: { course?: Course }) {
  return (
    <>
      <div className="sm:col-span-2">
        <label className="label">Nombre del curso *</label>
        <input name="title" required defaultValue={course?.title} className="input" />
      </div>
      <div>
        <label className="label">Modalidad</label>
        <select name="modality" defaultValue={course?.modality ?? "live"} className="input">
          <option value="live">En vivo (Zoom + grabaciones)</option>
          <option value="recorded">Solo grabado</option>
        </select>
      </div>
      <div>
        <label className="label">Número de mensualidades</label>
        <input type="number" min={1} name="installments_total" defaultValue={course?.installments_total ?? 1} className="input" />
        <p className="mt-1 text-xs text-black/50">Al pagarlas todas, el alumno conserva acceso de por vida.</p>
      </div>
      <div>
        <label className="label">Inicio</label>
        <input type="date" name="starts_on" defaultValue={course?.starts_on ?? ""} className="input" />
      </div>
      <div>
        <label className="label">Fin</label>
        <input type="date" name="ends_on" defaultValue={course?.ends_on ?? ""} className="input" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Descripción corta</label>
        <input name="short_description" defaultValue={course?.short_description ?? ""} className="input" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Descripción completa</label>
        <textarea name="description" rows={4} defaultValue={course?.description ?? ""} className="input" />
      </div>
      <fieldset className="grid gap-3 rounded-lg border border-black/10 p-3 sm:col-span-2 sm:grid-cols-3">
        <legend className="px-1 text-xs text-black/60">Venta en línea (dentro de la plataforma)</legend>
        <div>
          <label className="label">Precio mensualidad</label>
          <input type="number" step="0.01" min={0} name="price_monthly" defaultValue={course?.price_monthly ?? ""} className="input" placeholder="vacío = no se vende así" />
        </div>
        <div>
          <label className="label">Precio curso completo</label>
          <input type="number" step="0.01" min={0} name="price_full" defaultValue={course?.price_full ?? ""} className="input" placeholder="vacío = no se vende así" />
        </div>
        <div>
          <label className="label">Moneda</label>
          <select name="currency" defaultValue={course?.currency ?? "MXN"} className="input">
            <option>MXN</option><option>USD</option><option>COP</option><option>EUR</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-3">
          <input type="checkbox" name="enrollment_open" defaultChecked={course?.enrollment_open ?? false} />
          Inscripciones abiertas (aparece en la página pública de inscripción)
        </label>
        <div className="sm:col-span-3">
          <label className="label">Enlace externo para pagar (opcional)</label>
          <input name="renew_url" type="url" defaultValue={course?.renew_url ?? ""} className="input" placeholder="Solo si quieres usar otro enlace, p. ej. Hotmart" />
          <p className="mt-1 text-xs text-black/50">Si lo dejas vacío, al alumno con acceso vencido se le muestra la página de pago de la plataforma.</p>
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <label className="label">Imagen de portada (URL)</label>
        <input name="cover_url" type="url" defaultValue={course?.cover_url ?? ""} className="input" />
      </div>
      <div>
        <label className="label">Dirección (slug)</label>
        <input name="slug" defaultValue={course?.slug ?? ""} className="input" placeholder="se genera del nombre" />
      </div>
      <div>
        <label className="label">ID de producto Hotmart</label>
        <input name="hotmart_product_id" defaultValue={course?.hotmart_product_id ?? ""} className="input" placeholder="Para recibir los pagos de Hotmart" />
      </div>
    </>
  );
}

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
      <div className="sm:col-span-2">
        <label className="label">Enlace para pagar la mensualidad</label>
        <input name="renew_url" type="url" defaultValue={course?.renew_url ?? ""} className="input" placeholder="https://pay.hotmart.com/… o enlace de tu sitio" />
        <p className="mt-1 text-xs text-black/50">Se muestra al alumno cuando su acceso vence.</p>
      </div>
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
        <input name="hotmart_product_id" defaultValue={course?.hotmart_product_id ?? ""} className="input" placeholder="Fase 2" />
      </div>
    </>
  );
}

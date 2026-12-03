import type { Course } from "@/lib/types";
import type { WixPlan } from "@/lib/wix/api";

export function CourseFields({ course, wixPlans }: { course?: Course; wixPlans: WixPlan[] | null }) {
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
      <fieldset className="grid gap-3 rounded-lg border border-black/10 p-3 sm:col-span-2">
        <legend className="px-1 text-xs text-black/60">Pagos en erikarias.com (Wix · Planes de precios)</legend>
        <WixPlanPicker selected={course?.wix_plan_ids ?? []} plans={wixPlans} />
        <div>
          <label className="label">Enlace para pagar / renovar</label>
          <input name="renew_url" type="url" defaultValue={course?.renew_url ?? ""} className="input" placeholder="https://www.erikarias.com/..." />
          <p className="mt-1 text-xs text-black/50">Página del plan en tu sitio. Se le muestra al alumno cuando su acceso vence.</p>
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

function WixPlanPicker({ selected, plans }: { selected: string[]; plans: WixPlan[] | null }) {
  if (!plans) {
    return (
      <div>
        <label className="label">IDs de planes de Wix que dan acceso (uno por línea)</label>
        <textarea name="wix_plan_ids_text" rows={2} defaultValue={selected.join("\n")} className="input font-mono text-xs" />
        <p className="mt-1 text-xs text-black/50">Cuando configures la API key de Wix en Netlify, aquí aparecerá la lista de tus planes para marcarlos.</p>
      </div>
    );
  }
  const known = new Set(plans.map((p) => p.id));
  const extra = selected.filter((id) => !known.has(id));
  return (
    <div>
      <span className="label">Planes de Wix que dan acceso a este curso</span>
      <p className="mb-2 text-xs text-black/50">
        Quien compre o pague uno de estos planes entra solo a la academia. Si el plan se cobra cada mes, cada cobro cuenta como una mensualidad.
      </p>
      <div className="grid gap-1 sm:grid-cols-2">
        {plans.map((p) => (
          <label key={p.id} className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="wix_plan_ids" value={p.id} defaultChecked={selected.includes(p.id)} className="mt-1" />
            <span>
              {p.name}
              {p.visibility && p.visibility !== "PUBLIC" && <span className="text-xs text-black/40"> · oculto</span>}
            </span>
          </label>
        ))}
        {extra.map((id) => (
          <label key={id} className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="wix_plan_ids" value={id} defaultChecked className="mt-1" />
            <span className="font-mono text-xs">{id} <span className="text-black/40">(ya no existe en Wix)</span></span>
          </label>
        ))}
      </div>
    </div>
  );
}

import { toDateTimeInput } from "@/lib/format";
import type { Course } from "@/lib/types";
import type { WixPlan } from "@/lib/wix/api";

export function CourseFields({
  course,
  wixPlans,
  allCourses = [],
  includedIds = [],
}: {
  course?: Course;
  wixPlans: WixPlan[] | null;
  allCourses?: Pick<Course, "id" | "title" | "modality">[];
  includedIds?: string[];
}) {
  const includable = allCourses.filter((c) => c.id !== course?.id && c.modality !== "membership" && c.modality !== "in_person");
  return (
    <>
      <div className="sm:col-span-2">
        <label className="label">Nombre del curso o evento *</label>
        <input name="title" required defaultValue={course?.title} className="input" />
      </div>
      <div>
        <label className="label">Tipo</label>
        <select name="modality" defaultValue={course?.modality ?? "live"} className="input">
          <option value="live">En línea · en vivo por Zoom (taller, curso, diplomado)</option>
          <option value="recorded">En línea · solo grabado (a su ritmo)</option>
          <option value="in_person">Presencial</option>
          <option value="membership">Membresía (cobro mensual sin fin)</option>
        </select>
        <p className="mt-1 text-xs text-black/50">
          En línea: al pagar entra a la academia. Presencial: recibe por correo el lugar y las indicaciones. Membresía: vale mientras siga pagando
          (nunca se vuelve de por vida).
        </p>
      </div>
      <div>
        <label className="label">Número de mensualidades</label>
        <input type="number" min={1} name="installments_total" defaultValue={course?.installments_total ?? 1} className="input" />
        <p className="mt-1 text-xs text-black/50">1 para eventos de un solo pago. Al pagarlas todas, el acceso queda de por vida. (No aplica a membresías.)</p>
      </div>
      <div>
        <label className="label">Inicio (fecha y hora)</label>
        <input type="datetime-local" name="event_starts_at" defaultValue={toDateTimeInput(course?.event_starts_at) || (course?.starts_on ? `${course.starts_on}T00:00` : "")} className="input" />
      </div>
      <div>
        <label className="label">Fin (fecha y hora)</label>
        <input type="datetime-local" name="event_ends_at" defaultValue={toDateTimeInput(course?.event_ends_at) || (course?.ends_on ? `${course.ends_on}T00:00` : "")} className="input" />
      </div>
      <div>
        <label className="label">Ciudad (presencial)</label>
        <input name="city" defaultValue={course?.city ?? ""} className="input" placeholder="p. ej. Guadalajara, Jal." />
        <p className="mt-1 text-xs text-black/50">Se ve en la página de venta. La dirección exacta solo la ven quienes pagan.</p>
      </div>
      <div>
        <label className="label">Cupo</label>
        <input type="number" min={1} name="capacity" defaultValue={course?.capacity ?? ""} className="input" placeholder="vacío = sin límite" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Frase corta (se ve en el catálogo y en la página de venta)</label>
        <input name="short_description" defaultValue={course?.short_description ?? ""} className="input" />
        <p className="mt-1 text-xs text-black/50">Las imágenes, textos y testimonios de la página de venta se arman en la pestaña “Página de venta”.</p>
      </div>
      <fieldset className="grid gap-3 rounded-lg border border-black/10 p-3 sm:col-span-2 sm:grid-cols-3">
        <legend className="px-1 text-xs text-black/60">Venta en esta plataforma</legend>
        <div>
          <label className="label">Precio completo / boleto / anual</label>
          <input type="number" step="0.01" min={0} name="price_full" defaultValue={course?.price_full ?? ""} className="input" placeholder="vacío = no se vende así" />
        </div>
        <div>
          <label className="label">Precio mensualidad</label>
          <input type="number" step="0.01" min={0} name="price_monthly" defaultValue={course?.price_monthly ?? ""} className="input" placeholder="vacío = no se vende así" />
        </div>
        <div>
          <label className="label">Moneda</label>
          <select name="currency" defaultValue={course?.currency ?? "MXN"} className="input">
            <option>MXN</option><option>USD</option><option>COP</option><option>EUR</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-3">
          <input type="checkbox" name="enrollment_open" defaultChecked={course?.enrollment_open ?? false} />
          A la venta (aparece en la página pública de inscripciones)
        </label>
        <p className="text-xs text-black/50 sm:col-span-3">
          En una membresía, el &quot;precio completo&quot; es un pago anual: da 12 meses de acceso (no de por vida).
        </p>
        <div className="sm:col-span-3">
          <label className="label">Enlace externo para pagar o renovar (opcional)</label>
          <input name="renew_url" type="url" defaultValue={course?.renew_url ?? ""} className="input" placeholder="Solo si se vende en otro lado, p. ej. un plan de erikarias.com o Hotmart" />
          <p className="mt-1 text-xs text-black/50">Vacío = se usa la página de venta de esta plataforma.</p>
        </div>
      </fieldset>
      <label className="flex items-start gap-2 rounded-lg border border-brand/20 bg-brand-soft p-3 text-sm sm:col-span-2">
        <input type="checkbox" name="includes_clone" defaultChecked={course?.includes_clone ?? false} className="mt-1" />
        <span>
          <strong>Incluye el clon de Erik</strong> — mientras su acceso esté vigente, puede consultar al clon sin límite.
          <span className="block text-xs text-black/50">Márcalo en la membresía del clon y en los cursos que quieras que lo incluyan.</span>
        </span>
      </label>
      <fieldset className="grid gap-2 rounded-lg border border-black/10 p-3 sm:col-span-2">
        <legend className="px-1 text-xs text-black/60">Solo si es membresía: qué incluye</legend>
        <p className="text-xs text-black/50">
          Una membresía puede incluir: <strong>sus propios videos</strong> (se agregan como clases en esta misma página, después de guardar),{" "}
          <strong>cursos completos</strong> (márcalos aquí) y <strong>el clon de Erik</strong> (casilla de arriba). Quien tenga la membresía
          vigente entra a todo lo incluido; si deja de pagar, pierde el acceso.
        </p>
        {includable.length ? (
          <div className="grid gap-1 sm:grid-cols-2">
            {includable.map((c) => (
              <label key={c.id} className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="membership_items" value={c.id} defaultChecked={includedIds.includes(c.id)} className="mt-1" />
                <span>{c.title}</span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-sm text-black/50">Aún no hay cursos en línea para incluir.</p>
        )}
      </fieldset>
      <div className="sm:col-span-2">
        <label className="label">Dirección de la página (se genera sola del nombre)</label>
        <input name="slug" defaultValue={course?.slug ?? ""} className="input" placeholder="p. ej. diplomado-biodescodificacion" />
        <p className="mt-1 text-xs text-black/50">La página de venta queda en /inscripcion/<strong>{course?.slug || "esta-direccion"}</strong>.</p>
      </div>
      <details className="rounded-lg border border-black/10 p-3 sm:col-span-2">
        <summary className="text-sm text-black/70">Ventas fuera de esta plataforma (Wix, Hotmart) · opcional</summary>
        <div className="mt-3 grid gap-3">
          <WixPlanPicker selected={course?.wix_plan_ids ?? []} plans={wixPlans} />
          <div>
            <label className="label">ID de producto Hotmart</label>
            <input name="hotmart_product_id" defaultValue={course?.hotmart_product_id ?? ""} className="input" placeholder="Si también se vende en Hotmart" />
          </div>
        </div>
      </details>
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

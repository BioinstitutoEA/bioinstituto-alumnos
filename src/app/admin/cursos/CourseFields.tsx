import { ImageField } from "@/components/BlocksEditor";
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
      <fieldset className="space-y-4 rounded-lg border border-black/10 p-3 sm:col-span-2">
        <legend className="px-1 text-xs text-black/60">Portada y reseña (se ven en la página de pago y en el catálogo)</legend>
        <div>
          <label className="label">Imagen de portada (horizontal 16:9)</label>
          <ImageField name="cover_url" initial={course?.cover_url ?? null} aspect="video" />
          <p className="mt-1 text-xs text-black/50">Medida recomendada: 1920 × 1080 o 1280 × 720 px (JPG o PNG, máximo 10 MB). Si no pones una, se usa un fondo con tus colores.</p>
        </div>
        <div>
          <label className="label">Frase corta</label>
          <input name="short_description" defaultValue={course?.short_description ?? ""} className="input" maxLength={200} placeholder="p. ej. Descubre el origen emocional de tus síntomas" />
        </div>
        <div>
          <label className="label">Reseña del curso</label>
          <textarea
            name="description"
            rows={7}
            defaultValue={course?.description ?? ""}
            className="input"
            placeholder={"De qué trata, a quién va dirigido, qué incluye, fechas y horarios…\n\n- Puedes hacer viñetas con un guion\n**Negritas** con dos asteriscos"}
          />
          <p className="mt-1 text-xs text-black/50">Formato: línea en blanco = párrafo nuevo · <code>- </code> viñeta · <code>**negritas**</code> · <code>## Subtítulo</code>.</p>
        </div>
        <div>
          <span className="label">Imágenes adicionales (opcionales, cuadradas)</span>
          <p className="mb-2 text-xs text-black/50">
            Para un cupón, una promoción u otra información. Medida recomendada: 1080 × 1080 px. Solo aparecen las que subas.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {[0, 1].map((i) => (
              <div key={i} className="space-y-2 rounded-lg bg-black/[0.02] p-3">
                <div className="text-xs font-medium text-black/60">Imagen {i + 1}</div>
                <ImageField name={`extra_image_${i}`} initial={course?.extra_images?.[i]?.url ?? null} aspect="square" />
                <input
                  name={`extra_caption_${i}`}
                  defaultValue={course?.extra_images?.[i]?.caption ?? ""}
                  className="input"
                  maxLength={200}
                  placeholder="Texto debajo de la imagen (opcional)"
                />
              </div>
            ))}
          </div>
        </div>
      </fieldset>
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
          <select name="currency" defaultValue={course?.currency ?? "USD"} className="input">
            <option>USD</option><option>MXN</option><option>EUR</option><option>COP</option><option>PEN</option>
          </select>
          <p className="mt-1 text-xs text-black/50">En dólares, la página de pago ofrece también pagar en pesos mexicanos y en euros (se calculan solos con el tipo de cambio).</p>
        </div>
        <details className="rounded-lg bg-black/[0.02] p-3 sm:col-span-3" open={!!(course?.price_full_mxn || course?.price_monthly_mxn)}>
          <summary className="cursor-pointer text-sm font-medium">Precio en pesos: automático (opcional: fijarlo a mano)</summary>
          {!!(course?.price_full_mxn || course?.price_monthly_mxn) && <input type="hidden" name="mxn_prev" value="1" />}
          <p className="mt-2 text-xs text-black/60">
            Si el curso está en dólares, el precio en pesos se calcula solo con el tipo de cambio de <b>Admin → Pagos → Cobro en pesos</b>.
            Escribe un precio aquí solo si quieres un monto fijo en pesos para este curso. Vacío = automático.
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Precio completo en pesos (MXN)</label>
              <input type="number" step="0.01" min={0} name="price_full_mxn" defaultValue={course?.price_full_mxn ?? ""} className="input" placeholder="automático" />
            </div>
            <div>
              <label className="label">Mensualidad en pesos (MXN)</label>
              <input type="number" step="0.01" min={0} name="price_monthly_mxn" defaultValue={course?.price_monthly_mxn ?? ""} className="input" placeholder="automático" />
            </div>
          </div>
        </details>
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
            <input name="hotmart_product_id" defaultValue={course?.hotmart_product_id ?? ""} className="input" inputMode="numeric" placeholder="p. ej. 4567890 (si también se vende en Hotmart)" />
            <p className="mt-1 text-xs text-black/50">
              Cada venta aprobada de ese producto inscribe sola a la persona como pagada, con el nombre y correo de Hotmart.
              Si no tiene cuenta, se le crea con <strong>usuario y contraseña = su correo</strong> y se le envían sus datos;
              si ya tiene, solo se le agrega este curso. El número está en Hotmart → Productos → (tu producto), junto al nombre.
            </p>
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

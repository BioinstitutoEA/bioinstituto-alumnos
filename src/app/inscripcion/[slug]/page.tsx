import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { getSession } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { enabledProviders, PROVIDER_LABEL } from "@/lib/payments/config";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Course } from "@/lib/types";
import { cloneOpen } from "@/lib/clone/access";
import { startCheckout } from "../actions";

export const dynamic = "force-dynamic";

async function getCourse(slug: string) {
  const { data } = await createAdminClient()
    .from("courses")
    .select("*")
    .eq("slug", slug)
    .eq("published", true)
    .eq("enrollment_open", true)
    .maybeSingle<Course>();
  return data;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const course = await getCourse((await params).slug);
  return { title: course ? `Inscripción · ${course.title}` : "Inscripción" };
}

export default async function EnrollPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ cancelado?: string }>;
}) {
  const { slug } = await params;
  const { cancelado } = await searchParams;
  const course = await getCourse(slug);
  if (!course || (!course.price_monthly && !course.price_full)) notFound();
  const { profile } = await getSession();
  const providers = enabledProviders();
  const { data: taken } = await createAdminClient().rpc("seats_taken", { p_course: course.id });
  const left = course.capacity ? Math.max(0, course.capacity - (taken ?? 0)) : null;
  const inPerson = course.modality === "in_person";
  const membership = course.modality === "membership";
  const clone = course.includes_clone && (await cloneOpen());
  const [{ data: items }, { count: videoCount }] = membership
    ? await Promise.all([
        createAdminClient().from("membership_items").select("course:courses(title, modality)").eq("membership_id", course.id),
        createAdminClient().from("lessons").select("id", { count: "exact", head: true }).eq("course_id", course.id).eq("published", true),
      ])
    : [{ data: null }, { count: 0 }];
  const includedCourses = ((items ?? []) as unknown as { course: { title: string } | null }[]).map((i) => i.course?.title).filter(Boolean) as string[];

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_420px]">
      <section className="space-y-4">
        <div
          className="h-48 rounded-xl bg-gradient-to-br from-brand to-accent bg-cover bg-center"
          style={course.cover_url ? { backgroundImage: `url(${course.cover_url})` } : undefined}
        />
        <h1 className="h1">{course.title}</h1>
        {course.short_description && <p className="text-lg text-black/70">{course.short_description}</p>}
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-black/60">
          <li>
            {inPerson
              ? `Presencial${course.city ? ` en ${course.city}` : ""}`
              : membership
                ? "Membresía: se renueva cada mes, cancela cuando quieras"
                : course.modality === "live"
                  ? "En línea: en vivo por Zoom + grabaciones"
                  : "En línea: curso grabado"}
          </li>
          {course.event_starts_at ? (
            <li>
              {fmtDate(course.event_starts_at, true)}
              {course.event_ends_at && ` a ${fmtDate(course.event_ends_at, true)}`}
            </li>
          ) : (
            <>
              {course.starts_on && <li>Inicia: {fmtDate(course.starts_on)}</li>}
              {course.ends_on && <li>Termina: {fmtDate(course.ends_on)}</li>}
            </>
          )}
          {left !== null && left > 0 && left <= 10 && <li className="font-medium text-amber-700">¡Quedan {left} lugares!</li>}
          {!membership && course.installments_total > 1 && <li>{course.installments_total} mensualidades</li>}
          {clone && <li className="font-medium text-brand">Incluye consultas ilimitadas con el clon de Erik</li>}
        </ul>
        {course.description && <p className="whitespace-pre-line text-black/70">{course.description}</p>}
        {membership && (includedCourses.length > 0 || (videoCount ?? 0) > 0 || clone) && (
          <div className="rounded-lg border border-brand/20 bg-brand-soft p-4">
            <h2 className="mb-2 font-semibold text-brand">Tu membresía incluye</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-black/70">
              {clone && <li>Consultas ilimitadas con el clon de Erik (inteligencia artificial)</li>}
              {(videoCount ?? 0) > 0 && <li>{videoCount} videos exclusivos para miembros</li>}
              {includedCourses.map((t) => (
                <li key={t}>Curso: {t}</li>
              ))}
            </ul>
          </div>
        )}
        {inPerson && (
          <p className="rounded-lg bg-brand-soft p-3 text-sm text-black/70">
            Al confirmar tu pago recibes por correo tu folio, la dirección exacta, el mapa y las indicaciones. También quedan en tu cuenta.
          </p>
        )}
      </section>

      <aside className="card h-fit space-y-4 lg:sticky lg:top-4">
        <h2 className="h2">{inPerson ? "Reserva tu lugar" : membership ? "Hazte miembro" : "Inscríbete"}</h2>
        {cancelado && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">El pago no se completó. Puedes intentarlo de nuevo.</p>}
        {left === 0 ? (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-900">Cupo lleno. Escríbenos si quieres estar en lista de espera.</p>
        ) : providers.length === 0 ? (
          <p className="text-sm text-black/60">Los pagos en línea aún no están configurados.</p>
        ) : (
          <ActionForm action={startCheckout.bind(null, course.id)} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="label">Forma de inscripción</legend>
              {course.price_monthly && (
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-black/10 p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                  <input type="radio" name="kind" value="monthly" defaultChecked className="mt-1" />
                  <span>
                    <span className="block font-medium">{money(course.price_monthly, course.currency)} al mes</span>
                    <span className="block text-xs text-black/60">
                      {membership
                        ? "Se cobra automáticamente cada mes. Puedes cancelar cuando quieras desde Mi cuenta y conservas el acceso hasta el fin del mes pagado."
                        : `Se cobra automáticamente cada mes${course.installments_total > 1 ? ` (${course.installments_total} pagos)` : ""}. Si un pago no se realiza, el acceso se suspende hasta pagar.`}
                    </span>
                  </span>
                </label>
              )}
              {course.price_full && (
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-black/10 p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                  <input type="radio" name="kind" value="full" defaultChecked={!course.price_monthly} className="mt-1" />
                  <span>
                    <span className="block font-medium">{money(course.price_full, course.currency)} {inPerson ? "" : membership ? "por un año" : "pago único"}</span>
                    <span className="block text-xs text-black/60">
                      {inPerson
                        ? "Boleto de acceso al evento."
                        : membership
                          ? "Un solo pago por 12 meses de membresía. No se renueva solo."
                          : "Curso completo con acceso de por vida a las grabaciones."}
                    </span>
                  </span>
                </label>
              )}
            </fieldset>
            <div>
              <label className="label" htmlFor="full_name">Nombre completo</label>
              <input className="input" id="full_name" name="full_name" defaultValue={profile?.full_name ?? ""} required />
            </div>
            <div>
              <label className="label" htmlFor="email">Correo (aquí recibirás tu {inPerson ? "boleto" : "acceso"})</label>
              <input className="input" id="email" name="email" type="email" defaultValue={profile?.email ?? ""} required />
            </div>
            <div>
              <label className="label" htmlFor="phone">WhatsApp</label>
              <input className="input" id="phone" name="phone" defaultValue={profile?.phone ?? ""} />
            </div>
            <fieldset className="space-y-2">
              <legend className="label">Pagar con</legend>
              {providers.map((p, i) => (
                <label key={p} className="flex cursor-pointer items-center gap-3 rounded-lg border border-black/10 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                  <input type="radio" name="provider" value={p} defaultChecked={i === 0} />
                  {PROVIDER_LABEL[p]}
                </label>
              ))}
            </fieldset>
            <label className="flex items-start gap-2 text-xs text-black/70">
              <input type="checkbox" name="accept" required className="mt-0.5" />
              <span>
                Acepto los <a href="/legal/terminos" target="_blank" className="link">términos y condiciones</a>, el{" "}
                <a href="/legal/privacidad" target="_blank" className="link">aviso de privacidad</a> y la{" "}
                <a href="/legal/reembolsos" target="_blank" className="link">política de reembolsos</a>.
              </span>
            </label>
            <button className="btn-primary w-full py-3 text-base">Continuar al pago</button>
          </ActionForm>
        )}
      </aside>
    </div>
  );
}

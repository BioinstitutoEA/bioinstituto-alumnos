import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { getSession } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { enabledProviders, PROVIDER_LABEL, providerTakesCurrency } from "@/lib/payments/config";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Course } from "@/lib/types";
import { cloneOpen } from "@/lib/clone/access";
import { BlocksView } from "@/components/BlocksView";
import { RichText } from "@/components/RichText";
import { startCheckout } from "../actions";
import { CheckoutOptions } from "./CheckoutOptions";
import { PhoneInput } from "@/components/PhoneInput";

export const dynamic = "force-dynamic";

const EURO_COUNTRIES = new Set([
  "AT", "BE", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES", "AD", "MC", "SM", "VA", "ME", "XK",
]);

/** País del visitante según Netlify (encabezado x-nf-geo / x-country); null si no se sabe. */
async function visitorCountry() {
  try {
    const h = await headers();
    const geo = h.get("x-nf-geo");
    if (geo) {
      const parsed = JSON.parse(Buffer.from(geo, "base64").toString("utf8")) as { country?: { code?: string } };
      if (parsed.country?.code) return parsed.country.code.toUpperCase();
    }
    return h.get("x-country")?.toUpperCase() ?? null;
  } catch {
    return null;
  }
}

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
  searchParams: Promise<{ cancelado?: string; cupon?: string }>;
}) {
  const { slug } = await params;
  const { cancelado, cupon } = await searchParams;
  const course = await getCourse(slug);
  if (!course || (!course.price_monthly && !course.price_full)) notFound();
  const { profile } = await getSession();
  // Monedas para pagar: la principal del curso + pesos / euros convertidos con el tipo de cambio.
  const { allAltPrices } = await import("@/lib/payments/fx");
  const alts = await allAltPrices(course).catch(() => []);
  const currencyOptions = [
    { currency: course.currency.toUpperCase(), monthly: course.price_monthly, full: course.price_full },
    ...alts.map((a) => ({ currency: a.currency, monthly: a.monthly, full: a.full })),
  ];
  // Mercado Pago solo cobra en la moneda de su cuenta (en México: MXN).
  const mpOk: Record<string, boolean> = {};
  if (enabledProviders().includes("mercadopago")) {
    const { mpSupportsCurrency } = await import("@/lib/payments/mercadopago");
    for (const o of currencyOptions) mpOk[o.currency] = await mpSupportsCurrency(o.currency);
  }
  const providerOptions = enabledProviders()
    .map((p) => ({
      id: p,
      label: PROVIDER_LABEL[p],
      currencies: currencyOptions.map((o) => o.currency).filter((c) => providerTakesCurrency(p, c) && (p !== "mercadopago" || mpOk[c])),
    }))
    .filter((p) => p.currencies.length > 0);
  const providers = providerOptions.map((p) => p.id);
  // Se propone la moneda del país del visitante: México → pesos; zona euro → euros; Colombia → COP; Perú → soles.
  const country = await visitorCountry();
  const byCountry: Record<string, string> = { MX: "MXN", CO: "COP", PE: "PEN" };
  const suggested = country ? (byCountry[country] ?? (EURO_COUNTRIES.has(country) ? "EUR" : null)) : null;
  const defaultCurrency = currencyOptions.some((o) => o.currency === suggested) ? suggested! : currencyOptions[0].currency;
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

  const extras = (course.extra_images ?? []).filter((x) => x?.url).slice(0, 2);
  const canBuy = left !== 0 && providers.length > 0;
  const fromPrice = course.price_monthly
    ? `${money(course.price_monthly, course.currency)} al mes`
    : course.price_full
      ? money(course.price_full, course.currency)
      : null;

  return (
    <div className="grid grid-cols-1 gap-8 pb-24 lg:grid-cols-[minmax(0,1fr)_400px] lg:pb-0">
      <section className="min-w-0 space-y-5">
        {course.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={course.cover_url} alt="" className="aspect-video w-full rounded-2xl object-cover shadow-sm" />
        ) : (
          <div className="aspect-[16/5] w-full rounded-2xl bg-gradient-to-br from-brand-dark via-brand to-accent" />
        )}
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">{course.title}</h1>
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
          {clone && <li className="font-medium text-brand">Incluye consultas ilimitadas en Pregúntale a Erik (Clon IA de Erik Arias)</li>}
        </ul>
        {course.description && <RichText text={course.description} className="pt-1 text-black/75" />}
        {extras.length > 0 && (
          <div className={`grid gap-4 ${extras.length > 1 ? "sm:grid-cols-2" : "max-w-sm"}`}>
            {extras.map((img, i) => (
              <figure key={i} className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.caption ?? ""} className="aspect-square w-full rounded-2xl object-cover shadow-sm" />
                {img.caption && <figcaption className="text-center text-sm text-black/70">{img.caption}</figcaption>}
              </figure>
            ))}
          </div>
        )}
        {course.sales_blocks?.length ? <BlocksView blocks={course.sales_blocks} className="pt-2" /> : null}
        {membership && (includedCourses.length > 0 || (videoCount ?? 0) > 0 || clone) && (
          <div className="rounded-lg border border-brand/20 bg-brand-soft p-4">
            <h2 className="mb-2 font-semibold text-brand">Tu membresía incluye</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-black/70">
              {clone && <li>Consultas ilimitadas en Pregúntale a Erik (Clon IA de Erik Arias)</li>}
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

      <aside id="pagar" className="card h-fit min-w-0 scroll-mt-4 space-y-4 lg:sticky lg:top-4">
        <h2 className="h2">{inPerson ? "Reserva tu lugar" : membership ? "Hazte miembro" : "Inscríbete"}</h2>
        {cancelado && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">El pago no se completó. Puedes intentarlo de nuevo.</p>}
        {left === 0 ? (
          <p className="rounded-lg bg-red-50 p-3 text-sm text-red-900">Cupo lleno. Escríbenos si quieres estar en lista de espera.</p>
        ) : providers.length === 0 ? (
          <p className="text-sm text-black/60">Los pagos en línea aún no están configurados.</p>
        ) : (
          <ActionForm action={startCheckout.bind(null, course.id)} className="space-y-4">
            <CheckoutOptions
              courseId={course.id}
              currencies={currencyOptions}
              defaultCurrency={defaultCurrency}
              providers={providerOptions}
              installmentsTotal={course.installments_total}
              inPerson={inPerson}
              membership={membership}
              initialCode={cupon?.slice(0, 30)}
              submitLabel="Continuar al pago"
              terms={
                <label className="flex items-start gap-2 text-xs text-black/70">
                  <input type="checkbox" name="accept" required className="mt-0.5" />
                  <span>
                    Acepto los <a href="/legal/terminos" target="_blank" className="link">términos y condiciones</a>, el{" "}
                    <a href="/legal/privacidad" target="_blank" className="link">aviso de privacidad</a> y la{" "}
                    <a href="/legal/reembolsos" target="_blank" className="link">política de reembolsos</a>.
                  </span>
                </label>
              }
            >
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
                <PhoneInput id="phone" defaultValue={profile?.phone} defaultCountry={country} />
              </div>
            </CheckoutOptions>
          </ActionForm>
        )}
      </aside>

      {canBuy && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-black/10 bg-white/95 px-4 py-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <div className="min-w-0 text-sm">
              <div className="truncate font-semibold">{course.title}</div>
              {fromPrice && <div className="text-black/60">{course.price_monthly && course.price_full ? `Desde ${fromPrice}` : fromPrice}</div>}
            </div>
            <a href="#pagar" className="btn-primary shrink-0 px-5 py-3">
              {inPerson ? "Reservar" : membership ? "Unirme" : "Inscribirme"}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

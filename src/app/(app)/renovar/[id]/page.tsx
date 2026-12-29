import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { renewHref, renewState } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { fmtDate, money, TIMEZONE } from "@/lib/format";
import { enabledProviders, PROVIDER_LABEL, providerTakesCurrency, type PayProvider } from "@/lib/payments/config";
import { renewalQuote } from "@/lib/payments/renewal";
import type { Course, Enrollment } from "@/lib/types";
import { startRenewal } from "../actions";

export const metadata = { title: "Pagar mensualidad" };
export const dynamic = "force-dynamic";

const dayOfMonth = (d: Date) => new Intl.DateTimeFormat("es-MX", { day: "numeric", timeZone: TIMEZONE }).format(d);

export default async function RenewPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cancelado?: string }> }) {
  const { id } = await params;
  const { cancelado } = await searchParams;
  const { supabase, profile } = await requireUser();
  const { data } = await supabase
    .from("enrollments")
    .select("*, enrollment_active, course:courses(*)")
    .eq("id", id)
    .eq("user_id", profile.id)
    .maybeSingle();
  const row = data as (Enrollment & { course: Course }) | null;

  if (!row) {
    return (
      <div className="card mx-auto max-w-lg text-center">
        <h1 className="h2">No encontramos esta inscripción</h1>
        <Link href="/" className="btn-primary mt-4">Volver a mis cursos</Link>
      </div>
    );
  }
  const course = row.course;
  const state = renewState(row);
  if (!state) {
    return (
      <div className="card mx-auto max-w-lg space-y-3 text-center">
        <h1 className="h2">{course.title}</h1>
        <p className="text-sm text-black/70">
          {row.enrollment_active ? "Tu acceso está al corriente. No tienes mensualidades pendientes." : "Para reactivar este acceso escríbenos y te ayudamos."}
        </p>
        <Link href="/" className="btn-primary">Volver a mis cursos</Link>
      </div>
    );
  }

  const quote = await renewalQuote(row, course);
  const external = renewHref(course);
  if (!quote) {
    return (
      <div className="card mx-auto max-w-lg space-y-3 text-center">
        <h1 className="h2">{course.title}</h1>
        <p className="text-sm text-black/70">No pudimos calcular tu mensualidad en línea. Escríbenos y te ayudamos a reactivar tu acceso.</p>
        {external && <a href={external} className="btn-primary">Pagar mensualidad</a>}
      </div>
    );
  }

  let providers = enabledProviders().filter((p) => providerTakesCurrency(p, quote.currency));
  if (providers.includes("mercadopago")) {
    const { mpSupportsCurrency } = await import("@/lib/payments/mercadopago");
    if (!(await mpSupportsCurrency(quote.currency))) providers = providers.filter((p) => p !== "mercadopago");
  }
  const day = dayOfMonth(quote.until);
  const hint: Record<PayProvider, string> = {
    stripe: quote.completes
      ? "Tarjeta, Apple Pay o Google Pay."
      : `Tarjeta, Apple Pay o Google Pay. Las siguientes mensualidades se cobran solas el día ${day} de cada mes.`,
    mercadopago: quote.completes ? "Pago único." : "Pago único de lo vencido. La siguiente mensualidad la pagas aquí mismo.",
    paypal: quote.completes ? "Pago único." : "Pago único de lo vencido. La siguiente mensualidad la pagas aquí mismo.",
  };

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <Link href="/" className="text-sm text-black/50 hover:text-black">← Mis cursos</Link>
      <section className={`card space-y-4 ${quote.overdue ? "border-red-200" : "border-amber-200"}`}>
        <div>
          <div className={`text-xs font-semibold uppercase tracking-wide ${quote.overdue ? "text-red-700" : "text-amber-700"}`}>
            {quote.overdue ? "Mensualidad vencida" : "Tu mensualidad vence pronto"}
          </div>
          <h1 className="h2 mt-1">{course.title}</h1>
          {quote.dueDate && (
            <p className="mt-1 text-sm text-black/70">
              {quote.overdue ? "Venció el " : "Vence el "}<strong>{fmtDate(quote.dueDate.toISOString())}</strong>.
              {quote.overdue && " Mientras no se pague, el acceso está suspendido."}
            </p>
          )}
        </div>

        <div className="rounded-xl bg-black/[0.03] p-4 text-sm">
          <div className="flex justify-between gap-3">
            <span>{quote.months === 1 ? "1 mensualidad" : `${quote.months} mensualidades`} × {money(quote.monthly, quote.currency)}</span>
            <strong>{money(quote.total, quote.currency)}</strong>
          </div>
          <p className="mt-2 text-black/60">
            {quote.completes ? (
              <>Con este pago completas tus mensualidades: <strong>tu acceso queda de por vida</strong>.</>
            ) : (
              <>
                Al pagar, tu acceso queda activo hasta el <strong>{fmtDate(quote.until.toISOString())}</strong>. Tu día de pago sigue siendo el{" "}
                <strong>{day} de cada mes</strong>, como al inicio.
              </>
            )}
          </p>
          {quote.months > 1 && !quote.completes && (
            <p className="mt-2 text-xs text-black/50">Incluye los meses que quedaron sin pagar desde el vencimiento.</p>
          )}
        </div>

        {cancelado && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">No se completó el pago. Puedes intentarlo de nuevo.</p>}

        {providers.length === 0 ? (
          <p className="text-sm text-black/70">El pago en línea no está disponible en este momento. Escríbenos y te ayudamos.</p>
        ) : (
          <ActionForm action={startRenewal.bind(null, row.id)} className="space-y-3">
            <fieldset className="space-y-2">
              <legend className="label">Pagar con</legend>
              {providers.map((p, i) => (
                <label key={p} className="flex cursor-pointer items-start gap-3 rounded-lg border border-black/10 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                  <input type="radio" name="provider" value={p} defaultChecked={i === 0} className="mt-1" />
                  <span>
                    <span className="font-medium">{PROVIDER_LABEL[p]}</span>
                    <span className="block text-xs text-black/60">{hint[p]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <button className="btn-primary w-full py-3 text-base">
              Pagar {money(quote.total, quote.currency)}
            </button>
          </ActionForm>
        )}
      </section>
    </div>
  );
}

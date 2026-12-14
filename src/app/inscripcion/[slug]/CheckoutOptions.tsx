"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { money } from "@/lib/format";
import { previewCoupon, type CouponPreview } from "../actions";

export type ProviderOption = { id: string; label: string; primary: boolean; pesos: boolean };

type Props = {
  courseId: string;
  currency: string;
  priceMonthly: number | null;
  priceFull: number | null;
  /** Precios opcionales en pesos (solo si la moneda principal no es MXN). */
  priceMonthlyMxn: number | null;
  priceFullMxn: number | null;
  defaultPesos: boolean;
  providers: ProviderOption[];
  installmentsTotal: number;
  inPerson: boolean;
  membership: boolean;
  initialCode?: string;
  /** Datos del alumno (nombre, correo, WhatsApp): van entre el cupón y la forma de pago. */
  children?: ReactNode;
};

type Applied = Extract<CouponPreview, { code: string }>;

const discounted = (amount: number, percent: number) => Math.round(amount * (100 - percent)) / 100;

const CURRENCY_NAME: Record<string, string> = { USD: "dólares (USD)", EUR: "euros (EUR)", COP: "pesos colombianos (COP)", MXN: "pesos mexicanos (MXN)" };

/** Moneda (si hay precio en pesos), formas de inscripción (mensual / completo), cupón y forma de pago. */
export function CheckoutOptions(props: Props) {
  const { courseId, installmentsTotal, inPerson, membership, initialCode, providers, children } = props;
  const hasPesos = !!(props.priceMonthlyMxn || props.priceFullMxn);
  const [pesos, setPesos] = useState(hasPesos && props.defaultPesos);
  const currency = pesos ? "MXN" : props.currency;
  const priceMonthly = pesos ? props.priceMonthlyMxn : props.priceMonthly;
  const priceFull = pesos ? props.priceFullMxn : props.priceFull;
  const shownProviders = providers.filter((p) => (pesos ? p.pesos : p.primary));

  const [kind, setKind] = useState<"monthly" | "full">(priceMonthly ? "monthly" : "full");
  const [provider, setProvider] = useState(shownProviders[0]?.id ?? "");
  // Al cambiar de moneda: conservar la forma de inscripción y el medio de pago si siguen disponibles.
  const kindNow: "monthly" | "full" = kind === "monthly" ? (priceMonthly ? "monthly" : "full") : priceFull ? "full" : "monthly";
  const providerNow = shownProviders.some((p) => p.id === provider) ? provider : (shownProviders[0]?.id ?? "");
  const [code, setCode] = useState(initialCode ?? "");
  const [applied, setApplied] = useState<Applied | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(Boolean(initialCode));
  const [pending, start] = useTransition();

  const apply = () => {
    setError(null);
    start(async () => {
      const r = await previewCoupon(courseId, code);
      if ("error" in r) {
        setApplied(null);
        setError(r.error);
      } else {
        setApplied(r);
        setCode(r.code);
      }
    });
  };

  // Enlace con ?cupon=CODIGO: se aplica solo al abrir la página.
  const auto = useRef(false);
  useEffect(() => {
    if (initialCode && !auto.current) {
      auto.current = true;
      apply();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appliesTo = (k: "monthly" | "full") => applied && (applied.appliesTo === "all" || applied.appliesTo === k);

  const price = (amount: number, k: "monthly" | "full", suffix: string) => {
    if (!appliesTo(k)) return <span className="block font-medium">{money(amount, currency)}{suffix}</span>;
    const now = discounted(amount, applied!.percent);
    return (
      <span className="block font-medium">
        <s className="mr-1.5 font-normal text-black/40">{money(amount, currency)}</s>
        {now <= 0 ? "Gratis" : <>{money(now, currency)}{suffix}</>}
      </span>
    );
  };

  const kindWarning =
    applied && !appliesTo(kindNow)
      ? applied.appliesTo === "full"
        ? "Este cupón solo aplica al pago completo."
        : "Este cupón solo aplica al pago mensual."
      : null;

  return (
    <>
      {hasPesos && (
        <fieldset className="space-y-2">
          <legend className="label">¿En qué moneda quieres pagar?</legend>
          <input type="hidden" name="pay_currency" value={currency} />
          <div className="grid grid-cols-2 gap-2">
            {[
              { v: false, label: props.currency === "USD" ? "Dólares (USD)" : props.currency, hint: "Tarjetas extranjeras o PayPal" },
              { v: true, label: "Pesos mexicanos (MXN)", hint: "Tarjetas de México y Mercado Pago" },
            ].map((o) => (
              <label
                key={String(o.v)}
                className="flex cursor-pointer items-start gap-2 rounded-lg border border-black/10 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft"
              >
                <input type="radio" name="currency_choice" checked={pesos === o.v} onChange={() => setPesos(o.v)} className="mt-1" />
                <span>
                  <span className="block font-medium">{o.label}</span>
                  <span className="block text-xs text-black/60">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {!pesos && <p className="text-xs text-black/60">¿Pagas con tarjeta mexicana o Mercado Pago? Elige pesos: las tarjetas de México suelen rechazar cobros en {CURRENCY_NAME[props.currency] ?? props.currency}.</p>}
        </fieldset>
      )}
      <fieldset className="space-y-2">
        <legend className="label">Forma de inscripción</legend>
        {priceMonthly && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-black/10 p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
            <input type="radio" name="kind" value="monthly" checked={kindNow === "monthly"} onChange={() => setKind("monthly")} className="mt-1" />
            <span>
              {price(priceMonthly, "monthly", " al mes")}
              <span className="block text-xs text-black/60">
                {membership
                  ? "Se cobra automáticamente cada mes. Puedes cancelar cuando quieras desde Mi cuenta y conservas el acceso hasta el fin del mes pagado."
                  : `Se cobra automáticamente cada mes${installmentsTotal > 1 ? ` (${installmentsTotal} pagos)` : ""}. Si un pago no se realiza, el acceso se suspende hasta pagar.`}
              </span>
            </span>
          </label>
        )}
        {priceFull && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-black/10 p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
            <input type="radio" name="kind" value="full" checked={kindNow === "full"} onChange={() => setKind("full")} className="mt-1" />
            <span>
              {price(priceFull, "full", inPerson ? "" : membership ? " por un año" : " pago único")}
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
        {!open ? (
          <button type="button" className="link text-sm" onClick={() => setOpen(true)}>
            ¿Tienes un cupón de descuento?
          </button>
        ) : (
          <>
            <label className="label" htmlFor="coupon">Cupón de descuento</label>
            <div className="flex gap-2">
              <input
                id="coupon"
                name="coupon"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setApplied(null);
                  setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (code.trim()) apply();
                  }
                }}
                className="input flex-1 uppercase"
                placeholder="Escribe tu código"
                autoComplete="off"
                maxLength={30}
              />
              <button type="button" className="btn-secondary shrink-0" disabled={pending || !code.trim()} onClick={apply}>
                {pending ? "Revisando…" : "Aplicar"}
              </button>
            </div>
            {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
            {applied && (
              <p className="mt-1 text-sm text-emerald-700">
                Cupón {applied.code} aplicado: {applied.percent} % de descuento
                {applied.appliesTo === "full" ? " en el pago completo" : applied.appliesTo === "monthly" ? " en cada mensualidad" : ""}.
              </p>
            )}
            {kindWarning && <p className="mt-1 text-sm text-amber-700">{kindWarning}</p>}
          </>
        )}
      </div>

      {children}

      <fieldset className="space-y-2">
        <legend className="label">Pagar con</legend>
        {shownProviders.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-black/10 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
            <input type="radio" name="provider" value={p.id} checked={providerNow === p.id} onChange={() => setProvider(p.id)} />
            {p.label}
          </label>
        ))}
        {hasPesos && !pesos && providers.some((p) => p.pesos && !p.primary) && (
          <p className="text-xs text-black/60">Mercado Pago aparece al elegir pagar en pesos.</p>
        )}
      </fieldset>
    </>
  );
}

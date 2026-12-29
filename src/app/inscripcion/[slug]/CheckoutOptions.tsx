"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { money } from "@/lib/format";
import { previewCoupon, type CouponPreview } from "../actions";

export type ProviderOption = { id: string; label: string; currencies: string[] };
export type CurrencyOption = { currency: string; monthly: number | null; full: number | null };

type Props = {
  courseId: string;
  /** La primera es la moneda principal del curso; las demás, convertidas (pesos, euros). */
  currencies: CurrencyOption[];
  defaultCurrency: string;
  providers: ProviderOption[];
  installmentsTotal: number;
  inPerson: boolean;
  membership: boolean;
  initialCode?: string;
  /** Datos del alumno (nombre, correo, WhatsApp): van entre el cupón y la forma de pago. */
  children?: ReactNode;
  /** Casilla de términos: va antes del botón. */
  terms?: ReactNode;
  /** Texto del botón cuando sí hay que pagar (p. ej. "Continuar al pago"). */
  submitLabel: string;
};

type Applied = Extract<CouponPreview, { code: string }>;

const discounted = (amount: number, percent: number) => Math.round(amount * (100 - percent)) / 100;

const CURRENCY_INFO: Record<string, { label: string; hint: string }> = {
  USD: { label: "Dólares (USD)", hint: "Tarjetas de EE. UU. y otros países, o PayPal" },
  MXN: { label: "Pesos mexicanos (MXN)", hint: "Tarjetas de México y Mercado Pago" },
  EUR: { label: "Euros (EUR)", hint: "Tarjetas de Europa o PayPal" },
  COP: { label: "Pesos colombianos (COP)", hint: "Tarjetas de Colombia" },
  PEN: { label: "Soles peruanos (PEN)", hint: "Tarjetas de Perú" },
};

/** Moneda (si hay varias), formas de inscripción (mensual / completo), cupón y forma de pago. */
export function CheckoutOptions(props: Props) {
  const { courseId, currencies, installmentsTotal, inPerson, membership, initialCode, providers, children, terms, submitLabel } = props;
  const [currency, setCurrency] = useState(
    currencies.some((c) => c.currency === props.defaultCurrency) ? props.defaultCurrency : currencies[0].currency,
  );
  const option = currencies.find((c) => c.currency === currency) ?? currencies[0];
  const priceMonthly = option.monthly;
  const priceFull = option.full;
  const shownProviders = providers.filter((p) => p.currencies.includes(currency));
  const mpOnlyInPesos = currency !== "MXN" && currencies.some((c) => c.currency === "MXN") &&
    providers.some((p) => p.id === "mercadopago" && p.currencies.includes("MXN") && !p.currencies.includes(currency));
  const noPaypalHere = providers.some((p) => p.id === "paypal" && p.currencies.length > 0 && !p.currencies.includes(currency));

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

  // Cupón que deja el total en $0 (p. ej. personas que ya pagaron por aparte): registro sin pago.
  const chosenPrice = kindNow === "monthly" ? priceMonthly : priceFull;
  const free = Boolean(applied && appliesTo(kindNow) && chosenPrice && discounted(chosenPrice, applied.percent) <= 0);

  const kindWarning =
    applied && !appliesTo(kindNow)
      ? applied.appliesTo === "full"
        ? "Este cupón solo aplica al pago completo."
        : "Este cupón solo aplica al pago mensual."
      : null;

  return (
    <>
      <input type="hidden" name="pay_currency" value={currency} />
      {currencies.length > 1 && !free && (
        <fieldset className="space-y-2">
          <legend className="label">¿En qué moneda quieres pagar?</legend>
          <div className={`grid gap-2 ${currencies.length > 3 ? "grid-cols-1 sm:grid-cols-2" : currencies.length > 2 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2"}`}>
            {currencies.map((o) => (
              <label
                key={o.currency}
                className="flex cursor-pointer items-start gap-2 rounded-lg border border-black/10 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft"
              >
                <input type="radio" name="currency_choice" checked={currency === o.currency} onChange={() => setCurrency(o.currency)} className="mt-1" />
                <span>
                  <span className="block font-medium">{CURRENCY_INFO[o.currency]?.label ?? o.currency}</span>
                  {CURRENCY_INFO[o.currency]?.hint && <span className="block text-xs text-black/60">{CURRENCY_INFO[o.currency].hint}</span>}
                </span>
              </label>
            ))}
          </div>
          {currencies.length > 2 ? (
            <p className="text-xs text-black/60">Elige la moneda de tu país: las tarjetas de México, Colombia y Perú suelen rechazar cobros en otra moneda.</p>
          ) : currency !== "MXN" && currencies.some((c) => c.currency === "MXN") ? (
            <p className="text-xs text-black/60">¿Pagas con tarjeta mexicana o Mercado Pago? Elige pesos: las tarjetas de México suelen rechazar cobros en otra moneda.</p>
          ) : null}
        </fieldset>
      )}
      {free && <input type="hidden" name="kind" value={kindNow} />}
      {!free && (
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
      )}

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

      {free && (
        <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          Tu registro no tiene costo. Escribe tus datos y toca <b>Registrarme</b>: no se te pedirá ningún pago.
        </p>
      )}

      {children}

      {!free && (
      <fieldset className="space-y-2">
        <legend className="label">Pagar con</legend>
        {shownProviders.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg border border-black/10 p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
            <input type="radio" name="provider" value={p.id} checked={providerNow === p.id} onChange={() => setProvider(p.id)} />
            {p.label}
          </label>
        ))}
        {(mpOnlyInPesos || noPaypalHere) && (
          <p className="text-xs text-black/60">
            {[mpOnlyInPesos && "Mercado Pago aparece al elegir pesos mexicanos", noPaypalHere && "PayPal no acepta esta moneda: elígelo pagando en dólares"].filter(Boolean).join(". ")}.
          </p>
        )}
      </fieldset>
      )}

      {terms}
      <button className="btn-primary w-full py-3 text-base">{free ? "Registrarme" : submitLabel}</button>
    </>
  );
}

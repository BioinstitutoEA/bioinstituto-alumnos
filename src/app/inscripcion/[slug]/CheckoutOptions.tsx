"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { money } from "@/lib/format";
import { previewCoupon, type CouponPreview } from "../actions";

type Props = {
  courseId: string;
  currency: string;
  priceMonthly: number | null;
  priceFull: number | null;
  installmentsTotal: number;
  inPerson: boolean;
  membership: boolean;
  initialCode?: string;
};

type Applied = Extract<CouponPreview, { code: string }>;

const discounted = (amount: number, percent: number) => Math.round(amount * (100 - percent)) / 100;

/** Formas de inscripción (mensual / completo) + campo de cupón con el precio rebajado. */
export function CheckoutOptions({ courseId, currency, priceMonthly, priceFull, installmentsTotal, inPerson, membership, initialCode }: Props) {
  const [kind, setKind] = useState<"monthly" | "full">(priceMonthly ? "monthly" : "full");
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
    applied && !appliesTo(kind)
      ? applied.appliesTo === "full"
        ? "Este cupón solo aplica al pago completo."
        : "Este cupón solo aplica al pago mensual."
      : null;

  return (
    <>
      <fieldset className="space-y-2">
        <legend className="label">Forma de inscripción</legend>
        {priceMonthly && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-black/10 p-3 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
            <input type="radio" name="kind" value="monthly" checked={kind === "monthly"} onChange={() => setKind("monthly")} className="mt-1" />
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
            <input type="radio" name="kind" value="full" checked={kind === "full"} onChange={() => setKind("full")} className="mt-1" />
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
    </>
  );
}

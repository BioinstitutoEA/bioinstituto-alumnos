import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requireAdmin, siteUrl } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { APPLIES_LABEL } from "@/lib/payments/coupons";
import type { Coupon, Course } from "@/lib/types";
import { createCoupon, deleteCoupon, setCouponActive } from "../coupon-actions";
import { CouponFields } from "../CouponFields";

/** Pestaña "Cupones" del curso: crear, pausar y borrar cupones de descuento. */
export async function CouponsTab({ course }: { course: Course }) {
  const { supabase } = await requireAdmin();
  const [{ data: rows }, { data: used }] = await Promise.all([
    supabase.from("coupons").select("*").eq("course_id", course.id).order("created_at", { ascending: false }),
    supabase.from("checkouts").select("coupon_id").eq("course_id", course.id).eq("status", "paid").not("coupon_id", "is", null),
  ]);
  const coupons = (rows ?? []) as Coupon[];
  const uses = new Map<string, number>();
  for (const u of (used ?? []) as { coupon_id: string }[]) uses.set(u.coupon_id, (uses.get(u.coupon_id) ?? 0) + 1);
  const base = `${siteUrl()}/inscripcion/${course.slug}`;
  const now = new Date();

  const example = (c: Coupon) => {
    const parts: string[] = [];
    if (course.price_full && c.applies_to !== "monthly") {
      const v = Math.round(course.price_full * (100 - c.percent)) / 100;
      parts.push(`completo ${v <= 0 ? "gratis" : money(v, course.currency)}`);
    }
    if (course.price_monthly && c.applies_to !== "full") {
      const v = Math.round(course.price_monthly * (100 - c.percent)) / 100;
      parts.push(`mensual ${v <= 0 ? "gratis" : money(v, course.currency)}`);
    }
    return parts.join(" · ");
  };

  return (
    <div className="max-w-4xl space-y-6">
      <section className="card space-y-3">
        <div>
          <h2 className="h2">Nuevo cupón</h2>
          <p className="text-xs text-black/50">
            La persona escribe el código en la página de pago y ve el precio rebajado antes de pagar. Un cupón del 100 % inscribe gratis (beca), sin
            pasar por el cobro. En mensualidades, el descuento se aplica en cada mes.
          </p>
        </div>
        <ActionForm action={createCoupon.bind(null, course.id)} resetOnSuccess className="space-y-3">
          <CouponFields />
          <button className="btn-primary">Crear cupón</button>
        </ActionForm>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Cupones de este curso</h2>
        {coupons.length === 0 && <p className="text-sm text-black/50">Aún no hay cupones.</p>}
        <ul className="divide-y divide-black/5">
          {coupons.map((c) => {
            const n = uses.get(c.id) ?? 0;
            const expired = c.expires_at ? new Date(c.expires_at) < now : false;
            const soldOut = c.max_uses ? n >= c.max_uses : false;
            const state = !c.active ? ({ tone: "muted", label: "Pausado" } as const) : expired ? ({ tone: "bad", label: "Vencido" } as const) : soldOut ? ({ tone: "warn", label: "Agotado" } as const) : ({ tone: "ok", label: "Activo" } as const);
            return (
              <li key={c.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-lg font-semibold tracking-wide">{c.code}</span>
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-sm font-semibold text-brand">−{c.percent} %</span>
                  <Badge tone={state.tone}>{state.label}</Badge>
                </div>
                <p className="text-sm text-black/60">
                  {APPLIES_LABEL[c.applies_to]} · usado {n}
                  {c.max_uses ? ` de ${c.max_uses}` : ""} {n === 1 ? "vez" : "veces"}
                  {c.expires_at ? ` · vence ${fmtDate(c.expires_at)}` : ""}
                  {example(c) ? ` · queda: ${example(c)}` : ""}
                </p>
                <p className="break-all text-xs text-black/50">
                  Enlace con el cupón ya puesto: <a className="link" href={`${base}?cupon=${c.code}`} target="_blank">{`${base}?cupon=${c.code}`}</a>
                </p>
                <div className="flex flex-wrap gap-2">
                  <ActionForm action={setCouponActive.bind(null, course.id, c.id, !c.active)}>
                    <button className="btn-secondary">{c.active ? "Pausar" : "Activar"}</button>
                  </ActionForm>
                  <ActionForm action={deleteCoupon.bind(null, course.id, c.id)}>
                    <ConfirmButton message={`¿Borrar el cupón ${c.code}? Ya no se podrá usar.`}>Borrar</ConfirmButton>
                  </ActionForm>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

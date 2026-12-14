import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { getCheckout } from "@/lib/payments/fulfill";
import { firstPasswordAccount } from "@/lib/payments/first-password";
import { setFirstPassword } from "../actions";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Gracias por tu inscripción" };
export const dynamic = "force-dynamic";

function maskEmail(email: string) {
  const [u, d] = email.split("@");
  return `${u.slice(0, 2)}${"•".repeat(Math.max(1, u.length - 2))}@${d}`;
}

export default async function ThanksPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  let checkout = await getCheckout(c);
  // Si el aviso automático del medio de pago no ha llegado, se le pregunta directamente.
  if (checkout && checkout.status !== "paid") {
    const { confirmCheckout } = await import("@/lib/payments/confirm");
    if ((await confirmCheckout(checkout)) === "paid") checkout = await getCheckout(c);
  }
  if (!checkout) {
    return (
      <div className="card mx-auto max-w-lg text-center">
        <h1 className="h2">No encontramos tu pago</h1>
        <p className="mt-2 text-sm text-black/60">Si ya pagaste, revisa tu correo o escríbenos.</p>
      </div>
    );
  }
  const { data: course } = await createAdminClient().from("courses").select("title, modality").eq("id", checkout.course_id).single();
  const paid = checkout.status === "paid";
  const newAccount = paid ? await firstPasswordAccount(checkout.id) : null;

  return (
    <div className="card mx-auto max-w-lg space-y-3 text-center">
      {!paid && <meta httpEquiv="refresh" content="5" />}
      <div className={`mx-auto grid h-14 w-14 place-items-center rounded-full text-2xl ${paid ? "bg-emerald-100 text-emerald-700" : "bg-brand-soft text-brand"}`}>
        {paid ? "✓" : "…"}
      </div>
      <h1 className="h2">{paid ? "¡Pago confirmado!" : "Estamos confirmando tu pago"}</h1>
      <p className="text-sm text-black/70">
        {paid ? (
          course?.modality === "in_person" ? (
            <>Tu lugar en <strong>{course?.title}</strong> está reservado. Te enviamos tu folio, la dirección y las indicaciones a <strong>{maskEmail(checkout.email)}</strong>. También los verás en tu cuenta.</>
          ) : (
            newAccount ? (
              <>Ya tienes acceso a <strong>{course?.title}</strong>. Crea tu contraseña para entrar ahora mismo. Tu usuario es tu correo: <strong>{maskEmail(checkout.email)}</strong>.</>
            ) : (
              <>Ya tienes acceso a <strong>{course?.title}</strong>. Entra con tu correo <strong>{maskEmail(checkout.email)}</strong>. Si es tu primera vez, revisa tu correo para crear tu contraseña.</>
            )
          )
        ) : (
          <>Esto suele tardar unos segundos. Si pagaste en efectivo (OXXO) o por transferencia, tu acceso se activa cuando se acredite el pago y te avisaremos por correo a <strong>{maskEmail(checkout.email)}</strong>.</>
        )}
      </p>
      {paid && newAccount && (
        <ActionForm action={setFirstPassword.bind(null, checkout.id)} className="mx-auto max-w-sm space-y-3 text-left">
          <div>
            <label className="label" htmlFor="password">Crea tu contraseña</label>
            <input className="input" id="password" name="password" type="password" minLength={8} autoComplete="new-password" required />
          </div>
          <div>
            <label className="label" htmlFor="confirm">Repítela</label>
            <input className="input" id="confirm" name="confirm" type="password" minLength={8} autoComplete="new-password" required />
          </div>
          <button className="btn-primary w-full py-3 text-base">Guardar y entrar a mi curso</button>
          <p className="text-center text-xs text-black/50">Mínimo 8 caracteres. También te enviamos un correo por si prefieres hacerlo después.</p>
        </ActionForm>
      )}
      {paid && !newAccount && <Link href="/login" className="btn-primary">Entrar a la plataforma</Link>}
    </div>
  );
}

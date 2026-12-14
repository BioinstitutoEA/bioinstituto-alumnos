import { ActionForm } from "@/components/ActionForm";
import { requireAdmin } from "@/lib/auth";
import { defaultLegalText, INFO_FIELDS, LEGAL_DOCS, LEGAL_TITLE, missingLegalInfo, type LegalSettings } from "@/lib/legal";
import { saveLegal } from "./actions";

export const metadata = { title: "Textos legales" };

export default async function LegalAdminPage() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("site_settings").select("legal").eq("id", 1).maybeSingle<{ legal: LegalSettings }>();
  const legal = data?.legal ?? {};
  const missing = missingLegalInfo(legal);

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h1 className="h1">Textos legales</h1>
        <p className="text-sm text-black/60">
          Términos y condiciones, aviso de privacidad y política de reembolsos. Aparecen en la página de pago, y Stripe, Mercado Pago y PayPal piden que
          existan. Ya traen un texto sugerido para México: completa tus datos, revisa los textos y, si puedes, pide a tu abogado o contador que los lea.
        </p>
      </div>
      {error && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Falta correr el SQL 0005 en Supabase para poder guardar esta sección.</p>}
      {!error && missing.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Faltan datos: <strong>{missing.join(", ")}</strong>. Mientras falten, en las páginas públicas aparece “[falta: …]”.
        </p>
      )}

      <ActionForm action={saveLegal} className="space-y-4">
        <section className="card space-y-3">
          <h2 className="h2">1. Tus datos</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {INFO_FIELDS.map((f) => (
              <div key={f.key} className={f.key === "domicilio" ? "sm:col-span-2" : ""}>
                <label className="label" htmlFor={f.key}>
                  {f.label}
                  {f.required ? "" : " (opcional)"}
                </label>
                <input id={f.key} name={f.key} defaultValue={legal.info?.[f.key] ?? ""} className="input" maxLength={300} />
                <p className="mt-1 text-xs text-black/50">{f.hint}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="card space-y-4">
          <div>
            <h2 className="h2">2. Textos</h2>
            <p className="text-xs text-black/50">
              Las marcas como <code>{"{{correo}}"}</code> o <code>{"{{domicilio}}"}</code> se cambian solas por tus datos; déjalas así. Formato:{" "}
              <code>## Título</code>, <code>- viñeta</code>, <code>**negritas**</code>. Si borras todo un texto, vuelve el sugerido.
            </p>
          </div>
          {LEGAL_DOCS.map((doc) => (
            <details key={doc} className="rounded-lg border border-black/10 p-3">
              <summary className="cursor-pointer font-medium">
                {LEGAL_TITLE[doc]}
                <span className="ml-2 text-xs font-normal text-black/50">{legal.texts?.[doc] ? "editado por ti" : "texto sugerido"}</span>
              </summary>
              <textarea
                name={`text_${doc}`}
                defaultValue={legal.texts?.[doc] || defaultLegalText(doc)}
                rows={22}
                className="input mt-3 font-mono text-xs leading-relaxed"
              />
              <a href={`/legal/${doc}`} target="_blank" className="link text-sm">
                Ver la página publicada ↗
              </a>
            </details>
          ))}
        </section>

        <button className="btn-primary">Guardar textos legales</button>
      </ActionForm>
    </div>
  );
}

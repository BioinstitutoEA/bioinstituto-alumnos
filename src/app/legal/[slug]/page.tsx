import Link from "next/link";
import { notFound } from "next/navigation";
import { Brand } from "@/components/Brand";
import { RichText } from "@/components/RichText";
import { fmtDate } from "@/lib/format";
import { LEGAL_DOCS, LEGAL_TITLE, renderLegal, type LegalDoc, type LegalSettings } from "@/lib/legal";
import { createAdminClient } from "@/lib/supabase/admin";

/** Términos, aviso de privacidad y reembolsos. Se editan en Admin → Textos legales. */
export const revalidate = 300;

const isDoc = (s: string): s is LegalDoc => (LEGAL_DOCS as readonly string[]).includes(s);

async function loadLegal(): Promise<LegalSettings | null> {
  try {
    const { data } = await createAdminClient().from("site_settings").select("legal").eq("id", 1).maybeSingle<{ legal: LegalSettings }>();
    return data?.legal ?? null;
  } catch {
    return null; // sin la columna (falta el SQL 0005) se muestran los textos sugeridos
  }
}

export function generateStaticParams() {
  return LEGAL_DOCS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  return { title: isDoc(slug) ? LEGAL_TITLE[slug] : "Legal" };
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  if (!isDoc(slug)) notFound();
  const settings = await loadLegal();
  const updated = settings?.updated?.[slug];
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <Brand />
      <article className="card space-y-4">
        <div>
          <h1 className="h1">{LEGAL_TITLE[slug]}</h1>
          {updated && <p className="mt-1 text-xs text-black/50">Última actualización: {fmtDate(updated)}</p>}
        </div>
        <RichText text={renderLegal(slug, settings)} className="legal space-y-3 text-sm leading-relaxed text-black/75" />
      </article>
      <nav className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {LEGAL_DOCS.filter((d) => d !== slug).map((d) => (
          <Link key={d} href={`/legal/${d}`} className="link">{LEGAL_TITLE[d]}</Link>
        ))}
      </nav>
    </main>
  );
}

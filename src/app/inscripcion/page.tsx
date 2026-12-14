import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { fmtDate, money } from "@/lib/format";
import { MODALITY_LABEL } from "@/lib/access";
import type { Course } from "@/lib/types";

export const metadata = { title: "Cursos y eventos" };
export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "", label: "Todos" },
  { key: "en-linea", label: "En línea" },
  { key: "presencial", label: "Presenciales" },
];

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const { tipo = "" } = await searchParams;
  let q = createAdminClient()
    .from("courses")
    .select("*")
    .eq("published", true)
    .eq("enrollment_open", true)
    .order("starts_on", { ascending: true, nullsFirst: false });
  if (tipo === "presencial") q = q.eq("modality", "in_person");
  if (tipo === "en-linea") q = q.neq("modality", "in_person");
  const { data } = await q;
  const courses = (data ?? []) as Course[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Cursos y eventos</h1>
        <p className="text-black/60">Elige, paga en línea y recibe tu acceso o tu boleto al instante.</p>
        <nav className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <Link
              key={f.key}
              href={f.key ? `/inscripcion?tipo=${f.key}` : "/inscripcion"}
              className={`rounded-full border px-4 py-1.5 text-sm ${tipo === f.key ? "border-brand bg-brand text-white" : "border-black/10 bg-white hover:border-brand"}`}
            >
              {f.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {courses.map((c) => (
          <Link key={c.id} href={`/inscripcion/${c.slug}`} className="card flex flex-col gap-2 p-0 transition hover:shadow-md">
            <div
              className="aspect-video rounded-t-xl bg-gradient-to-br from-brand to-accent bg-cover bg-center"
              style={c.cover_url ? { backgroundImage: `url(${c.cover_url})` } : undefined}
            />
            <div className="space-y-1 px-5 pb-5">
              <span className="text-xs font-medium uppercase tracking-wide text-accent">
                {MODALITY_LABEL[c.modality]}{c.modality === "in_person" && c.city ? ` · ${c.city}` : ""}
              </span>
              <h2 className="h2">{c.title}</h2>
              {c.short_description && <p className="text-sm text-black/60">{c.short_description}</p>}
              {(c.event_starts_at || c.starts_on) && (
                <p className="text-xs text-black/50">{fmtDate(c.event_starts_at ?? c.starts_on, !!c.event_starts_at)}</p>
              )}
              <p className="pt-1 text-sm font-medium text-brand">
                {c.price_monthly ? `${money(c.price_monthly, c.currency)} / mes` : ""}
                {c.price_monthly && c.price_full ? " · " : ""}
                {c.price_full ? `${money(c.price_full, c.currency)}${c.price_monthly ? " completo" : ""}` : ""}
              </p>
            </div>
          </Link>
        ))}
        {courses.length === 0 && <p className="card text-sm text-black/60">Por ahora no hay inscripciones abiertas en esta categoría.</p>}
      </div>
    </div>
  );
}

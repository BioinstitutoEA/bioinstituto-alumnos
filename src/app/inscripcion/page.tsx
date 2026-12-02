import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { fmtDate, money } from "@/lib/format";
import type { Course } from "@/lib/types";

export const metadata = { title: "Inscripciones" };
export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  const { data } = await createAdminClient()
    .from("courses")
    .select("*")
    .eq("published", true)
    .eq("enrollment_open", true)
    .order("starts_on", { ascending: true, nullsFirst: false });
  const courses = (data ?? []) as Course[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Inscripciones abiertas</h1>
        <p className="text-black/60">Elige tu curso, paga en línea y recibe tu acceso al instante.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {courses.map((c) => (
          <Link key={c.id} href={`/inscripcion/${c.slug}`} className="card flex flex-col gap-2 p-0 transition hover:shadow-md">
            <div
              className="h-32 rounded-t-xl bg-gradient-to-br from-brand to-accent bg-cover bg-center"
              style={c.cover_url ? { backgroundImage: `url(${c.cover_url})` } : undefined}
            />
            <div className="space-y-1 px-5 pb-5">
              <h2 className="h2">{c.title}</h2>
              {c.short_description && <p className="text-sm text-black/60">{c.short_description}</p>}
              {c.starts_on && <p className="text-xs text-black/50">Inicia el {fmtDate(c.starts_on)}</p>}
              <p className="pt-1 text-sm font-medium text-brand">
                {c.price_monthly ? `${money(c.price_monthly, c.currency)} / mes` : ""}
                {c.price_monthly && c.price_full ? " · " : ""}
                {c.price_full ? `${money(c.price_full, c.currency)} completo` : ""}
              </p>
            </div>
          </Link>
        ))}
        {courses.length === 0 && <p className="card text-sm text-black/60">Por ahora no hay inscripciones abiertas.</p>}
      </div>
    </div>
  );
}

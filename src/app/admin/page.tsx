import Link from "next/link";
import { Badge } from "@/components/Badge";
import { accessInfo } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { PROVIDER_LABEL } from "@/lib/payments/config";
import type { Course, Enrollment, Profile } from "@/lib/types";

type Row = Enrollment & { profile: Pick<Profile, "id" | "full_name" | "email">; course: Pick<Course, "title"> };

export default async function AdminHome() {
  const { supabase } = await requireAdmin();
  const [{ count: students }, { count: courses }, { data }] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student"),
    supabase.from("courses").select("id", { count: "exact", head: true }),
    supabase.from("enrollments").select("*, enrollment_active, profile:profiles(id, full_name, email), course:courses(title)"),
  ]);
  const rows = (data ?? []) as Row[];
  const now = Date.now();
  const DAY = 86_400_000;

  const active = rows.filter((r) => r.enrollment_active);
  const expiringSoon = active
    .filter((r) => !r.paid_in_full && r.access_until && new Date(r.access_until).getTime() - now < 7 * DAY)
    .sort((a, b) => a.access_until!.localeCompare(b.access_until!));
  const expired = rows
    .filter((r) => !r.enrollment_active && r.status === "active" && r.access_until && now - new Date(r.access_until).getTime() < 45 * DAY)
    .sort((a, b) => b.access_until!.localeCompare(a.access_until!));

  const recent = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12);
  const weekCount = rows.filter((r) => now - new Date(r.created_at).getTime() < 7 * DAY).length;

  const stats = [
    { label: "Alumnos", value: students ?? 0 },
    { label: "Cursos", value: courses ?? 0 },
    { label: "Accesos activos", value: active.length },
    { label: "Inscripciones (7 días)", value: weekCount },
  ];

  return (
    <div className="space-y-6">
      <h1 className="h1">Resumen</h1>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card">
            <div className="text-xs tracking-wide text-black/50 uppercase">{s.label}</div>
            <div className="mt-1 text-3xl font-semibold">{s.value}</div>
          </div>
        ))}
      </div>
      <section className="card">
        <h2 className="h2 mb-3">Inscripciones recientes</h2>
        <ul className="divide-y divide-black/5">
          {recent.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <Link href={`/admin/alumnos/${r.profile.id}`} className="link font-medium">{r.profile.full_name || r.profile.email}</Link>
                <div className="text-xs text-black/50">{r.course.title}</div>
              </div>
              <div className="text-right text-xs text-black/50">
                <div>{fmtDate(r.created_at, true)}</div>
                <div>{r.source === "manual" ? "Agregado por ti" : PROVIDER_LABEL[r.source] ?? r.source}</div>
              </div>
            </li>
          ))}
          {recent.length === 0 && <li className="py-2 text-sm text-black/50">Aún no hay inscripciones.</li>}
        </ul>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <List title="Vencen en los próximos 7 días" rows={expiringSoon} empty="Nadie vence esta semana." />
        <List title="Vencidos recientemente (sin pago)" rows={expired} empty="No hay accesos vencidos." />
      </div>
    </div>
  );
}

function List({ title, rows, empty }: { title: string; rows: Row[]; empty: string }) {
  return (
    <section className="card">
      <h2 className="h2 mb-3">{title}</h2>
      <ul className="divide-y divide-black/5">
        {rows.map((r) => {
          const info = accessInfo(r);
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <Link href={`/admin/alumnos/${r.profile.id}`} className="link font-medium">{r.profile.full_name || r.profile.email}</Link>
                <div className="text-xs text-black/50">{r.course.title}</div>
              </div>
              <Badge tone={info.tone}>{info.label}</Badge>
            </li>
          );
        })}
        {rows.length === 0 && <li className="py-2 text-sm text-black/50">{empty}</li>}
      </ul>
    </section>
  );
}

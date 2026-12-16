import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { MODALITY_LABEL } from "@/lib/access";
import { requireAdmin } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import type { Course } from "@/lib/types";
import { createCourse } from "../actions";
import { loadWixPlansSafe } from "@/lib/wix/api";
import { CourseFields } from "./CourseFields";
import { CouponFields } from "./CouponFields";

export const metadata = { title: "Cursos" };

type Row = Course & { lessons: { count: number }[]; enrollments: { enrollment_active: boolean }[] };

export default async function CoursesPage({ searchParams }: { searchParams: Promise<{ borrado?: string }> }) {
  const { borrado } = await searchParams;
  const { supabase } = await requireAdmin();
  const [{ data }, wixPlans] = await Promise.all([
    supabase.from("courses").select("*, lessons(count), enrollments(enrollment_active)").order("created_at", { ascending: false }),
    loadWixPlansSafe(),
  ]);
  const rows = (data ?? []) as Row[];

  return (
    <div className="space-y-6">
      <h1 className="h1">Cursos y eventos</h1>
      {borrado && <p className="card border-emerald-200 bg-emerald-50 text-sm text-emerald-900">Curso borrado.</p>}

      <details className="card">
        <summary className="h2 text-brand">+ Crear curso, evento o membresía</summary>
        <ActionForm action={createCourse} className="mt-4 grid gap-3 sm:grid-cols-2">
          <CourseFields wixPlans={wixPlans} allCourses={rows} />
          <details className="rounded-lg border border-black/10 p-3 sm:col-span-2">
            <summary className="cursor-pointer text-sm font-medium">Cupón de descuento (opcional)</summary>
            <p className="my-2 text-xs text-black/50">
              Si escribes un código, el cupón se crea junto con el curso. Después puedes agregar más en la pestaña “Cupones”.
            </p>
            <CouponFields prefix="coupon_" required={false} />
          </details>
          <div className="sm:col-span-2">
            <button className="btn-primary">Crear curso</button>
          </div>
        </ActionForm>
      </details>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Nombre</th><th>Tipo</th><th>Fechas</th><th>Clases</th><th>Inscritos con acceso</th><th>Estado</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/admin/cursos/${c.id}`} className="link font-medium">{c.title}</Link></td>
                <td>{MODALITY_LABEL[c.modality]}{c.city ? ` · ${c.city}` : ""}</td>
                <td className="text-black/60">{fmtDate(c.starts_on)} – {fmtDate(c.ends_on)}</td>
                <td>{c.lessons[0]?.count ?? 0}</td>
                <td>{c.enrollments.filter((e) => e.enrollment_active).length}{c.capacity ? ` de ${c.capacity}` : ""}</td>
                <td className="space-x-1">{c.published ? <Badge tone="ok">Publicado</Badge> : <Badge>Oculto</Badge>}{c.enrollment_open && <Badge tone="life">A la venta</Badge>}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="text-black/50">Aún no hay cursos. Crea el primero arriba.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

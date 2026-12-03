import { NextResponse } from "next/server";
import { accessInfo, MODALITY_LABEL, PLAN_LABEL } from "@/lib/access";
import { getSession } from "@/lib/auth";
import { ticketCode } from "@/lib/email/purchase";
import { fmtDate } from "@/lib/format";
import type { Course, Enrollment, Profile } from "@/lib/types";

/*
 * Descarga en CSV (abre en Excel / Google Sheets y se importa en Wix → Contactos → Importar).
 *  /admin/exportar            → un renglón por alumno, con sus cursos como etiquetas.
 *  /admin/exportar?curso=<id> → lista de inscritos de un curso o evento (con folio).
 */
type Row = Enrollment & { course: Pick<Course, "id" | "title" | "modality"> };
type P = Profile & { enrollments: Row[] };

function csv(rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

function splitName(full: string) {
  const parts = (full || "").trim().split(/\s+/);
  return { first: parts.shift() ?? "", last: parts.join(" ") };
}

export async function GET(req: Request) {
  const { supabase, profile } = await getSession();
  if (profile?.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const courseId = new URL(req.url).searchParams.get("curso");

  const { data, error } = await supabase
    .from("profiles")
    .select("*, enrollments(*, enrollment_active, course:courses(id, title, modality))")
    .order("full_name");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const people = ((data ?? []) as P[]).filter((p) => p.role !== "admin");

  let rows: (string | number | null)[][];
  let name: string;
  if (courseId) {
    const list = people.flatMap((p) => p.enrollments.filter((e) => e.course_id === courseId).map((e) => ({ p, e })));
    name = `inscritos-${list[0]?.e.course.title ?? "curso"}`;
    rows = [
      ["First Name", "Last Name", "Email", "Phone", "Labels", "Folio", "Curso", "Tipo", "Forma de pago", "Mensualidades pagadas", "Estado", "Inscrito el"],
      ...list.map(({ p, e }) => {
        const n = splitName(p.full_name);
        return [
          n.first, n.last, p.email, p.phone, `Alumno · ${e.course.title}`, ticketCode(e.id), e.course.title,
          MODALITY_LABEL[e.course.modality], PLAN_LABEL[e.plan], e.installments_paid, accessInfo(e).label, fmtDate(e.created_at),
        ];
      }),
    ];
  } else {
    name = "alumnos";
    rows = [
      ["First Name", "Last Name", "Email", "Phone", "Labels", "Cursos con acceso vigente", "Todos sus cursos", "Último ingreso", "Alta"],
      ...people.map((p) => {
        const n = splitName(p.full_name);
        const active = p.enrollments.filter((e) => e.enrollment_active).map((e) => e.course.title);
        const all = p.enrollments.map((e) => `${e.course.title} (${accessInfo(e).label})`);
        return [
          n.first, n.last, p.email, p.phone,
          ["Alumno academia", ...p.enrollments.map((e) => `Alumno · ${e.course.title}`)].join(";"),
          active.join("; "), all.join("; "), p.last_seen_at ? fmtDate(p.last_seen_at) : "", fmtDate(p.created_at),
        ];
      }),
    ];
  }

  const file = `${name}-${new Date().toISOString().slice(0, 10)}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  return new NextResponse(csv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

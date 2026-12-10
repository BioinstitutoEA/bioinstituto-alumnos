import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "@/lib/auth";
import type { Course, CourseLive, CourseMaterial, CourseModule, CourseVenue, Enrollment, Lesson } from "@/lib/types";

/** Carga el curso, la inscripción del alumno y (si tiene acceso) clases y datos de Zoom. */
export const loadCourse = cache(async (slug: string) => {
  const { supabase, profile } = await requireUser();
  const isAdmin = profile.role === "admin";

  const { data: course } = await supabase.from("courses").select("*").eq("slug", slug).single<Course>();
  if (!course) notFound();

  const { data: enrollment } = await supabase
    .from("enrollments")
    .select("*, enrollment_active")
    .eq("course_id", course.id)
    .eq("user_id", profile.id)
    .maybeSingle<Enrollment>();

  // Sin inscripción propia, puede tener el curso incluido en una membresía vigente.
  let viaMembership = false;
  if (!isAdmin && !enrollment?.enrollment_active) {
    const { data } = await supabase.rpc("has_course_access", { p_course: course.id });
    viaMembership = data === true;
  }
  if (!enrollment && !isAdmin && !viaMembership) notFound();

  const hasAccess = isAdmin || !!enrollment?.enrollment_active || viaMembership;
  if (!hasAccess)
    return {
      supabase, profile, course, enrollment, hasAccess, viaMembership, isAdmin,
      lessons: [], live: null, venue: null, modules: [], materials: [], done: new Set<string>(),
    };

  const now = new Date().toISOString();
  const [{ data: lessons }, { data: live }, { data: venue }, { data: progress }, { data: modules }, { data: materials }] = await Promise.all([
    supabase.from("lessons").select("*").eq("course_id", course.id).eq("published", true).order("position").order("created_at"),
    supabase.from("course_live").select("*").eq("course_id", course.id).maybeSingle<CourseLive>(),
    supabase.from("course_venue").select("*").eq("course_id", course.id).maybeSingle<CourseVenue>(),
    supabase.from("lesson_progress").select("lesson_id").eq("user_id", profile.id),
    supabase.from("course_modules").select("*").eq("course_id", course.id).order("position").order("starts_at"),
    supabase.from("course_materials").select("*").eq("course_id", course.id).order("position").order("created_at"),
  ]);
  // El admin ve todo; para alumnos la base de datos ya oculta clases y materiales de módulos que no abren.
  const openIds = new Set(((modules ?? []) as CourseModule[]).filter((m) => !m.starts_at || new Date(m.starts_at) <= new Date(now)).map((m) => m.id));
  const isOpen = (moduleId: string | null) => isAdmin || !moduleId || openIds.has(moduleId);

  return {
    supabase,
    profile,
    course,
    enrollment,
    hasAccess,
    viaMembership,
    isAdmin,
    lessons: ((lessons ?? []) as Lesson[]).filter((l) => isOpen(l.module_id)),
    live: live ?? null,
    venue: venue ?? null,
    modules: (modules ?? []) as CourseModule[],
    materials: ((materials ?? []) as CourseMaterial[]).filter((m) => isOpen(m.module_id) && (isAdmin || !m.visible_from || new Date(m.visible_from) <= new Date(now))),
    done: new Set((progress ?? []).map((p) => p.lesson_id as string)),
  };
});

export function groupByModule(lessons: Lesson[]) {
  const groups: { module: string | null; lessons: Lesson[] }[] = [];
  for (const l of lessons) {
    const last = groups[groups.length - 1];
    if (last && last.module === (l.module || null)) last.lessons.push(l);
    else groups.push({ module: l.module || null, lessons: [l] });
  }
  return groups;
}

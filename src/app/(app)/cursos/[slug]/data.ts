import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "@/lib/auth";
import type { Course, CourseLive, CourseVenue, Enrollment, Lesson } from "@/lib/types";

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
  if (!hasAccess) return { supabase, profile, course, enrollment, hasAccess, viaMembership, lessons: [], live: null, venue: null, done: new Set<string>() };

  const [{ data: lessons }, { data: live }, { data: venue }, { data: progress }] = await Promise.all([
    supabase.from("lessons").select("*").eq("course_id", course.id).eq("published", true).order("position").order("created_at"),
    supabase.from("course_live").select("*").eq("course_id", course.id).maybeSingle<CourseLive>(),
    supabase.from("course_venue").select("*").eq("course_id", course.id).maybeSingle<CourseVenue>(),
    supabase.from("lesson_progress").select("lesson_id").eq("user_id", profile.id),
  ]);

  return {
    supabase,
    profile,
    course,
    enrollment,
    hasAccess,
    viaMembership,
    lessons: (lessons ?? []) as Lesson[],
    live: live ?? null,
    venue: venue ?? null,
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

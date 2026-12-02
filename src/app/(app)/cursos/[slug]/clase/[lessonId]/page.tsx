import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { YouTubePlayer } from "@/components/YouTubePlayer";
import { fmtDate } from "@/lib/format";
import { toggleLessonDone } from "../../../../actions";
import { loadCourse } from "../../data";

type Params = { params: Promise<{ slug: string; lessonId: string }> };

export async function generateMetadata({ params }: Params) {
  const { slug, lessonId } = await params;
  const { lessons } = await loadCourse(slug);
  return { title: lessons.find((l) => l.id === lessonId)?.title ?? "Clase" };
}

export default async function LessonPage({ params }: Params) {
  const { slug, lessonId } = await params;
  const { course, hasAccess, lessons, done } = await loadCourse(slug);
  if (!hasAccess) redirect(`/cursos/${slug}`);

  const index = lessons.findIndex((l) => l.id === lessonId);
  if (index === -1) notFound();
  const lesson = lessons[index];
  const prev = lessons[index - 1];
  const next = lessons[index + 1];
  const isDone = done.has(lesson.id);
  const path = `/cursos/${slug}/clase/${lessonId}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <Link href={`/cursos/${slug}`} className="text-sm text-black/50 hover:text-black">← {course.title}</Link>
        <YouTubePlayer id={lesson.youtube_id} title={lesson.title} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {lesson.module && <div className="text-xs font-medium tracking-wide text-brand uppercase">{lesson.module}</div>}
            <h1 className="h1">{lesson.title}</h1>
            {lesson.recorded_on && <p className="text-sm text-black/50">Grabada el {fmtDate(lesson.recorded_on)}</p>}
          </div>
          <form action={toggleLessonDone.bind(null, lesson.id, !isDone, path)}>
            <button className={isDone ? "btn-secondary" : "btn-primary"}>{isDone ? "✓ Vista · desmarcar" : "Marcar como vista"}</button>
          </form>
        </div>
        {lesson.description && <p className="card whitespace-pre-line text-sm text-black/70">{lesson.description}</p>}
        <div className="flex justify-between gap-3">
          {prev ? <Link className="btn-secondary" href={`/cursos/${slug}/clase/${prev.id}`}>← Anterior</Link> : <span />}
          {next && <Link className="btn-primary" href={`/cursos/${slug}/clase/${next.id}`}>Siguiente →</Link>}
        </div>
      </div>

      <aside className="card h-fit p-0 lg:sticky lg:top-4">
        <div className="border-b border-black/5 px-4 py-3 text-sm font-semibold">Clases del curso</div>
        <ol className="max-h-[70vh] overflow-y-auto">
          {lessons.map((l) => (
            <li key={l.id}>
              <Link
                href={`/cursos/${slug}/clase/${l.id}`}
                className={`flex items-center gap-2 px-4 py-2 text-sm hover:bg-black/[0.03] ${l.id === lesson.id ? "bg-brand-soft font-medium text-brand" : ""}`}
              >
                <span className={`text-xs ${done.has(l.id) ? "text-accent" : "text-black/30"}`}>{done.has(l.id) ? "✓" : "●"}</span>
                {l.title}
              </Link>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

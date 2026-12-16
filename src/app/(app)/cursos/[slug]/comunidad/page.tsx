import Link from "next/link";
import { Badge } from "@/components/Badge";
import { ConfirmButton } from "@/components/ConfirmButton";
import { loadCommunity, type CommunityAuthor, type CommunityPost } from "@/lib/community";
import { fmtDate } from "@/lib/format";
import { loadCourse } from "../data";
import { createPost, deletePost, moderatePost, setCommunityEnabled, setMuted } from "./actions";
import { AutoRefresh, Composer, ReplyToggle } from "./parts";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { course } = await loadCourse((await params).slug);
  return { title: `Chat · ${course.title}` };
}

/** Texto del alumno tal cual (sin formato), con los enlaces clicables. */
function PlainText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g);
  return (
    <p className="whitespace-pre-wrap break-words text-sm text-black/80">
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p.replace(/[.,;:!?)]+$/, "")} target="_blank" rel="noopener noreferrer nofollow ugc" className="link break-all">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </p>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

export default async function CommunityPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ antes?: string }> }) {
  const { slug } = await params;
  const { antes } = await searchParams;
  const { course, hasAccess, isAdmin, profile } = await loadCourse(slug);
  const back = <Link href={`/cursos/${slug}`} className="text-sm text-black/50 hover:text-black">← {course.title}</Link>;

  if (!hasAccess) {
    return (
      <div className="space-y-4">
        {back}
        <div className="card text-sm text-black/70">La comunidad es para personas inscritas con acceso vigente a este curso.</div>
      </div>
    );
  }
  if (course.community_enabled === false && !isAdmin) {
    return (
      <div className="space-y-4">
        {back}
        <div className="card text-sm text-black/70">La comunidad de este curso está cerrada por ahora.</div>
      </div>
    );
  }

  const before = antes && !Number.isNaN(Date.parse(antes)) ? new Date(antes).toISOString() : null;
  const data = await loadCommunity(course.id, { isAdmin, before, viewerId: profile.id });
  if ("error" in data) {
    return (
      <div className="space-y-4">
        {back}
        <div className="card text-sm text-red-700">{isAdmin ? data.error : "La comunidad aún no está disponible."}</div>
      </div>
    );
  }
  const { posts, authors, mutedIds, viewerMuted, hasMore, oldest } = data;

  const Post = ({ post, reply }: { post: CommunityPost; reply?: boolean }) => {
    const a: CommunityAuthor = authors.get(post.user_id) ?? { id: post.user_id, name: "Alumno", isTeam: false };
    const mine = post.user_id === profile.id;
    return (
      <div className={`flex gap-3 ${post.hidden ? "opacity-60" : ""}`}>
        <div
          className={`grid shrink-0 place-items-center rounded-full font-semibold ${reply ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm"} ${a.isTeam ? "bg-brand text-white" : "bg-brand-soft text-brand"}`}
          aria-hidden
        >
          {initials(a.name)}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-semibold">{a.name}</span>
            {a.isTeam && <Badge tone="life">Bioinstituto Erik Arias</Badge>}
            {post.pinned && <Badge tone="warn">Fijada</Badge>}
            {post.hidden && <Badge tone="bad">Oculta para los alumnos</Badge>}
            {isAdmin && mutedIds.has(post.user_id) && <Badge tone="bad">Silenciado</Badge>}
            <span className="text-xs text-black/40">{fmtDate(post.created_at, true)}</span>
            {isAdmin && a.email && <span className="text-xs text-black/40">· {a.email}</span>}
          </div>
          <PlainText text={post.body} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
            {(mine || isAdmin) && (
              <form action={deletePost.bind(null, post.id)}>
                <ConfirmButton message={reply ? "¿Borrar esta respuesta?" : "¿Borrar esta publicación y sus respuestas?"} className="text-black/50 hover:text-red-700">
                  Borrar
                </ConfirmButton>
              </form>
            )}
            {isAdmin && (
              <>
                {!reply && (
                  <form action={moderatePost.bind(null, post.id, post.pinned ? "unpin" : "pin")}>
                    <button className="text-black/50 hover:text-black">{post.pinned ? "Quitar de fijadas" : "Fijar arriba"}</button>
                  </form>
                )}
                <form action={moderatePost.bind(null, post.id, post.hidden ? "show" : "hide")}>
                  <button className="text-black/50 hover:text-black">{post.hidden ? "Mostrar" : "Ocultar"}</button>
                </form>
                {!a.isTeam && (
                  <form action={setMuted.bind(null, course.id, post.user_id, !mutedIds.has(post.user_id))}>
                    {mutedIds.has(post.user_id) ? (
                      <button className="text-black/50 hover:text-black">Quitar silencio</button>
                    ) : (
                      <ConfirmButton message={`¿Silenciar a ${a.name}? Podrá leer, pero no publicar en esta comunidad.`} className="text-black/50 hover:text-red-700">
                        Silenciar autor
                      </ConfirmButton>
                    )}
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <AutoRefresh />
      <div>
        {back}
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="h1">Chat. Comunidad del curso</h1>
          {course.community_enabled === false && <Badge tone="bad">Cerrada para los alumnos</Badge>}
        </div>
        <p className="mt-1 text-sm text-black/60">
          Espacio para las personas inscritas en <strong>{course.title}</strong>: comparte dudas, experiencias y avances. Sé respetuoso; el equipo modera las publicaciones.
        </p>
      </div>

      {isAdmin && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-brand/20 bg-brand-soft text-sm">
          <span>
            <b>Modo moderador.</b> Ves también lo oculto y los correos. Puedes fijar, ocultar, borrar o silenciar a alguien.
          </span>
          <form action={setCommunityEnabled.bind(null, course.id, course.community_enabled === false)}>
            <button className="btn-secondary">{course.community_enabled === false ? "Abrir comunidad" : "Cerrar comunidad"}</button>
          </form>
        </div>
      )}

      {!before && (
        <section className="card">
          {viewerMuted && !isAdmin ? (
            <p className="text-sm text-black/60">Un moderador pausó tus publicaciones en esta comunidad. Puedes seguir leyendo.</p>
          ) : (
            <Composer
              action={createPost.bind(null, course.id, null)}
              placeholder={isAdmin ? "Escribe un aviso o una publicación para el grupo…" : "Escribe tu pregunta, comentario o experiencia…"}
              button="Publicar"
            />
          )}
        </section>
      )}

      {posts.length === 0 ? (
        <p className="card text-sm text-black/60">Aún no hay publicaciones. ¡Sé la primera persona en escribir!</p>
      ) : (
        <ul className="space-y-3">
          {posts.map((p) => (
            <li key={p.id} className={`card space-y-3 ${p.pinned ? "border-amber-200" : ""}`}>
              <Post post={p} />
              {p.replies.length > 0 && (
                <ul className="ml-6 space-y-3 border-l border-black/10 pl-4 sm:ml-12">
                  {p.replies.map((r) => (
                    <li key={r.id}>
                      <Post post={r} reply />
                    </li>
                  ))}
                </ul>
              )}
              {(!viewerMuted || isAdmin) && (
                <div className="ml-6 sm:ml-12">
                  <ReplyToggle count={p.replies.length}>
                    <Composer action={createPost.bind(null, course.id, p.id)} placeholder="Escribe tu respuesta…" button="Responder" compact />
                  </ReplyToggle>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex justify-between text-sm">
        {before ? <Link href={`/cursos/${slug}/comunidad`} className="link">← Lo más reciente</Link> : <span />}
        {hasMore && oldest && (
          <Link href={`/cursos/${slug}/comunidad?antes=${encodeURIComponent(oldest)}`} className="link">
            Publicaciones anteriores →
          </Link>
        )}
      </div>
    </div>
  );
}

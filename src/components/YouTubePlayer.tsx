import { embedUrl } from "@/lib/youtube";

/**
 * Reproductor dentro de la plataforma. Usa youtube-nocookie y oculta los
 * videos relacionados. La franja superior transparente evita que el clic en el
 * título lleve al alumno a YouTube. (No impide que alguien copie el enlace:
 * para eso se requiere Vimeo/Bunny con restricción de dominio.)
 */
export function YouTubePlayer({ id, title }: { id: string; title: string }) {
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black shadow">
      <iframe
        src={embedUrl(id)}
        title={title}
        className="absolute inset-0 h-full w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <div className="absolute inset-x-0 top-0 h-14" aria-hidden />
    </div>
  );
}

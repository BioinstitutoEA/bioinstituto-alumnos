const ID = /^[A-Za-z0-9_-]{11}$/;

/** Acepta un ID o cualquier enlace de YouTube (watch, youtu.be, embed, shorts, live). */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (ID.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
    if (host === "youtu.be") {
      const id = u.pathname.slice(1).split("/")[0];
      return ID.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const v = u.searchParams.get("v");
      if (v && ID.test(v)) return v;
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch {
    /* no es URL */
  }
  return null;
}

/**
 * Lista pegada por el admin, una clase por línea:
 *   "Clase 1: Introducción | https://youtu.be/xxxx"   o   "https://youtu.be/xxxx"
 */
export function parseLessonLines(text: string): { title: string | null; youtubeId: string | null; line: string }[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const urlMatch = line.match(/https?:\/\/\S+/);
      const ref = urlMatch ? urlMatch[0] : line.split(/\s*\|\s*|\t/).pop() || "";
      const youtubeId = parseYouTubeId(ref);
      let title = urlMatch ? line.replace(urlMatch[0], "") : line.replace(ref, "");
      title = title.replace(/[\s|\t\-–—:]+$/, "").replace(/^[\s|\t\-–—:]+/, "").trim();
      return { title: title || null, youtubeId, line };
    });
}

export function embedUrl(id: string) {
  const params = new URLSearchParams({ rel: "0", modestbranding: "1", playsinline: "1", iv_load_policy: "3" });
  return `https://www.youtube-nocookie.com/embed/${id}?${params}`;
}

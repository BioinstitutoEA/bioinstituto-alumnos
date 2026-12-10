import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Descarga de un material. La consulta usa la sesión del alumno: la base de datos solo devuelve el material
 * si tiene acceso vigente, ya es visible y su módulo ya abrió. Luego se genera un enlace temporal (1 minuto).
 */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL(`/login?next=/cursos/${slug}`, req.url));

  const { data: m } = await supabase.from("course_materials").select("file_path, file_name").eq("id", id).maybeSingle();
  if (!m) return new NextResponse("Este material no está disponible para tu cuenta.", { status: 404 });

  const { data, error } = await createAdminClient().storage.from("materiales").createSignedUrl(m.file_path, 60, { download: m.file_name });
  if (error || !data) return new NextResponse("No se pudo preparar la descarga. Intenta de nuevo.", { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}

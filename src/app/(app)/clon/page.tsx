import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getCloneStatus, membershipHref } from "@/lib/clone/access";
import { claudeConfigured } from "@/lib/clone/claude";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CloneConversation, CloneMessage } from "@/lib/types";
import { acceptCloneTerms } from "./actions";
import { ChatClient } from "./ChatClient";

export const metadata = { title: "Pregúntale a Erik (Clon IA de Erik Arias)" };
export const dynamic = "force-dynamic";

export default async function ClonePage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c } = await searchParams;
  const { profile } = await requireUser();
  const status = await getCloneStatus(profile.id, profile.role);
  const { settings } = status;
  const available = claudeConfigured() && (settings.enabled || status.isAdmin);

  if (!available) {
    return (
      <div className="card mx-auto max-w-xl space-y-2 text-center">
        <h1 className="h2">Pregúntale a Erik estará disponible muy pronto</h1>
        <p className="text-sm text-black/60">Estamos terminando de prepararlo. Vuelve en unos días.</p>
      </div>
    );
  }

  if (!profile.clone_terms_at) {
    return (
      <div className="card mx-auto max-w-2xl space-y-4">
        <h1 className="h1">Antes de empezar</h1>
        <div className="space-y-3 text-sm text-black/70">
          <p>
            Vas a conversar con <strong>Pregúntale a Erik (Clon IA de Erik Arias)</strong>: una inteligencia artificial entrenada con sus enseñanzas, que responde
            con su enfoque y su forma de hablar. <strong>No es Erik en persona.</strong>
          </p>
          <p>
            Sus respuestas son orientación emocional y educativa. <strong>No son un diagnóstico médico</strong> ni sustituyen la atención de
            un médico o psicólogo. No dejes ni cambies ningún tratamiento por lo que te diga el clon.
          </p>
          <p>
            Si tienes una emergencia, llama al <strong>911</strong>. Si estás pensando en hacerte daño, llama a la Línea de la Vida:{" "}
            <strong>800 911 2000</strong> (gratuita, 24 horas).
          </p>
          <p>Tus conversaciones se guardan en tu cuenta. El equipo de Bioinstituto Erik Arias puede revisarlas para mejorar el servicio.</p>
        </div>
        <form action={acceptCloneTerms} className="space-y-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required className="mt-1" />
            <span>
              Entiendo y acepto estas condiciones, el <a href="/legal/privacidad" target="_blank" className="link">aviso de privacidad</a> y
              los <a href="/legal/terminos" target="_blank" className="link">términos</a>.
            </span>
          </label>
          <button className="btn-primary">Empezar mi consulta</button>
        </form>
      </div>
    );
  }

  const admin = createAdminClient();
  const { data: convs } = await admin
    .from("clone_conversations")
    .select("*")
    .eq("user_id", profile.id)
    .order("updated_at", { ascending: false })
    .limit(50);
  const conversations = (convs ?? []) as CloneConversation[];
  const active = c ? conversations.find((x) => x.id === c) : undefined;
  if (c && !active) notFound();

  let messages: Pick<CloneMessage, "id" | "role" | "content">[] = [];
  if (active) {
    const { data } = await admin.from("clone_messages").select("id, role, content").eq("conversation_id", active.id).order("created_at");
    messages = data ?? [];
  }

  // ¿Puede escribir en esta pantalla?
  let blocked: null | "free_used" | "free_limit" | "membership" = null;
  if (!status.unlimited) {
    if (!active) blocked = status.freeConversation ? "free_used" : null;
    else if (!active.is_free) blocked = "membership";
    else if (status.freeMessagesLeft <= 0) blocked = "free_limit";
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
      <aside className="space-y-3">
        <Link href="/clon" className="btn-primary w-full">+ Nueva consulta</Link>
        <div className="card p-2">
          <p className="px-2 pt-1 pb-2 text-xs font-medium tracking-wide text-black/50 uppercase">Mis consultas</p>
          <ul className="space-y-0.5">
            {conversations.map((x) => (
              <li key={x.id}>
                <Link
                  href={`/clon?c=${x.id}`}
                  className={`block truncate rounded-lg px-2 py-1.5 text-sm hover:bg-black/5 ${x.id === active?.id ? "bg-brand-soft font-medium text-brand" : ""}`}
                >
                  {x.title}
                  {x.is_free && <span className="ml-1 text-xs text-black/40">· gratis</span>}
                </Link>
              </li>
            ))}
            {conversations.length === 0 && <li className="px-2 pb-2 text-sm text-black/50">Aún no tienes consultas.</li>}
          </ul>
        </div>
        <p className="px-1 text-xs text-black/50">
          {status.isAdmin
            ? "Administrador: uso sin límite."
            : status.isMember
              ? "Tu membresía incluye consultas ilimitadas."
              : status.freeConversation
                ? `Consulta gratuita: te quedan ${status.freeMessagesLeft} de ${settings.free_messages} mensajes.`
                : `Tienes 1 consulta gratuita (hasta ${settings.free_messages} mensajes).`}
        </p>
      </aside>

      <ChatClient
        key={active?.id ?? "nueva"}
        conversationId={active?.id ?? null}
        initialMessages={messages}
        welcome={settings.welcome || "Hola, soy Pregúntale a Erik, el clon de inteligencia artificial de Erik Arias. Cuéntame qué estás viviendo o qué síntoma te preocupa, y desde cuándo."}
        blocked={blocked}
        membershipHref={await membershipHref(settings)}
        freeLeft={status.unlimited ? null : status.freeMessagesLeft}
      />
    </div>
  );
}

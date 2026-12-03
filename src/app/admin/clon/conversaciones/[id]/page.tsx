import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/Badge";
import { requireAdmin } from "@/lib/auth";
import { estimateCostUsd } from "@/lib/clone/claude";
import { fmtDate } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CloneConversation, CloneMessage } from "@/lib/types";

export const metadata = { title: "Consulta del clon" };

export default async function CloneConversationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const admin = createAdminClient();
  const [{ data: conv }, { data: msgs }] = await Promise.all([
    admin.from("clone_conversations").select("*, profile:profiles(id, full_name, email)").eq("id", id).maybeSingle(),
    admin.from("clone_messages").select("*").eq("conversation_id", id).order("created_at"),
  ]);
  if (!conv) notFound();
  const c = conv as CloneConversation & { profile: { id: string; full_name: string; email: string } | null };
  const messages = (msgs ?? []) as CloneMessage[];
  const cost = messages.reduce((n, m) => n + estimateCostUsd(m), 0);

  return (
    <div className="space-y-4">
      <Link href="/admin/clon" className="link text-sm">← Clon de Erik</Link>
      <section className="card space-y-1">
        <h1 className="h2">{c.title}</h1>
        <p className="text-sm text-black/60">
          {c.profile ? <Link href={`/admin/alumnos/${c.profile.id}`} className="link">{c.profile.full_name || c.profile.email}</Link> : "—"} ·{" "}
          {fmtDate(c.created_at, true)} · {c.is_free ? <Badge tone="warn">Consulta gratis</Badge> : <Badge tone="ok">Miembro</Badge>} · costo aprox. US${" "}
          {cost.toFixed(3)}
        </p>
      </section>
      <section className="card space-y-3">
        {messages.map((m) => (
          <div key={m.id} className={`rounded-lg p-3 text-sm ${m.role === "user" ? "bg-brand-soft" : "bg-black/[0.03]"}`}>
            <div className="mb-1 text-xs font-medium text-black/50">
              {m.role === "user" ? "Persona" : `Clon${m.model ? ` · ${m.model}` : ""}`} · {fmtDate(m.created_at, true)}
            </div>
            <p className="whitespace-pre-wrap">{m.content}</p>
          </div>
        ))}
        {messages.length === 0 && <p className="text-sm text-black/50">Sin mensajes.</p>}
      </section>
    </div>
  );
}

import type Anthropic from "@anthropic-ai/sdk";
import { NextResponse, type NextRequest } from "next/server";
import { getCloneStatus } from "@/lib/clone/access";
import { claudeConfigured, CLONE_MODEL, friendlyClaudeError, streamCloneReply } from "@/lib/clone/claude";
import { buildSystemPrompt, REFUSAL_TEXT } from "@/lib/clone/prompt";
import { SEARCH_TOOL, SEARCH_TOOL_NAME, searchLibrary } from "@/lib/clone/search";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { CloneConversation, CloneDocument, CloneMessage, Profile } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_CHARS = 4000;
/** Búsquedas en la biblioteca por respuesta. */
const MAX_SEARCHES = 3;

/** Respuesta de error que la pantalla del chat sabe mostrar. */
function fail(status: number, code: string, error: string) {
  return NextResponse.json({ code, error }, { status });
}

/**
 * POST { conversationId?, message?, retry? }
 * Devuelve líneas JSON (NDJSON): {"t":"texto"} mientras escribe, {"replace":"texto"} si hay que
 * reemplazar lo escrito, y al final {"done":true,"conversationId":"..."} o {"error":"..."}.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail(401, "auth", "Tu sesión terminó. Vuelve a entrar.");

  const body = (await request.json().catch(() => ({}))) as { conversationId?: string; message?: string; retry?: boolean };
  const text = String(body.message ?? "").trim();
  if (!body.retry && !text) return fail(400, "empty", "Escribe tu pregunta.");
  if (text.length > MAX_CHARS) return fail(400, "long", `Tu mensaje es muy largo (máximo ${MAX_CHARS} caracteres).`);

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("*").eq("id", user.id).single<Profile>();
  if (!profile) return fail(401, "auth", "Tu sesión terminó. Vuelve a entrar.");

  const status = await getCloneStatus(user.id, profile.role);
  const { settings } = status;
  if (!claudeConfigured()) return fail(503, "off", "El clon todavía no está disponible.");
  if (!settings.enabled && !status.isAdmin) return fail(503, "off", "El clon todavía no está disponible. Vuelve pronto.");
  if (!profile.clone_terms_at) return fail(403, "terms", "Primero acepta las condiciones de uso.");

  // ---------- Conversación ----------
  let conv: CloneConversation | null = null;
  if (body.conversationId) {
    const { data } = await admin
      .from("clone_conversations")
      .select("*")
      .eq("id", body.conversationId)
      .eq("user_id", user.id)
      .maybeSingle<CloneConversation>();
    if (!data) return fail(404, "missing", "No encontramos esa consulta.");
    conv = data;
  } else {
    if (body.retry) return fail(400, "empty", "Escribe tu pregunta.");
    if (!status.unlimited && status.freeConversation) {
      return fail(402, "free_used", "Ya usaste tu consulta gratuita.");
    }
    const { data, error } = await admin
      .from("clone_conversations")
      .insert({ user_id: user.id, title: text.replace(/\s+/g, " ").slice(0, 70), is_free: !status.unlimited })
      .select("*")
      .single<CloneConversation>();
    if (error) {
      if (error.code === "23505") return fail(402, "free_used", "Ya usaste tu consulta gratuita.");
      return fail(500, "db", "No se pudo iniciar la consulta.");
    }
    conv = data;
  }

  const { data: history } = await admin
    .from("clone_messages")
    .select("role, content")
    .eq("conversation_id", conv.id)
    .order("created_at");
  const past = (history ?? []) as Pick<CloneMessage, "role" | "content">[];
  const userCount = past.filter((m) => m.role === "user").length;

  // ---------- Límites ----------
  if (text) {
    if (status.unlimited) {
      if (!status.isAdmin && status.dailyUsed >= settings.member_daily_messages) {
        return fail(429, "daily", "Llegaste al máximo de mensajes por hoy. Mañana puedes seguir con tu consulta.");
      }
    } else if (!conv.is_free) {
      return fail(402, "membership", "Tu membresía no está vigente. Renuévala para seguir con esta consulta.");
    } else if (userCount >= settings.free_messages) {
      return fail(402, "free_limit", "Terminó tu consulta gratuita.");
    }
    if (past.length + 2 > settings.conversation_max_messages) {
      return fail(409, "too_long", "Esta consulta ya es muy larga. Empieza una nueva para seguir.");
    }
    const { error } = await admin.from("clone_messages").insert({ conversation_id: conv.id, user_id: user.id, role: "user", content: text });
    if (error) return fail(500, "db", "No se pudo guardar tu mensaje.");
    past.push({ role: "user", content: text });
  } else if (past.at(-1)?.role !== "user") {
    return fail(400, "nothing", "No hay nada pendiente de responder.");
  }

  // ---------- Llamada a Claude ----------
  // Solo los textos "siempre presentes" van en las instrucciones; la biblioteca se consulta con la herramienta de búsqueda.
  const { data: docs } = await admin
    .from("clone_documents")
    .select("title, content")
    .eq("enabled", true)
    .eq("mode", "prompt")
    .order("position")
    .order("created_at");
  const system = buildSystemPrompt(settings, (docs ?? []) as Pick<CloneDocument, "title" | "content">[]);
  const messages: Anthropic.Beta.BetaMessageParam[] = past.map((m) => ({ role: m.role, content: m.content }));
  const conversationId = conv.id;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      let streamed = "";
      const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      try {
        let final: Anthropic.Beta.BetaMessage | null = null;
        // Cada vuelta: el clon responde o pide buscar en la biblioteca. Se agrega su respuesta tal cual
        // (incluido su razonamiento) y los resultados, sin editar lo anterior.
        for (let round = 0; ; round++) {
          // Las herramientas no cambian entre vueltas (cambiarlas rompería el caché y el razonamiento guardado).
          const reply = streamCloneReply(system, messages, [SEARCH_TOOL]);
          for await (const event of reply) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
              streamed += event.delta.text;
              send({ t: event.delta.text });
            }
          }
          final = await reply.finalMessage();
          usage.input += final.usage.input_tokens ?? 0;
          usage.output += final.usage.output_tokens ?? 0;
          usage.cacheRead += final.usage.cache_read_input_tokens ?? 0;
          usage.cacheWrite += final.usage.cache_creation_input_tokens ?? 0;
          if (final.stop_reason !== "tool_use") break;

          const calls = final.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
          messages.push({ role: "assistant", content: final.content });
          send({ s: "Revisando mi material…" });
          const results = await Promise.all(
            calls.map(async (c): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
              const query = (c.input as { consulta?: unknown } | null)?.consulta;
              if (c.name !== SEARCH_TOOL_NAME || typeof query !== "string" || !query.trim()) {
                return { type: "tool_result", tool_use_id: c.id, content: "Consulta inválida: manda {\"consulta\": \"palabras clave\"}.", is_error: true };
              }
              if (round >= MAX_SEARCHES) {
                return { type: "tool_result", tool_use_id: c.id, content: "Ya no hay más búsquedas en esta respuesta. Responde con lo que encontraste.", is_error: true };
              }
              try {
                return { type: "tool_result", tool_use_id: c.id, content: await searchLibrary(query.slice(0, 300)) };
              } catch (e) {
                console.error("clone search", e);
                return { type: "tool_result", tool_use_id: c.id, content: "La biblioteca no respondió. Responde con los principios generales del PEA.", is_error: true };
              }
            }),
          );
          messages.push({ role: "user", content: results });
          if (round > MAX_SEARCHES) break; // tope de seguridad: no más vueltas
        }

        let answer: string;
        if (!final || final.stop_reason === "refusal") {
          answer = REFUSAL_TEXT; // se descarta cualquier texto parcial
        } else {
          answer = final.content
            .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
            .map((b) => b.text)
            .join("")
            .trim();
          if (!answer) answer = REFUSAL_TEXT;
        }
        if (answer !== streamed.trim()) send({ replace: answer });

        await admin.from("clone_messages").insert({
          conversation_id: conversationId,
          user_id: user.id,
          role: "assistant",
          content: answer,
          model: final?.model ?? CLONE_MODEL,
          input_tokens: usage.input,
          output_tokens: usage.output,
          cache_read_tokens: usage.cacheRead,
          cache_write_tokens: usage.cacheWrite,
        });
        await admin.from("clone_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
        send({ done: true, conversationId });
      } catch (err) {
        console.error("clone chat", CLONE_MODEL, err);
        send({ error: friendlyClaudeError(err), conversationId, retry: true });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

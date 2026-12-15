import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/** Modelo del clon. Se puede cambiar con la variable CLONE_MODEL en Netlify. */
export const CLONE_MODEL = process.env.CLONE_MODEL || "claude-opus-5-5";

/**
 * Profundidad de razonamiento. "low" responde rápido (importante para que Netlify no corte la respuesta)
 * y es suficiente para conversar; se puede subir a "medium" con la variable CLONE_EFFORT.
 */
const EFFORTS = ["low", "medium", "high"] as const;
type Effort = (typeof EFFORTS)[number];
export const CLONE_EFFORT: Effort = (EFFORTS as readonly string[]).includes(process.env.CLONE_EFFORT ?? "")
  ? (process.env.CLONE_EFFORT as Effort)
  : "low";

/** Tope de tokens por respuesta (incluye el razonamiento): controla costo y tiempo de cada mensaje. */
const MAX_TOKENS = 8000;

export function claudeConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
function anthropic() {
  if (!client) client = new Anthropic(); // lee ANTHROPIC_API_KEY del entorno
  return client;
}

/**
 * Pide la respuesta del clon en streaming.
 * - El system prompt (reglas + documento maestro + textos fijos) y la herramienta de búsqueda se guardan en caché
 *   para que cada mensaje cueste menos.
 * - Si los filtros de seguridad del modelo rechazan la petición, la API reintenta sola con el modelo
 *   de respaldo que Anthropic recomienda (fallbacks: "default").
 */
export function streamCloneReply(system: string, messages: Anthropic.Beta.BetaMessageParam[], tools: Anthropic.Beta.BetaToolUnion[] = []) {
  return anthropic().beta.messages.stream({
    model: CLONE_MODEL,
    max_tokens: MAX_TOKENS,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: CLONE_EFFORT },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    cache_control: { type: "ephemeral" }, // también guarda en caché la conversación hasta el último mensaje
    tools,
    messages,
  });
}

/** Mensaje de error entendible para el usuario. */
export function friendlyClaudeError(err: unknown) {
  if (err instanceof Anthropic.RateLimitError) return "Hay muchas consultas en este momento. Intenta de nuevo en un minuto.";
  if (err instanceof Anthropic.AuthenticationError) return "El clon no está bien configurado (llave de Anthropic). Avísale al equipo.";
  if (err instanceof Anthropic.BadRequestError) return "No se pudo procesar este mensaje. Intenta escribirlo de otra forma.";
  if (err instanceof Anthropic.InternalServerError) return "El servicio de IA tuvo un problema. Intenta de nuevo.";
  if (err instanceof Anthropic.APIConnectionError) return "Se perdió la conexión con el servicio de IA. Intenta de nuevo.";
  if (err instanceof Anthropic.APIError) return "El servicio de IA no respondió. Intenta de nuevo.";
  return "Algo salió mal. Intenta de nuevo.";
}

/**
 * Costo aproximado en dólares con los precios de Claude Opus 5.5 (por millón de tokens):
 * entrada $4, salida $20, escritura de caché $5, lectura de caché $0.20. Verifica los precios vigentes en anthropic.com/pricing.
 */
export function estimateCostUsd(u: { input_tokens: number; output_tokens: number; cache_read_tokens: number; cache_write_tokens: number }) {
  const n = (x: number) => Number(x) || 0;
  return (n(u.input_tokens) * 4 + n(u.output_tokens) * 20 + n(u.cache_write_tokens) * 5 + n(u.cache_read_tokens) * 0.2) / 1_000_000;
}

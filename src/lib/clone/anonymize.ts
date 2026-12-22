// Sin "server-only": también lo usa la función de fondo de Netlify (netlify/functions/clon-drive-background.mts).
import Anthropic from "@anthropic-ai/sdk";
import { scrubNames, type Chunk } from "./chunk";

/**
 * Quita los datos personales de los consultantes de las transcripciones de sesiones y clases
 * antes de guardarlas en la biblioteca. Lo que dice Erik (su método, sus preguntas, sus explicaciones)
 * se conserva; lo que identifica al consultante se reemplaza o se generaliza.
 *
 * Usa Claude Haiku 5.5: es una tarea sencilla y repetitiva, y cuesta alrededor de 1 centavo de dólar por sesión.
 * Se puede cambiar con la variable CLONE_ANON_MODEL.
 */
const MODEL = process.env.CLONE_ANON_MODEL || "claude-haiku-5-5";
const CONCURRENCY = 16;

const SYSTEM = `Recibes un fragmento de la transcripción de una sesión o clase de Erik Arias (biodescodificación, Protocolo Erik Arias). El fragmento va a la biblioteca de su clon digital, que aprende cómo Erik lleva una consulta. Tu trabajo es quitar los datos personales de los consultantes o alumnos, sin perder nada de la enseñanza de Erik.

Devuelve el mismo fragmento, con el mismo formato ("Erik: …", "Consultante: …"), aplicando esto:
- Lo que dice Erik se conserva casi literal: sus explicaciones, preguntas, analogías, confrontaciones, ejercicios y conclusiones. Solo quita de sus frases los nombres y datos identificables del consultante.
- Reemplaza cualquier nombre de persona que no sea Erik (consultantes, familiares, parejas, amigos, también nombres mal transcritos o apodos) por su papel: [consultante], [su mamá], [su pareja], [su hijo], [una amiga], etc.
- Reemplaza lugares, empresas, escuelas, fechas exactas, edades exactas, teléfonos, correos, redes sociales, montos y cualquier dato que permita identificar a alguien por algo genérico: [una ciudad], [su trabajo], [hace unos años], [unos 40 años].
- Conserva el síntoma, la enfermedad, las emociones, el tipo de vivencia y la estructura familiar en términos generales (por ejemplo "su papá se fue de la casa cuando era niña"), porque así se entiende el método. Quita detalles muy íntimos o únicos que no aporten a entender el método.
- Puedes resumir lo que dice el consultante si es largo, pero no inventes nada.
- Si el fragmento no tiene datos personales, devuélvelo igual.
- Responde solo con el fragmento, sin comentarios.`;

let client: Anthropic | null = null;
// Cada fragmento tarda unos segundos; si uno se cuelga, se corta a los 15 s para no pasar el límite de la tarea programada.
const anthropic = () => (client ??= new Anthropic({ timeout: 15_000, maxRetries: 1 }));

async function anonymizeOne(text: string) {
  const res = await anthropic().messages.create({
    model: MODEL,
    max_tokens: 8000,
    thinking: { type: "adaptive" },
    output_config: { effort: "low" },
    system: SYSTEM,
    messages: [{ role: "user", content: `<fragmento>\n${text}\n</fragmento>` }],
  });
  if (res.stop_reason === "refusal") throw new Error("la IA no quiso procesar un fragmento");
  if (res.stop_reason === "max_tokens") throw new Error("un fragmento quedó incompleto");
  const out = res.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .replace(/^\s*<\/?fragmento>\s*/g, "")
    .replace(/\s*<\/fragmento>\s*$/g, "")
    .trim();
  if (!out) throw new Error("la IA devolvió un fragmento vacío");
  return out;
}

/**
 * Anonimiza fichas de a varias a la vez. Si alguna falla, falla todo: nunca se guarda un texto sin anonimizar.
 * El título de la ficha también se limpia con los nombres conocidos.
 */
export async function anonymizeChunks(chunks: Chunk[], names: string[] = []) {
  const out: Chunk[] = new Array(chunks.length);
  for (let i = 0; i < chunks.length; i += CONCURRENCY) {
    const part = await Promise.all(chunks.slice(i, i + CONCURRENCY).map((c) => anonymizeOne(c.content)));
    part.forEach((content, j) => (out[i + j] = { heading: scrubNames(chunks[i + j].heading, names), content }));
  }
  return out;
}

export function anonymizerConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

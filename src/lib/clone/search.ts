import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { tierLabel } from "./tiers";

export const SEARCH_TOOL_NAME = "buscar_en_biblioteca";

/** Herramienta que el clon usa para buscar en la biblioteca de Erik. */
export const SEARCH_TOOL: Anthropic.Beta.BetaTool = {
  name: SEARCH_TOOL_NAME,
  description:
    "Busca en la biblioteca de Erik Arias (su diccionario El código de la enfermedad, sus libros y manuales, transcripciones de sus clases y videos, textos de Nueva Medicina Germánica y diccionarios de otros autores). Devuelve los fragmentos más relevantes, ordenados por nivel de la jerarquía de fuentes. Úsala antes de responder sobre cualquier síntoma, enfermedad, órgano, conflicto o concepto del PEA.",
  input_schema: {
    type: "object",
    properties: {
      consulta: {
        type: "string",
        description: "Palabras clave en español: el síntoma o concepto y sus sinónimos, p. ej. \"gastritis estómago dispepsia úlcera\".",
      },
    },
    required: ["consulta"],
    additionalProperties: false,
  },
  strict: true,
  eager_input_streaming: true,
};

type Hit = { document_title: string; tier: number; heading: string; content: string; rank: number };

/** Ejecuta la búsqueda y devuelve el texto que recibe el modelo. */
export async function searchLibrary(query: string) {
  const { data, error } = await createAdminClient().rpc("clone_search", { p_query: query, p_limit: 11 });
  if (error) throw new Error(`clone_search: ${error.message}`);
  const hits = (data ?? []) as Hit[];
  if (!hits.length) return "Sin resultados para esa búsqueda. Prueba con sinónimos o con el órgano relacionado.";
  return hits
    .map(
      (h) =>
        `<fragmento fuente="${h.document_title.replace(/"/g, "'")}" nivel="${tierLabel(h.tier)}"${h.heading ? ` tema="${h.heading.replace(/"/g, "'")}"` : ""}>\n${h.content.trim()}\n</fragmento>`,
    )
    .join("\n\n");
}


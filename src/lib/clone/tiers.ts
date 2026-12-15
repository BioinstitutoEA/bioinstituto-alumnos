/** Niveles de la jerarquía de fuentes del documento maestro de Erik (de mayor a menor peso). */
export const TIERS = [
  { value: 1, label: "Obra de Erik", hint: "El código de la enfermedad, sus libros y manuales" },
  { value: 2, label: "Clases y videos de Erik", hint: "Transcripciones de YouTube, diplomados y certificaciones" },
  { value: 3, label: "Nueva Medicina Germánica", hint: "Leyes Biológicas y textos de Hamer" },
  { value: 4, label: "Otros autores (solo apoyo)", hint: "Diccionarios y tratados que no son de Erik" },
] as const;

export function tierLabel(tier: number) {
  return TIERS.find((t) => t.value === tier)?.label ?? "Material";
}

/** Archivos que nunca entran a la biblioteca: sesiones con datos de consultantes y archivos internos (empiezan con "_"). */
export const PRIVATE_NAME = /sesi[oó]n(es)?\s+(personal|familiar|individual|privada)|consulta\s+personal|^_/i;

/** Título de un archivo: sin extensión ni el prefijo "Transcripción de". */
export const baseName = (name: string) => name.replace(/\.[^.]+$/, "").replace(/^Transcripci[oó]n de\s+/i, "").trim();

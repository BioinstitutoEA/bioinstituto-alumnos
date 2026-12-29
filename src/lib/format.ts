export const TIMEZONE = process.env.NEXT_PUBLIC_TIMEZONE || "America/Mexico_City";

export function fmtDate(value: string | null | undefined, withTime = false): string {
  if (!value) return "—";
  // Fechas "YYYY-MM-DD" (sin hora) se muestran tal cual, sin desfase de zona.
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = new Date(isDateOnly ? `${value}T12:00:00Z` : value);
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime && !isDateOnly ? { hour: "numeric", minute: "2-digit" } : {}),
    timeZone: isDateOnly ? "UTC" : TIMEZONE,
  }).format(d);
}

/** Convierte un timestamptz a "YYYY-MM-DD" en la zona horaria del instituto (para <input type=date>). */
export function toDateInput(value: string | null | undefined): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(new Date(value));
}

/** Convierte un timestamptz a "YYYY-MM-DDTHH:mm" en la zona del instituto (para <input type=datetime-local>). */
export function toDateTimeInput(value: string | null | undefined): string {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** "YYYY-MM-DD" → fin de ese día en la zona del instituto (Postgres entiende el nombre de zona). */
export function endOfDayInTz(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return `${date} 23:59:59 ${TIMEZONE}`;
}

/** "YYYY-MM-DDTHH:mm" (hora local del instituto) → valor para timestamptz. */
export function localDateTimeInTz(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  return `${value.replace("T", " ")}:00 ${TIMEZONE}`;
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function money(amount: number | null, currency: string) {
  if (amount == null) return "—";
  const noCents = currency.toUpperCase() === "COP" && Number.isInteger(amount);
  return new Intl.NumberFormat("es-MX", { style: "currency", currency, ...(noCents ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}) }).format(amount);
}

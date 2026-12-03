import "server-only";

/**
 * Acceso de solo lectura a la API de Wix con una API key del sitio erikarias.com.
 * Docs: https://dev.wix.com/docs/go-headless/authentication/admin/make-rest-api-calls-with-an-api-key
 * Permisos que necesita la key: leer pedidos de Pricing Plans y leer contactos.
 */
const BASE = "https://www.wixapis.com";

export function wixConfigured() {
  return !!(process.env.WIX_API_KEY && process.env.WIX_SITE_ID);
}

async function wix<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  if (!wixConfigured()) throw new Error("Falta configurar WIX_API_KEY y WIX_SITE_ID en Netlify.");
  const res = await fetch(`${BASE}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: process.env.WIX_API_KEY!,
      "wix-site-id": process.env.WIX_SITE_ID!,
      "Content-Type": "application/json",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`Wix ${res.status} en ${path.split("?")[0]}: ${text.slice(0, 300)}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

// ---------- Tipos (solo los campos que usamos) ----------
// https://dev.wix.com/docs/api-reference/business-solutions/pricing-plans/orders/order-object

export type WixOrderStatus = "UNDEFINED" | "DRAFT" | "PENDING" | "ACTIVE" | "PAUSED" | "ENDED" | "CANCELED";
export type WixPaymentStatus = "UNDEFINED" | "PAID" | "REFUNDED" | "FAILED" | "UNPAID" | "PENDING" | "NOT_APPLICABLE";

type Duration = { count?: number; unit?: "UNDEFINED" | "DAY" | "WEEK" | "MONTH" | "YEAR" };

export type WixOrder = {
  id: string;
  planId: string;
  planName?: string;
  wixPayOrderId?: string;
  buyer?: { memberId?: string; contactId?: string };
  pricing?: {
    subscription?: { cycleDuration?: Duration; cycleCount?: number };
    singlePaymentForDuration?: Duration;
    singlePaymentUnlimited?: boolean;
    prices?: Array<{
      duration?: { cycleFrom?: number; numberOfCycles?: number };
      price?: { total?: string; currency?: string };
    }>;
  };
  type?: "UNDEFINED" | "ONLINE" | "OFFLINE" | "EXTERNAL";
  status: WixOrderStatus;
  autoRenewCanceled?: boolean;
  cancellation?: { requestedDate?: string; cause?: string; effectiveAt?: "UNDEFINED" | "IMMEDIATELY" | "NEXT_PAYMENT_DATE" };
  lastPaymentStatus?: WixPaymentStatus;
  startDate?: string;
  endDate?: string;
  currentCycle?: { index?: number; startedDate?: string; endedDate?: string };
  createdDate?: string;
  updatedDate?: string;
};

export type WixPlan = { id: string; name: string; visibility?: string };

// ---------- Llamadas ----------

/** https://dev.wix.com/docs/api-reference/business-solutions/pricing-plans/orders/list-orders */
export async function listOrders(opts: { planIds: string[]; statuses: WixOrderStatus[]; offset?: number; sortByEndDesc?: boolean }) {
  const q = new URLSearchParams();
  opts.planIds.forEach((id) => q.append("planIds", id));
  opts.statuses.forEach((s) => q.append("orderStatuses", s));
  q.set("limit", "50");
  q.set("offset", String(opts.offset ?? 0));
  if (opts.sortByEndDesc) {
    q.set("sorting.fieldName", "endDate");
    q.set("sorting.order", "DESC");
  }
  const data = await wix<{ orders?: WixOrder[] }>(`/pricing-plans/v2/orders?${q}`);
  return data.orders ?? [];
}

/** Todas las páginas (máx. 50 por página). */
export async function listAllOrders(planIds: string[], statuses: WixOrderStatus[], maxPages = 40) {
  const all: WixOrder[] = [];
  for (let page = 0; page < maxPages; page++) {
    const batch = await listOrders({ planIds, statuses, offset: page * 50 });
    all.push(...batch);
    if (batch.length < 50) break;
  }
  return all;
}

/** https://dev.wix.com/docs/api-reference/business-solutions/pricing-plans/orders/get-order */
export async function getOrder(id: string) {
  try {
    const data = await wix<{ order?: WixOrder }>(`/pricing-plans/v2/orders/${encodeURIComponent(id)}`);
    return data.order ?? null;
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null;
    throw e;
  }
}

/** https://dev.wix.com/docs/api-reference/crm/members-contacts/contacts/contacts/contact-v4/get-contact */
export async function getContact(id: string) {
  const data = await wix<{
    contact?: {
      primaryInfo?: { email?: string; phone?: string };
      info?: { name?: { first?: string; last?: string } };
    };
  }>(`/contacts/v4/contacts/${encodeURIComponent(id)}`);
  const c = data.contact;
  return {
    email: c?.primaryInfo?.email?.trim().toLowerCase() || null,
    phone: c?.primaryInfo?.phone || null,
    fullName: [c?.info?.name?.first, c?.info?.name?.last].filter(Boolean).join(" ").trim(),
  };
}

/** https://dev.wix.com/docs/api-reference/business-solutions/pricing-plans/plans-v3/query-plans */
export async function listPlans(): Promise<WixPlan[]> {
  const plans: WixPlan[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 10; i++) {
    const body = { query: { cursorPaging: cursor ? { limit: 100, cursor } : { limit: 100 } } };
    const data = await wix<{ plans?: WixPlan[]; pagingMetadata?: { cursors?: { next?: string } } }>(
      "/pricing-plans/v3/plans/query",
      { method: "POST", body },
    );
    plans.push(...(data.plans ?? []).map((p) => ({ id: p.id, name: p.name, visibility: p.visibility })));
    cursor = data.pagingMetadata?.cursors?.next;
    if (!cursor) break;
  }
  return plans.sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/** Planes para el panel de admin; null si Wix no está configurado o no respondió. */
export async function loadWixPlansSafe(): Promise<WixPlan[] | null> {
  if (!wixConfigured()) return null;
  try {
    return await listPlans();
  } catch (e) {
    console.error("listPlans", e);
    return null;
  }
}

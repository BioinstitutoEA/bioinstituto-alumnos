import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCheckout } from "./fulfill";

/**
 * ¿Puede el comprador crear su contraseña ahí mismo, en la página de "pago confirmado"?
 * Solo si el pago está confirmado (hace menos de 7 días) y la cuenta es nueva: nunca ha entrado ni ha
 * activado su correo. Así nadie puede cambiar la contraseña de una cuenta que ya existía.
 */
export async function firstPasswordAccount(checkoutId: string | null | undefined) {
  const c = await getCheckout(checkoutId);
  if (!c || c.status !== "paid" || !c.user_id) return null;
  const completed = c.completed_at ? new Date(c.completed_at).getTime() : 0;
  if (Date.now() - completed > 7 * 24 * 3600_000) return null;
  const { data, error } = await createAdminClient().auth.admin.getUserById(c.user_id);
  const u = data?.user;
  if (error || !u?.email || u.email_confirmed_at || u.last_sign_in_at) return null;
  return { userId: u.id, email: u.email };
}

"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

/** Registra que la persona aceptó las condiciones del clon (IA, no es diagnóstico médico). */
export async function acceptCloneTerms() {
  const { user } = await requireUser();
  await createAdminClient().from("profiles").update({ clone_terms_at: new Date().toISOString() }).eq("id", user.id);
  revalidatePath("/clon");
}

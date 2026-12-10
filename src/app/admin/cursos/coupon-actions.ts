"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { endOfDayInTz } from "@/lib/format";
import { couponFromForm } from "@/lib/payments/coupons";
import type { ActionResult } from "@/lib/types";

const refresh = (courseId: string) => revalidatePath(`/admin/cursos/${courseId}`);

export async function createCoupon(courseId: string, _: ActionResult, fd: FormData): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const parsed = couponFromForm(fd, endOfDayInTz);
  if ("error" in parsed) return { error: parsed.error };
  const { error } = await supabase.from("coupons").insert({ course_id: courseId, ...parsed.row });
  if (error) return { error: error.code === "23505" ? `Ya existe un cupón ${parsed.row.code} en este curso.` : error.message };
  refresh(courseId);
  return { ok: `Cupón ${parsed.row.code} creado.` };
}

export async function setCouponActive(courseId: string, couponId: string, active: boolean): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase.from("coupons").update({ active }).eq("id", couponId).eq("course_id", courseId);
  if (error) return { error: error.message };
  refresh(courseId);
  return { ok: active ? "Cupón activado." : "Cupón pausado." };
}

export async function deleteCoupon(courseId: string, couponId: string): Promise<ActionResult> {
  const { supabase } = await assertAdmin();
  const { error } = await supabase.from("coupons").delete().eq("id", couponId).eq("course_id", courseId);
  if (error) return { error: error.message };
  refresh(courseId);
  return { ok: "Cupón borrado." };
}

import type { Block } from "./blocks";

export type Role = "student" | "admin";
export type Modality = "live" | "recorded" | "in_person" | "membership";
export type Plan = "monthly" | "full" | "scholarship" | "courtesy";
export type EnrollmentStatus = "active" | "revoked";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: Role;
  created_at: string;
  last_seen_at: string | null;
  clone_terms_at: string | null;
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  short_description: string | null;
  description: string | null;
  cover_url: string | null;
  modality: Modality;
  installments_total: number;
  starts_on: string | null;
  ends_on: string | null;
  renew_url: string | null;
  hotmart_product_id: string | null;
  event_starts_at: string | null;
  event_ends_at: string | null;
  city: string | null;
  capacity: number | null;
  wix_plan_ids: string[];
  price_monthly: number | null;
  price_full: number | null;
  currency: string;
  /** Precios opcionales en pesos (MXN) cuando la moneda principal es otra. */
  price_monthly_mxn?: number | null;
  price_full_mxn?: number | null;
  enrollment_open: boolean;
  includes_clone: boolean;
  /** Comunidad del curso abierta (SQL 0013). Falta si no se ha corrido. */
  community_enabled?: boolean;
  paypal_product_id: string | null;
  paypal_plan_id: string | null;
  paypal_plan_key: string | null;
  /** Planes mensuales de PayPal por clave (cupón|monto|moneda|pagos). Falta si no se corrió el SQL 0007. */
  paypal_plans?: Record<string, string> | null;
  published: boolean;
  created_at: string;
  sales_blocks: Block[];
  /** Hasta 2 imágenes cuadradas opcionales (cupones, avisos) con texto opcional. */
  extra_images: { url: string; caption: string | null }[] | null;
  welcome_blocks: Block[];
  reminder_sent_at: string | null;
}

export interface CourseVenue {
  course_id: string;
  venue_name: string | null;
  address: string | null;
  maps_url: string | null;
  instructions: string | null;
}

export interface CourseLive {
  course_id: string;
  zoom_url: string | null;
  zoom_meeting_id: string | null;
  zoom_passcode: string | null;
  schedule_text: string | null;
  next_session_at: string | null;
}

export interface Lesson {
  id: string;
  course_id: string;
  module: string | null;
  module_id: string | null;
  title: string;
  description: string | null;
  youtube_id: string;
  position: number;
  recorded_on: string | null;
  published: boolean;
}

export interface Enrollment {
  id: string;
  user_id: string;
  course_id: string;
  plan: Plan;
  status: EnrollmentStatus;
  access_until: string | null;
  paid_in_full: boolean;
  installments_paid: number;
  source: string;
  subscription_provider: string | null;
  subscription_id: string | null;
  notes: string | null;
  created_at: string;
  /** Campo calculado por la base de datos: public.enrollment_active() */
  enrollment_active?: boolean;
}

export interface Payment {
  id: string;
  enrollment_id: string | null;
  user_id: string | null;
  course_id: string | null;
  provider: string;
  external_id: string | null;
  amount: number | null;
  currency: string;
  status: string;
  months_covered: number;
  paid_at: string;
  notes: string | null;
}

export type ActionResult = { ok?: string; error?: string } | null;

// ---------- Clon de Erik ----------
export interface CloneSettings {
  id: number;
  enabled: boolean;
  persona: string;
  welcome: string;
  free_messages: number;
  member_daily_messages: number;
  conversation_max_messages: number;
  membership_course_id: string | null;
  /** Carpetas de Google Drive por nivel de fuente: {"1": id, "2": id, …} */
  drive_folders: Record<string, string>;
  drive_synced_at: string | null;
  drive_report: string;
  updated_at: string;
}

export interface CloneDocument {
  id: string;
  title: string;
  content: string;
  enabled: boolean;
  position: number;
  /** "prompt": va completo en las instrucciones · "search": está en la biblioteca y el clon lo busca. */
  mode: "prompt" | "search";
  /** 1 obra de Erik · 2 clases y videos · 3 NMG · 4 otros autores. */
  tier: number;
  chars: number;
  source_name: string | null;
  drive_file_id: string | null;
  drive_modified_at: string | null;
  sync_pending: boolean;
  sync_progress: number;
  created_at: string;
  updated_at: string;
}

export interface CloneConversation {
  id: string;
  user_id: string;
  title: string;
  is_free: boolean;
  created_at: string;
  updated_at: string;
}

export interface CloneMessage {
  id: string;
  conversation_id: string;
  user_id: string;
  role: "user" | "assistant";
  content: string;
  model: string | null;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  created_at: string;
}

// ---------- Salón del curso ----------
export interface CourseModule {
  id: string;
  course_id: string;
  title: string;
  starts_at: string | null;
  content_blocks: Block[];
  zoom_url: string | null;
  zoom_passcode: string | null;
  position: number;
  reminder_sent_at: string | null;
  created_at: string;
}

export interface CourseMaterial {
  id: string;
  course_id: string;
  module_id: string | null;
  title: string;
  description: string | null;
  file_path: string;
  file_name: string;
  file_size: number | null;
  mime_type: string | null;
  visible_from: string | null;
  position: number;
  created_at: string;
}

/** Cupón de descuento en porcentaje de un curso o evento. */
export interface Coupon {
  id: string;
  course_id: string;
  code: string;
  percent: number;
  applies_to: "all" | "full" | "monthly";
  max_uses: number | null;
  expires_at: string | null;
  active: boolean;
  paypal_plan_id: string | null;
  paypal_plan_key: string | null;
  /** Creado desde el código de alumno (Admin → Bienvenida general). */
  is_student?: boolean;
  created_at: string;
}

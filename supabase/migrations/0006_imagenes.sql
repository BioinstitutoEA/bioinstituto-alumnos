-- =====================================================================
-- Bioinstituto Erik Arias · Imágenes adicionales del curso (hasta 2, cuadradas)
-- Ejecutar en Supabase: SQL Editor → New query (vacía) → pegar → Run.
-- Se puede volver a correr sin problema.
-- =====================================================================
alter table public.courses add column if not exists extra_images jsonb not null default '[]';

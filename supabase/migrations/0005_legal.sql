-- =====================================================================
-- Bioinstituto Erik Arias · Textos legales editables desde el panel
-- Ejecutar en Supabase: SQL Editor → New query (vacía) → pegar → Run.
-- Se puede volver a correr sin problema.
-- =====================================================================

-- Datos del responsable y textos editados (vacío = se usa el texto sugerido).
-- Las páginas legales son públicas: el servidor las lee con su llave; solo el admin las edita.
alter table public.site_settings add column if not exists legal jsonb not null default '{}';
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

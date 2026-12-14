-- Tipo de cambio para cobrar en pesos los cursos en dólares (Admin → Pagos → Cobro en pesos).
-- Automático (tipo de cambio del día) o fijo; el precio en pesos se calcula solo en cada curso.
alter table public.site_settings add column if not exists fx jsonb not null default '{}';
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

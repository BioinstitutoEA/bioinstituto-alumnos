-- =====================================================================
-- Bioinstituto Erik Arias · Cupones de descuento (porcentaje)
-- Ejecutar en Supabase: SQL Editor → New query (vacía) → pegar → Run.
-- Se puede volver a correr sin problema.
-- =====================================================================

-- Un cupón pertenece a un curso o evento. El código se escribe al pagar.
create table if not exists public.coupons (
  id              uuid primary key default gen_random_uuid(),
  course_id       uuid not null references public.courses (id) on delete cascade,
  code            text not null check (code ~ '^[A-Z0-9_-]{3,30}$'),
  percent         int  not null check (percent between 1 and 100),
  -- a qué forma de pago aplica: todas, solo pago completo / boleto, o solo mensualidad
  applies_to      text not null default 'all' check (applies_to in ('all', 'full', 'monthly')),
  max_uses        int  check (max_uses is null or max_uses > 0),
  expires_at      timestamptz,
  active          boolean not null default true,
  -- plan mensual de PayPal con el precio rebajado (lo crea la plataforma)
  paypal_plan_id  text,
  paypal_plan_key text,
  created_at      timestamptz not null default now(),
  unique (course_id, code)
);

-- El intento de compra recuerda el cupón y el precio original.
alter table public.checkouts add column if not exists coupon_id   uuid references public.coupons (id) on delete set null;
alter table public.checkouts add column if not exists coupon_code text;
alter table public.checkouts add column if not exists list_amount numeric(12, 2);
create index if not exists checkouts_coupon_idx on public.checkouts (coupon_id) where coupon_id is not null;

-- Cupón del 100 %: inscripción sin pasar por un procesador de pago.
alter table public.checkouts drop constraint if exists checkouts_provider_check;
alter table public.checkouts add constraint checkouts_provider_check
  check (provider in ('stripe', 'mercadopago', 'paypal', 'cupon'));

-- Solo el administrador ve y maneja los cupones. El cobro los valida con la llave del servidor.
alter table public.coupons enable row level security;
drop policy if exists coupons_admin on public.coupons;
create policy coupons_admin on public.coupons for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.coupons to authenticated;
grant all on public.coupons to service_role;
revoke all on public.coupons from anon;

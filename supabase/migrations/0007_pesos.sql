-- Precio opcional en pesos mexicanos para cursos cuya moneda principal es otra (p. ej. USD).
-- En la página de pago el alumno elige "dólares" o "pesos"; con pesos funcionan las tarjetas
-- mexicanas y Mercado Pago.
alter table public.courses add column if not exists price_monthly_mxn numeric(12,2);
alter table public.courses add column if not exists price_full_mxn numeric(12,2);

-- Planes mensuales de PayPal por moneda / cupón (para que el de dólares y el de pesos convivan).
alter table public.courses add column if not exists paypal_plans jsonb not null default '{}';

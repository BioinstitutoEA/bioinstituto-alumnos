-- Pagar la mensualidad vencida desde la plataforma, respetando el día de pago pactado.
-- Ejemplo: la mensualidad vence el 18 y el alumno paga el 20 → su acceso llega al 18 del mes siguiente
-- (no al 20), y el cobro automático sigue cayendo el 18.
-- Se puede correr varias veces sin problema.

-- 1) Nuevo tipo de intento de pago: "renewal" (pagar mensualidades vencidas o la siguiente por adelantado).
alter table public.checkouts drop constraint if exists checkouts_kind_check;
alter table public.checkouts add constraint checkouts_kind_check check (kind in ('monthly', 'full', 'renewal'));
alter table public.checkouts add column if not exists months int check (months is null or months between 1 and 24);
create index if not exists checkouts_enrollment_idx on public.checkouts (enrollment_id) where enrollment_id is not null;

-- 2) Pagos manuales (los que registra el admin): los meses se suman desde la fecha en que venció,
--    no desde hoy. Así se conserva el día de pago original.
create or replace function public.apply_payment(
  p_enrollment  uuid,
  p_months      int,
  p_amount      numeric     default null,
  p_currency    text        default 'MXN',
  p_provider    text        default 'manual',
  p_external_id text        default null,
  p_notes       text        default null,
  p_raw         jsonb       default null,
  p_period_end  timestamptz default null,
  p_paid_at     timestamptz default null
) returns public.enrollments
language plpgsql security definer set search_path = public as $$
declare
  e public.enrollments;
begin
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'No autorizado';
  end if;

  select * into e from public.enrollments where id = p_enrollment for update;
  if not found then raise exception 'Inscripción no encontrada'; end if;

  -- Idempotencia para webhooks: si el pago ya existe no se aplica dos veces.
  if p_external_id is not null and exists (
    select 1 from public.payments where provider = p_provider and external_id = p_external_id
  ) then
    return e;
  end if;

  insert into public.payments (enrollment_id, user_id, course_id, provider, external_id,
                               amount, currency, months_covered, paid_at, notes, raw)
  values (e.id, e.user_id, e.course_id, p_provider, p_external_id,
          p_amount, coalesce(p_currency, 'MXN'), greatest(p_months, 0), coalesce(p_paid_at, now()), p_notes, p_raw);

  update public.enrollments
     set installments_paid = installments_paid + greatest(p_months, 0),
         access_until = case
           when p_months <= 0 then access_until
           when p_period_end is not null then greatest(coalesce(access_until, now()), p_period_end)
           -- Sin fecha previa: cuenta desde hoy. Con fecha (aunque ya haya vencido): desde esa fecha.
           else coalesce(access_until, now()) + make_interval(months => p_months)
         end,
         status = 'active'
   where id = e.id
  returning * into e;

  return e;
end $$;

grant execute on function public.apply_payment(uuid, int, numeric, text, text, text, text, jsonb, timestamptz, timestamptz)
  to authenticated, service_role;

-- =====================================================================
-- Bioinstituto · Plataforma de alumnos · Esquema inicial (Fase 1)
-- Ejecutar en Supabase: SQL Editor → pegar todo → Run
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tipos ----------
create type public.user_role         as enum ('student', 'admin');
create type public.course_modality   as enum ('live', 'recorded', 'in_person');  -- en vivo por Zoom, grabado, presencial
-- monthly     = paga mensualidades; acceso hasta "access_until".
--               Al completar todas las mensualidades → acceso de por vida.
-- full        = pagó el curso completo → acceso de por vida.
-- scholarship = beca (sin fecha = permanente, o hasta "access_until").
-- courtesy    = cortesía (sin fecha = permanente, o hasta "access_until").
create type public.enrollment_plan   as enum ('monthly', 'full', 'scholarship', 'courtesy');
create type public.enrollment_status as enum ('active', 'revoked');

-- ---------- Perfiles (1 por usuario de Supabase Auth) ----------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null unique,
  full_name    text not null default '',
  phone        text,
  role         public.user_role not null default 'student',
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------- Cursos ----------
create table public.courses (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title              text not null,
  short_description  text,
  description        text,
  cover_url          text,
  modality           public.course_modality not null default 'live',
  installments_total int  not null default 1 check (installments_total >= 1),
  starts_on          date,
  ends_on            date,
  event_starts_at    timestamptz,  -- fecha y hora exacta (eventos y talleres)
  event_ends_at      timestamptz,
  city               text,         -- presencial: ciudad (pública); la dirección exacta va en course_venue
  capacity           int check (capacity is null or capacity > 0),  -- cupo (vacío = sin límite)
  renew_url          text,      -- opcional: enlace externo para pagar (si no, se usa /inscripcion/<slug>)
  hotmart_product_id text,      -- ID del producto en Hotmart (sus pagos activan este curso)
  wix_plan_ids       text[] not null default '{}',  -- planes de Wix (Pricing Plans) que dan acceso a este curso
  price_monthly      numeric(12, 2),  -- precio de cada mensualidad (vacío = no se vende en mensualidades)
  price_full         numeric(12, 2),  -- precio completo / boleto (vacío = no se vende completo)
  currency           text not null default 'MXN',
  enrollment_open    boolean not null default false,  -- a la venta en /inscripcion
  paypal_product_id  text,      -- uso interno (se crean solos)
  paypal_plan_id     text,
  paypal_plan_key    text,
  published          boolean not null default true,
  created_at         timestamptz not null default now()
);

-- Datos de la clase en vivo (separados para que solo los vea quien tiene acceso)
create table public.course_live (
  course_id       uuid primary key references public.courses (id) on delete cascade,
  zoom_url        text,
  zoom_meeting_id text,
  zoom_passcode   text,
  schedule_text   text,         -- p. ej. "Martes y jueves, 7:00 pm (CDMX)"
  next_session_at timestamptz,
  updated_at      timestamptz not null default now()
);

-- Datos del evento presencial (lugar exacto e indicaciones): solo los ve quien compró.
create table public.course_venue (
  course_id    uuid primary key references public.courses (id) on delete cascade,
  venue_name   text,          -- p. ej. "Hotel Galería Plaza, salón Jade"
  address      text,
  maps_url     text,
  instructions text,          -- qué llevar, horario de registro, estacionamiento, etc.
  updated_at   timestamptz not null default now()
);

-- ---------- Clases grabadas ----------
create table public.lessons (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses (id) on delete cascade,
  module      text,             -- agrupador opcional: "Módulo 1", "Taller práctico"...
  title       text not null,
  description text,
  youtube_id  text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  position    int  not null default 0,
  recorded_on date,
  published   boolean not null default true,
  created_at  timestamptz not null default now()
);
create index lessons_course_position_idx on public.lessons (course_id, position);

-- ---------- Inscripciones ----------
create table public.enrollments (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  course_id         uuid not null references public.courses (id) on delete cascade,
  plan              public.enrollment_plan   not null default 'monthly',
  status            public.enrollment_status not null default 'active',
  access_until      timestamptz,
  paid_in_full      boolean not null default false,
  installments_paid int     not null default 0 check (installments_paid >= 0),
  source            text    not null default 'manual',   -- manual | stripe | mercadopago | paypal | wix | hotmart
  subscription_provider text,                            -- quién cobra la mensualidad automática
  subscription_id   text,                                -- suscripción / pedido de Wix / suscriptor de Hotmart
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, course_id)
);
create index enrollments_course_idx on public.enrollments (course_id);
create index courses_wix_plans_idx on public.courses using gin (wix_plan_ids);
create index enrollments_subscription_idx on public.enrollments (subscription_provider, subscription_id);

-- Regla única de acceso. La usan la base de datos (RLS) y la app.
create function public.enrollment_active(e public.enrollments) returns boolean
language sql stable as $$
  select e.status = 'active' and (
       e.paid_in_full
    or (e.plan in ('scholarship', 'courtesy') and (e.access_until is null or e.access_until > now()))
    or (e.plan = 'monthly' and e.access_until is not null and e.access_until > now())
  );
$$;

-- Normaliza: plan "full" o todas las mensualidades pagadas ⇒ acceso de por vida.
create function public.enrollments_normalize() returns trigger
language plpgsql security definer set search_path = public as $$
declare total int;
begin
  if new.plan = 'full' then
    new.paid_in_full := true;
  elsif new.plan = 'monthly' and not new.paid_in_full then
    select installments_total into total from public.courses where id = new.course_id;
    if new.installments_paid >= coalesce(total, 1) then
      new.paid_in_full := true;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger enrollments_normalize
  before insert or update on public.enrollments
  for each row execute function public.enrollments_normalize();

create function public.has_course_access(p_course uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.enrollments e
    where e.user_id = auth.uid() and e.course_id = p_course and public.enrollment_active(e)
  );
$$;

-- ---------- Pagos ----------
create table public.payments (
  id             uuid primary key default gen_random_uuid(),
  enrollment_id  uuid references public.enrollments (id) on delete set null,
  user_id        uuid references public.profiles (id) on delete set null,
  course_id      uuid references public.courses (id) on delete set null,
  provider       text not null default 'manual',  -- manual | stripe | mercadopago | paypal | wix | hotmart | transferencia | efectivo
  external_id    text,
  amount         numeric(12, 2),
  currency       text not null default 'MXN',
  status         text not null default 'approved',
  months_covered int  not null default 1 check (months_covered >= 0),
  paid_at        timestamptz not null default now(),
  notes          text,
  raw            jsonb,
  created_at     timestamptz not null default now(),
  unique (provider, external_id)
);
create index payments_user_idx on public.payments (user_id);

-- Registra un pago y extiende el acceso.
--  · Pago manual: N meses; si el acceso ya venció, cuentan desde hoy (sin días de gracia).
--  · Cobro automático: el acceso llega hasta "p_period_end" (fin del periodo pagado).
create function public.apply_payment(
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
           else greatest(coalesce(access_until, now()), now()) + make_interval(months => p_months)
         end,
         status = 'active'
   where id = e.id
  returning * into e;

  return e;
end $$;

-- ---------- Cobros dentro de la plataforma ----------
-- Cada intento de compra en /inscripcion. Une el pago del procesador con el curso y el alumno.
create table public.checkouts (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references public.courses (id) on delete cascade,
  kind          text not null check (kind in ('monthly', 'full')),
  provider      text not null check (provider in ('stripe', 'mercadopago', 'paypal')),
  email         text not null,
  full_name     text not null default '',
  phone         text,
  amount        numeric(12, 2) not null,
  currency      text not null,
  status        text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled')),
  provider_ref  text,      -- id de sesión / orden / suscripción en el procesador
  user_id       uuid references public.profiles (id) on delete set null,
  enrollment_id uuid references public.enrollments (id) on delete set null,
  created_at    timestamptz not null default now(),
  completed_at  timestamptz
);
create index checkouts_provider_ref_idx on public.checkouts (provider, provider_ref);

-- Lugares ocupados (inscripciones vigentes) para respetar el cupo. Se puede consultar sin sesión.
create function public.seats_taken(p_course uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.enrollments e
  where e.course_id = p_course and public.enrollment_active(e);
$$;

-- ---------- Sincronización con Wix y Hotmart ----------
-- Bitácora de avisos de Hotmart y de problemas al sincronizar pedidos de Wix.
create table public.webhook_events (
  id         uuid primary key default gen_random_uuid(),
  provider   text not null,
  event_id   text not null,
  event_type text,
  payload    jsonb,
  status     text not null default 'received' check (status in ('received', 'processed', 'ignored', 'error')),
  error      text,
  created_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- Estado de la última sincronización con Wix (lo muestra Admin → Pagos).
create table public.sync_state (
  key        text primary key,
  value      jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- Progreso ----------
create table public.lesson_progress (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  lesson_id    uuid not null references public.lessons (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

-- =====================================================================
-- Seguridad (Row Level Security)
-- =====================================================================
alter table public.profiles        enable row level security;
alter table public.courses         enable row level security;
alter table public.course_live     enable row level security;
alter table public.course_venue    enable row level security;
alter table public.checkouts       enable row level security;
alter table public.lessons         enable row level security;
alter table public.enrollments     enable row level security;
alter table public.payments        enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.sync_state      enable row level security;
alter table public.webhook_events  enable row level security;

-- Perfiles: cada quien ve el suyo; el admin ve todos.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin());
-- El alumno solo puede cambiar nombre, teléfono y "última visita" (nunca su rol).
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone, last_seen_at) on public.profiles to authenticated;

-- Cursos: catálogo visible para usuarios con sesión; solo el admin edita.
create policy courses_select on public.courses for select to authenticated
  using (published or public.is_admin());
create policy courses_admin on public.courses for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Zoom y clases: solo con acceso vigente.
create policy live_select on public.course_live for select to authenticated
  using (public.has_course_access(course_id));
create policy live_admin on public.course_live for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy venue_select on public.course_venue for select to authenticated
  using (public.has_course_access(course_id));
create policy venue_admin on public.course_venue for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy lessons_select on public.lessons for select to authenticated
  using (published and public.has_course_access(course_id));
create policy lessons_admin on public.lessons for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Inscripciones y pagos: el alumno ve los suyos; el admin todo.
create policy enrollments_select on public.enrollments for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy enrollments_admin on public.enrollments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy payments_select on public.payments for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy payments_admin on public.payments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Progreso: el alumno marca sus clases (solo si tiene acceso).
create policy progress_select on public.lesson_progress for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy progress_insert on public.lesson_progress for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.has_course_access((select l.course_id from public.lessons l where l.id = lesson_id))
  );
create policy progress_delete on public.lesson_progress for delete to authenticated
  using (user_id = auth.uid());

-- Cobros y avisos: solo el admin los consulta (el servidor los escribe con la llave de servicio).
create policy checkouts_admin on public.checkouts for select to authenticated using (public.is_admin());
create policy sync_state_admin on public.sync_state for select to authenticated using (public.is_admin());
create policy webhooks_admin on public.webhook_events for select to authenticated using (public.is_admin());

-- Nadie anónimo ve nada.
revoke all on all tables in schema public from anon;

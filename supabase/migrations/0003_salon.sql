-- =====================================================================
-- Salón del curso, módulos, materiales, bienvenidas y página de venta por bloques.
-- Se corre una sola vez, después de 0001 y 0002.
-- =====================================================================

-- ---------- Bienvenida general (página de inicio de todos los alumnos) ----------
create table if not exists public.site_settings (
  id             int primary key default 1 check (id = 1),
  welcome_blocks jsonb not null default '[]',
  updated_at     timestamptz not null default now()
);
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

-- ---------- Cursos: página de venta y bienvenida por bloques; aviso de inicio ----------
alter table public.courses add column if not exists sales_blocks     jsonb not null default '[]';
alter table public.courses add column if not exists welcome_blocks   jsonb not null default '[]';
alter table public.courses add column if not exists reminder_sent_at timestamptz;  -- correo "tu curso inicia" ya enviado

-- ---------- Módulos (p. ej. un diplomado: un módulo por mes) ----------
create table if not exists public.course_modules (
  id               uuid primary key default gen_random_uuid(),
  course_id        uuid not null references public.courses (id) on delete cascade,
  title            text not null,
  starts_at        timestamptz,              -- se abre para los alumnos en esta fecha (vacío = abierto)
  content_blocks   jsonb not null default '[]',  -- bienvenida / indicaciones del módulo
  zoom_url         text,                     -- opcional: Zoom propio del módulo (si no, se usa el del curso)
  zoom_passcode    text,
  position         int not null default 0,
  reminder_sent_at timestamptz,
  created_at       timestamptz not null default now()
);
create index if not exists course_modules_course_idx on public.course_modules (course_id, position);

alter table public.lessons add column if not exists module_id uuid references public.course_modules (id) on delete set null;

-- ¿El módulo ya abrió? (sin módulo = siempre)
create or replace function public.module_open(p_module uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_module is null or exists (
    select 1 from public.course_modules m where m.id = p_module and (m.starts_at is null or m.starts_at <= now())
  );
$$;

-- ---------- Materiales para descargar ----------
create table if not exists public.course_materials (
  id           uuid primary key default gen_random_uuid(),
  course_id    uuid not null references public.courses (id) on delete cascade,
  module_id    uuid references public.course_modules (id) on delete cascade,
  title        text not null,
  description  text,
  file_path    text not null,     -- ruta en el almacenamiento privado "materiales"
  file_name    text not null,
  file_size    bigint,
  mime_type    text,
  visible_from timestamptz,       -- vacío = visible desde ya
  position     int not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists course_materials_course_idx on public.course_materials (course_id, position);

-- ---------- Seguridad ----------
alter table public.site_settings    enable row level security;
alter table public.course_modules   enable row level security;
alter table public.course_materials enable row level security;

drop policy if exists site_settings_select on public.site_settings;
drop policy if exists site_settings_admin on public.site_settings;
create policy site_settings_select on public.site_settings for select to authenticated using (true);
create policy site_settings_admin on public.site_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists modules_select on public.course_modules;
drop policy if exists modules_admin on public.course_modules;
create policy modules_select on public.course_modules for select to authenticated
  using (public.has_course_access(course_id));
create policy modules_admin on public.course_modules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Materiales: solo con acceso vigente, cuando ya es visible y su módulo ya abrió.
drop policy if exists materials_select on public.course_materials;
drop policy if exists materials_admin on public.course_materials;
create policy materials_select on public.course_materials for select to authenticated
  using (
    public.has_course_access(course_id)
    and (visible_from is null or visible_from <= now())
    and public.module_open(module_id)
  );
create policy materials_admin on public.course_materials for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Clases grabadas: además, el módulo tiene que haber abierto.
drop policy if exists lessons_select on public.lessons;
create policy lessons_select on public.lessons for select to authenticated
  using (published and public.has_course_access(course_id) and public.module_open(module_id));

-- Permisos de las tablas nuevas (los proyectos nuevos de Supabase no los ponen solos).
grant select, insert, update, delete on public.site_settings, public.course_modules, public.course_materials to authenticated;
grant all on public.site_settings, public.course_modules, public.course_materials to service_role;
grant execute on function public.module_open(uuid) to authenticated, service_role;
revoke all on public.site_settings, public.course_modules, public.course_materials from anon;

-- ---------- Almacenamiento de archivos ----------
-- "publico": imágenes de páginas de venta y bienvenidas (cualquiera puede verlas).
-- "materiales": archivos para alumnos (privado; se descargan con un enlace temporal tras revisar el acceso).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('publico', 'publico', true, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  ('materiales', 'materiales', false, 52428800, null)
on conflict (id) do nothing;

-- 0013 · Comunidad de cada curso: muro donde los inscritos publican y se responden; el admin modera.
-- Se puede correr varias veces sin problema.

alter table public.courses add column if not exists community_enabled boolean not null default true;

create table if not exists public.community_posts (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references public.courses (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  parent_id  uuid references public.community_posts (id) on delete cascade, -- respuesta a una publicación
  body       text not null check (char_length(body) between 1 and 4000),
  pinned     boolean not null default false,
  hidden     boolean not null default false, -- ocultada por el moderador
  created_at timestamptz not null default now()
);
create index if not exists community_posts_course_idx on public.community_posts (course_id, created_at desc);
create index if not exists community_posts_parent_idx on public.community_posts (parent_id);
create index if not exists community_posts_user_idx on public.community_posts (user_id, created_at desc);

-- Personas a las que el moderador pausó las publicaciones en un curso.
create table if not exists public.community_mutes (
  course_id  uuid not null references public.courses (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (course_id, user_id)
);

alter table public.community_posts enable row level security;
alter table public.community_mutes enable row level security;

-- Leer: el admin todo; el alumno con acceso al curso, lo que no esté oculto.
-- Escribir: solo el servidor de la plataforma (revisa acceso, silencios y límites) o el admin.
drop policy if exists community_posts_select on public.community_posts;
drop policy if exists community_posts_admin on public.community_posts;
create policy community_posts_select on public.community_posts for select to authenticated
  using (public.is_admin() or (not hidden and public.has_course_access(course_id)));
create policy community_posts_admin on public.community_posts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists community_mutes_select on public.community_mutes;
drop policy if exists community_mutes_admin on public.community_mutes;
create policy community_mutes_select on public.community_mutes for select to authenticated
  using (public.is_admin() or user_id = auth.uid());
create policy community_mutes_admin on public.community_mutes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.community_posts, public.community_mutes to authenticated;
grant all on public.community_posts, public.community_mutes to service_role;
revoke all on public.community_posts, public.community_mutes from anon;

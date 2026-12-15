-- Clon de Erik: biblioteca con buscador.
-- El material grande (diccionarios, libros, transcripciones) ya no se mete completo en cada mensaje:
-- se parte en fichas y el clon busca las que necesita. Usa la búsqueda en español de Postgres
-- (sin acentos), así que no hace falta ningún otro servicio ni llave.
-- Se puede correr varias veces sin problema.

create extension if not exists unaccent with schema extensions;

do $$
begin
  if not exists (select 1 from pg_ts_config where cfgname = 'es_unaccent' and cfgnamespace = 'public'::regnamespace) then
    create text search configuration public.es_unaccent (copy = pg_catalog.spanish);
    alter text search configuration public.es_unaccent
      alter mapping for hword, hword_part, word with extensions.unaccent, spanish_stem;
  end if;
end $$;

-- Cómo usa el clon cada documento y qué peso tiene.
--   mode 'prompt': va completo en las instrucciones (textos cortos: preguntas frecuentes, avisos).
--   mode 'search': se parte en fichas y el clon busca en él (diccionarios, libros, transcripciones).
--   tier: 1 obra de Erik · 2 clases y videos de Erik · 3 Nueva Medicina Germánica · 4 otros autores (solo apoyo).
alter table public.clone_documents add column if not exists mode text not null default 'prompt' check (mode in ('prompt', 'search'));
alter table public.clone_documents add column if not exists tier smallint not null default 2 check (tier between 1 and 4);
alter table public.clone_documents add column if not exists chars int not null default 0;
alter table public.clone_documents add column if not exists source_name text;   -- nombre del archivo original
update public.clone_documents set chars = length(content) where chars = 0 and mode = 'prompt';

create table if not exists public.clone_chunks (
  id          bigint generated always as identity primary key,
  document_id uuid not null references public.clone_documents (id) on delete cascade,
  position    int  not null,
  heading     text not null default '',
  content     text not null,
  tsv         tsvector generated always as (
    setweight(to_tsvector('public.es_unaccent', coalesce(heading, '')), 'A') ||
    setweight(to_tsvector('public.es_unaccent', content), 'B')
  ) stored
);
create index if not exists clone_chunks_tsv_idx on public.clone_chunks using gin (tsv);
create index if not exists clone_chunks_doc_idx on public.clone_chunks (document_id, position);

alter table public.clone_chunks enable row level security;
drop policy if exists clone_chunks_admin on public.clone_chunks;
create policy clone_chunks_admin on public.clone_chunks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.clone_chunks to authenticated;
grant all on public.clone_chunks to service_role;
revoke all on public.clone_chunks from anon;

-- Búsqueda: cualquier palabra de la consulta cuenta (OR); suben las fichas que tienen todas las palabras
-- y las que tratan del tema en su título. Para que la obra de Erik nunca quede tapada por otros autores,
-- devuelve las mejores de cada nivel: hasta 4 de su obra, 3 de sus clases, 2 de NMG y 2 de otros autores.
create or replace function public.clone_search(p_query text, p_limit int default 11)
returns table (document_id uuid, document_title text, tier smallint, heading text, content text, rank real)
language plpgsql stable
set search_path = public, extensions
as $$
declare
  q tsquery;
  qall tsquery;
  plain text;
begin
  plain := plainto_tsquery('public.es_unaccent', coalesce(p_query, ''))::text;
  if plain is null or plain = '' then
    return;
  end if;
  q := to_tsquery('public.es_unaccent', replace(plain, ' & ', ' | '));
  qall := plain::tsquery;
  return query
  with hits as (
    select c.document_id, d.title as document_title, d.tier, c.heading, c.content,
           -- bono si la ficha tiene todas las palabras, y otro si el tema de la ficha coincide
           (ts_rank_cd(c.tsv, q, 32)
             + case when c.tsv @@ qall then 1 else 0 end
             + case when to_tsvector('public.es_unaccent', c.heading) @@ q then 0.5 else 0 end)::real as rank
    from public.clone_chunks c
    join public.clone_documents d on d.id = c.document_id and d.enabled and d.mode = 'search'
    where c.tsv @@ q
  ), ranked as (
    select h.*, row_number() over (partition by h.tier order by h.rank desc) as n from hits h
  )
  select r.document_id, r.document_title, r.tier, r.heading, r.content, r.rank
  from ranked r
  where r.n <= case r.tier when 1 then 4 when 2 then 3 else 2 end
  order by r.tier, r.rank desc
  limit greatest(1, least(p_limit, 20));
end;
$$;
revoke all on function public.clone_search(text, int) from public, anon;
grant execute on function public.clone_search(text, int) to service_role;

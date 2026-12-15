-- Clon de Erik: la biblioteca se actualiza sola desde carpetas de Google Drive.
-- Cada archivo de Drive es un documento de la biblioteca. Si Erik lo cambia, se vuelve a leer;
-- si lo borra o lo saca de la carpeta, sale de la biblioteca.
-- Se puede correr varias veces sin problema.

-- Carpetas de Drive por tipo de fuente: {"1": "<id carpeta>", "2": "...", "3": "...", "4": "..."}
alter table public.clone_settings add column if not exists drive_folders jsonb not null default '{}';
alter table public.clone_settings add column if not exists drive_synced_at timestamptz;
alter table public.clone_settings add column if not exists drive_report text not null default '';

alter table public.clone_documents add column if not exists drive_file_id text;
alter table public.clone_documents add column if not exists drive_modified_at timestamptz;
-- Mientras se lee un archivo grande (puede tomar varias vueltas), queda "pendiente" y el clon no lo usa.
alter table public.clone_documents add column if not exists sync_pending boolean not null default false;
alter table public.clone_documents add column if not exists sync_progress int not null default 0;
create unique index if not exists clone_documents_drive_file_idx
  on public.clone_documents (drive_file_id) where drive_file_id is not null and not sync_pending;

-- La búsqueda ignora los documentos que se están leyendo.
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
    join public.clone_documents d on d.id = c.document_id and d.enabled and d.mode = 'search' and not d.sync_pending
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

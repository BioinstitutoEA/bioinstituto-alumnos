-- Clon de Erik: las sesiones personales y las clases con alumnos entran a la biblioteca sin datos de los consultantes.
-- sync_version marca con qué versión del lector se guardó cada archivo de Drive. Lo que se guardó antes
-- de anonimizar (versión 0) se vuelve a leer solo en la siguiente sincronización.
-- Se puede correr varias veces sin problema.
alter table public.clone_documents add column if not exists sync_version int not null default 0;

-- Mientras tanto, la búsqueda no usa las transcripciones de Drive que se guardaron sin anonimizar.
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
      -- transcripciones de Drive guardadas antes de anonimizar: no se usan hasta volver a leerse
      and not (d.drive_file_id is not null and d.sync_version = 0 and coalesce(d.source_name, '') !~* '\.pdf$')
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

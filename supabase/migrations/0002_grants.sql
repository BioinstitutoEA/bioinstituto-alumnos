-- Permisos explícitos sobre las tablas.
-- Los proyectos nuevos de Supabase pueden venir sin los permisos automáticos para las tablas de "public".
-- Sin ellos, quien inicia sesión no puede leer ni su propio perfil. Las reglas de seguridad (RLS)
-- siguen decidiendo qué fila ve o cambia cada quien.
-- Se puede correr varias veces sin problema.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- El alumno solo puede cambiar nombre, teléfono y "última visita" (nunca su rol).
revoke update on public.profiles from authenticated;
grant update (full_name, phone, last_seen_at) on public.profiles to authenticated;

-- Nadie anónimo ve nada.
revoke all on all tables in schema public from anon;

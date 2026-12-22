-- Sincronización del clon con Drive: candado para que no corran dos vueltas a la vez
-- (la automática de fondo y el botón "Sincronizar ahora").
-- Se puede correr varias veces sin problema.
alter table public.clone_settings add column if not exists drive_lock_until timestamptz;

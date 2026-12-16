-- Código de descuento para alumnos y botón "Próximos eventos" en el inicio de la academia.
-- El código vale en cualquier curso o evento de la página de inscripción: la primera vez que alguien
-- lo usa en un curso, la plataforma crea sola el cupón de ese curso.
-- Se puede correr varias veces sin problema.

alter table public.site_settings add column if not exists student_code    text not null default 'SOY EL ARTE DE SANAR';
alter table public.site_settings add column if not exists student_percent int  not null default 10 check (student_percent between 0 and 100);
alter table public.site_settings add column if not exists events_url      text not null default 'https://linktr.ee/erikarias';
insert into public.site_settings (id) values (1) on conflict (id) do nothing;

-- Cupones creados a partir del código de alumno (siguen el porcentaje que se ponga en el panel).
alter table public.coupons add column if not exists is_student boolean not null default false;

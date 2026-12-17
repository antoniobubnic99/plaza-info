-- PostGIS move, korak 1/3 — sačuvaj podatke i skini sve što ovisi o PostGIS-u.
-- Pokreni u SQL Editoru projekta PlazaInfo (račun btoni159). Sve u jednoj transakciji:
-- ako išta pukne, ništa se ne mijenja.
-- OD OVOG TRENUTKA do koraka 3 stranica ne može čitati plaže (view beaches_geo ne postoji).
begin;
set local search_path = public, extensions;

create schema _pgmove;  -- nije izložen kroz API; briše se u koraku 3

create table _pgmove.beach_location as
  select id, st_x(location::geometry) as lng, st_y(location::geometry) as lat
  from public.beaches;

create table _pgmove.saved (kind text primary key, body text not null);

insert into _pgmove.saved values
  ('view_def',      pg_get_viewdef('public.beaches_geo'::regclass, true)),
  ('view_opts',     coalesce((select reloptions::text from pg_class where oid = 'public.beaches_geo'::regclass), '')),
  ('view_anon',     has_table_privilege('anon', 'public.beaches_geo', 'select')::text),
  ('view_auth',     has_table_privilege('authenticated', 'public.beaches_geo', 'select')::text),
  ('near_def',      pg_get_functiondef('public.beaches_near(double precision,double precision,double precision,integer)'::regprocedure)),
  ('near_anon',     has_function_privilege('anon', 'public.beaches_near(double precision,double precision,double precision,integer)', 'execute')::text),
  ('near_auth',     has_function_privilege('authenticated', 'public.beaches_near(double precision,double precision,double precision,integer)', 'execute')::text);

do $$
begin
  if (select count(*) from _pgmove.beach_location) <> (select count(*) from public.beaches)
     or exists (select 1 from _pgmove.beach_location where lat is null or lng is null) then
    raise exception 'Backup koordinata nije potpun — prekid';
  end if;
end $$;

drop view public.beaches_geo;
drop function public.beaches_near(double precision, double precision, double precision, integer);
drop index public.beaches_location_gix;
alter table public.beaches drop column location;  -- puca ako još nešto ovisi o njoj => rollback

commit;

select count(*) as beaches_backed_up from _pgmove.beach_location;

-- PostGIS move, korak 3/3 — vrati kolonu, indeks, view i funkciju.
begin;
set local search_path = public, extensions;

do $$
begin
  if not exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
                 where e.extname = 'postgis' and n.nspname = 'extensions') then
    raise exception 'PostGIS nije u schemi extensions — prvo korak 2';
  end if;
end $$;

alter table public.beaches add column location extensions.geography(Point, 4326);
update public.beaches b
   set location = st_setsrid(st_makepoint(l.lng, l.lat), 4326)::geography
  from _pgmove.beach_location l where l.id = b.id;

do $$
begin
  if exists (select 1 from public.beaches where location is null) then
    raise exception 'Neke plaže nemaju koordinate nakon vraćanja — prekid';
  end if;
end $$;
alter table public.beaches alter column location set not null;
create index beaches_location_gix on public.beaches using gist (location);

-- Funkcija beaches_near (definicija spremljena iz žive baze u koraku 1)
do $$
declare v_def text; v_anon boolean; v_auth boolean;
begin
  select body into v_def from _pgmove.saved where kind = 'near_def';
  -- SQL funkcija se validira sa SVOJIM search_pathom, pa mora odmah vidjeti `extensions`
  v_def := replace(v_def, 'SET search_path TO ''public''', 'SET search_path TO ''public'', ''extensions''');
  if v_def not like '%''extensions''%' then
    raise exception 'search_path u definiciji beaches_near nije prepoznat — prekid';
  end if;
  execute v_def;
  select body::boolean into v_anon from _pgmove.saved where kind = 'near_anon';
  select body::boolean into v_auth from _pgmove.saved where kind = 'near_auth';
  if v_anon then execute 'grant execute on function public.beaches_near(double precision,double precision,double precision,integer) to anon'; end if;
  if v_auth then execute 'grant execute on function public.beaches_near(double precision,double precision,double precision,integer) to authenticated'; end if;
end $$;

-- Sve funkcije u public koje koriste PostGIS moraju vidjeti schemu extensions
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and p.prosrc ~* '(st_[a-z_]+\s*\(|geography|geometry)'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set search_path = public, extensions', r.sig);
  end loop;
end $$;

-- View beaches_geo (definicija spremljena iz žive baze u koraku 1)
do $$
declare v_def text; v_opts text;
begin
  select body into v_def  from _pgmove.saved where kind = 'view_def';
  select body into v_opts from _pgmove.saved where kind = 'view_opts';
  execute format('create view public.beaches_geo %s as %s',
    case when v_opts like '%security_invoker=true%' then 'with (security_invoker = true)' else '' end,
    v_def);
  if (select body from _pgmove.saved where kind = 'view_anon')::boolean then
    execute 'grant select on public.beaches_geo to anon'; end if;
  if (select body from _pgmove.saved where kind = 'view_auth')::boolean then
    execute 'grant select on public.beaches_geo to authenticated'; end if;
end $$;

-- Provjera prije commita: mora vratiti iste brojeve kao prije
do $$
declare v_n int; v_b int;
begin
  select count(*) into v_b from public.beaches;
  select count(*) into v_n from public.beaches_geo;
  if v_n <> v_b or v_b <> (select count(*) from _pgmove.beach_location) then
    raise exception 'Broj plaža se ne poklapa (beaches %, beaches_geo %)', v_b, v_n;
  end if;
end $$;

drop schema _pgmove cascade;
commit;

-- Ručna provjera:
select count(*) as beaches_geo_rows from public.beaches_geo;
select * from public.beaches_near(43.5081, 16.4402, 20000, 3);
select count(*) as spatial_ref_sys_in_public from pg_tables where schemaname = 'public' and tablename = 'spatial_ref_sys'; -- mora biti 0

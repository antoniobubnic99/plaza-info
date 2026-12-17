-- PlažaInfo — Security Advisor razrješenje (2026-09-16).
-- Primjenjuje se ISKLJUČIVO na Supabase projekt PlazaInfo (izolacija).
--
-- Pokriva: Function Search Path Mutable (set_updated_at, beaches_near),
-- SECURITY DEFINER funkcije javno pozivljive bez namjere (apply_beach_submission,
-- upsert_beach, hit_rate_limit, rls_auto_enable). Namjerne SECURITY DEFINER
-- agregatorske funkcije (beach_crowd_summary, crowd_counts, latest_crowd_levels)
-- i 3 RLS-bez-policyja nalaza (checkins, crowd_reports, rate_limits) ostaju
-- netaknute — dismiss u dashboardu, ne code-fix (vidi plan).
--
-- NAMJERNO IZOSTAVLJENO — spatial_ref_sys (RLS Disabled in Public) i
-- st_estimatedextent (SECURITY DEFINER×2 uloge): oba su objekti u vlasništvu
-- postgis ekstenzije. `alter extension postgis set schema extensions;` puca s
-- "0A000: extension postgis does not support SET SCHEMA" (nije relocatable), a
-- `alter table spatial_ref_sys enable row level security;` puca s
-- "42501: must be owner of table spatial_ref_sys" — projektna `postgres` rola na
-- Supabaseu nije vlasnik ekstenzijskih objekata pa ih ne može mijenjati. Drop+
-- recreate ekstenzije bi obrisao `beaches.location` (geography) i sve ovisno —
-- neprihvatljiv rizik. Ova 2 nalaza (1 error + 6 warn) nisu rješiva SQL-om na
-- ovom projektu — dismiss u dashboardu (korak 5).

-- ── 1. search_path na funkcije koje su ga imale mutable ────────────────────────
create or replace function public.set_updated_at()
returns trigger language plpgsql
set search_path = public, extensions
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.beaches_near(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 20000,
  p_limit int default 50
)
returns table (
  id uuid,
  slug text,
  name_hr text,
  name_en text,
  lat double precision,
  lng double precision,
  surface_type surface_type,
  region text,
  municipality text,
  amenities jsonb,
  flags jsonb,
  distance_m double precision
)
language sql stable
set search_path = public, extensions
as $$
  select
    b.id, b.slug, b.name_hr, b.name_en,
    st_y(b.location::geometry), st_x(b.location::geometry),
    b.surface_type, b.region, b.municipality,
    b.amenities, b.flags,
    st_distance(b.location, st_point(p_lng, p_lat)::geography) as distance_m
  from beaches b
  where st_dwithin(b.location, st_point(p_lng, p_lat)::geography, p_radius_m)
  order by b.location <-> st_point(p_lng, p_lat)::geography
  limit p_limit;
$$;

-- ── 3. Re-lock privilegiranih funkcija (live baza je odstupila od migracija
--       0004/0009/0011/0012 koje su ovo već trebale zaključati) ────────────────
-- Tijelo prepisano iz 0011 (zadnja verzija — parking naplata iz 0010 + ocjena
-- iz 0011), NE iz 0004/0009 (starija verzija bez tih grana).
create or replace function public.apply_beach_submission(p_id uuid)
returns uuid
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  s beach_submissions;
  v_surface surface_type;
  v_slug text;
  v_id uuid;
  n int := 1;
begin
  select * into s from beach_submissions where id = p_id and status = 'pending';
  if not found then
    return null;
  end if;

  -- Parking za postojeću plažu.
  if s.kind = 'parking' and s.target_beach_id is not null then
    update beaches b set
      parking_lat = s.parking_lat,
      parking_lng = s.parking_lng,
      parking_distance_m = case
        when s.parking_lat is not null and s.parking_lng is not null then
          round(st_distance(
            b.location,
            st_setsrid(st_makepoint(s.parking_lng, s.parking_lat), 4326)::geography
          ))::int
        else null
      end,
      parking_fee_status = coalesce(
        nullif(s.parking_fee_status, 'unknown'),
        b.parking_fee_status
      ),
      parking_price_text = coalesce(nullif(s.parking_price_text, ''), b.parking_price_text),
      parking_note = coalesce(nullif(s.parking_note, ''), b.parking_note)
    where b.id = s.target_beach_id
    returning b.id into v_id;

    -- Ocjena je vezana uz PLAŽU, pa vrijedi i kad je prijava bila o parkingu.
    if s.rating is not null and v_id is not null then
      insert into reviews (beach_id, user_id, rating, status)
      values (v_id, s.submitted_by, s.rating, 'approved');
    end if;

    update beach_submissions set status = 'approved' where id = p_id;
    return v_id;
  end if;

  -- Nova plaža: svedi slobodni surface na enum ako je valjan, inače null.
  begin
    v_surface := s.surface::surface_type;
  exception when others then
    v_surface := null;
  end;

  -- Jedinstveni slug (bazni iz forme, po potrebi -2, -3, …).
  v_slug := coalesce(nullif(s.slug_base, ''), 'plaza');
  while exists (select 1 from beaches where slug = v_slug) loop
    n := n + 1;
    v_slug := coalesce(nullif(s.slug_base, ''), 'plaza') || '-' || n;
  end loop;

  insert into beaches (
    slug, name_hr, name_en, location, region, municipality,
    surface_type, length_m, description_hr, description_en, amenities, flags,
    parking_lat, parking_lng, parking_distance_m,
    parking_fee_status, parking_price_text, parking_note
  ) values (
    v_slug, s.name_hr, s.name_en,
    st_setsrid(st_makepoint(s.lng, s.lat), 4326)::geography,
    s.region, s.municipality, v_surface, s.length_m, s.description_hr, s.description_en,
    coalesce(s.amenities, '{}'::jsonb), coalesce(s.flags, '{}'::jsonb),
    s.parking_lat, s.parking_lng,
    case
      when s.parking_lat is not null and s.parking_lng is not null then
        round(st_distance(
          st_setsrid(st_makepoint(s.lng, s.lat), 4326)::geography,
          st_setsrid(st_makepoint(s.parking_lng, s.parking_lat), 4326)::geography
        ))::int
      else null
    end,
    coalesce(s.parking_fee_status, 'unknown'),
    nullif(s.parking_price_text, ''),
    nullif(s.parking_note, '')
  )
  returning id into v_id;

  -- Recenzija je odmah 'approved' jer je administrator već odobrio samu prijavu;
  -- drugi krug moderacije istog sadržaja ne bi ništa dodao.
  if s.rating is not null then
    insert into reviews (beach_id, user_id, rating, status)
    values (v_id, s.submitted_by, s.rating, 'approved');
  end if;

  update beach_submissions set status = 'approved', target_beach_id = v_id where id = p_id;
  return v_id;
end;
$$;

revoke execute on function public.apply_beach_submission(uuid)
  from public, anon, authenticated;
grant execute on function public.apply_beach_submission(uuid) to service_role;

create or replace function public.upsert_beach(
  p_slug text,
  p_name_hr text,
  p_name_en text,
  p_lat double precision,
  p_lng double precision,
  p_region text,
  p_municipality text,
  p_surface surface_type,
  p_izor_point_id text,
  p_osm_id text,
  p_amenities jsonb,
  p_flags jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid;
begin
  insert into beaches (
    slug, name_hr, name_en, location, region, municipality,
    surface_type, izor_point_id, osm_id, amenities, flags
  ) values (
    p_slug, p_name_hr, p_name_en,
    st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
    p_region, p_municipality, p_surface, p_izor_point_id, p_osm_id,
    coalesce(p_amenities, '{}'::jsonb), coalesce(p_flags, '{}'::jsonb)
  )
  on conflict (slug) do update set
    name_hr = excluded.name_hr,
    name_en = excluded.name_en,
    location = excluded.location,
    region = excluded.region,
    municipality = excluded.municipality,
    surface_type = excluded.surface_type,
    izor_point_id = excluded.izor_point_id,
    osm_id = excluded.osm_id,
    amenities = excluded.amenities,
    flags = excluded.flags
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.upsert_beach(
  text, text, text, double precision, double precision, text, text,
  surface_type, text, text, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.upsert_beach(
  text, text, text, double precision, double precision, text, text,
  surface_type, text, text, jsonb, jsonb
) to service_role;

revoke execute on function public.hit_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, text, integer, integer) to service_role;

-- ── 4. rls_auto_enable() — nije u migracijskoj povijesti ni u kodu (ručno
--       kreirana izravno na bazi); zaključaj pristup, ne diraj definiciju ─────
revoke execute on function public.rls_auto_enable()
  from public, anon, authenticated;

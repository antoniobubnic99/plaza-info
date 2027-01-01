-- 0015 — točnija gužva: izračun iz više prijava + neobavezna potvrda lokacije.
-- Primjenjuje se ISKLJUČIVO na Supabase projekt PlazaInfo (izolacija).
--
-- Pokreni PRIJE deploya koda koji je koristi. Migracija samo dodaje, pa stari kod
-- do deploya normalno radi; zato `latest_crowd_levels` ovdje namjerno ostaje.
-- Sigurno za ponovno pokretanje.

-- ── 1. Potvrda lokacije ────────────────────────────────────────────────────────
-- Sprema se samo ishod (da/ne). Koordinate prijave se NE zapisuju.
alter table public.crowd_reports
  add column if not exists on_site boolean not null default false;

-- Za brisanje oznaka uređaja (točka 4) bez čitanja cijele tablice.
create index if not exists crowd_reports_device_age_idx
  on public.crowd_reports (created_at)
  where device_hash is not null or report_lat is not null or report_lng is not null;

-- ── 2. Upis prijave ────────────────────────────────────────────────────────────
-- Udaljenost se računa ovdje, a ne u pregledniku, da se `on_site` ne može samo poslati.
-- Plaža je u bazi jedna točka: prag je 300 m + pola duljine plaže + nepreciznost GPS-a
-- (najviše 200 m). Vraća null ako plaža ne postoji, inače `on_site`.
create or replace function public.report_crowd(
  p_beach_id uuid,
  p_level public.crowd_level,
  p_device_hash text,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy_m double precision default null
)
returns boolean
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_on_site boolean;
begin
  select coalesce(
    st_dwithin(
      b.location,
      st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography,
      300
        + least(coalesce(b.length_m, 0), 3000) / 2.0
        + least(greatest(coalesce(p_accuracy_m, 0), 0), 200)
    ),
    false
  )
  into v_on_site
  from beaches b
  where b.id = p_beach_id;

  if not found then
    return null;
  end if;

  insert into crowd_reports (beach_id, level, device_hash, on_site)
  values (p_beach_id, p_level, p_device_hash, v_on_site);

  return v_on_site;
end;
$$;

revoke all on function public.report_crowd(
  uuid, public.crowd_level, text, double precision, double precision, double precision
) from public, anon, authenticated;
grant execute on function public.report_crowd(
  uuid, public.crowd_level, text, double precision, double precision, double precision
) to service_role;

-- ── 3. Trenutna gužva ──────────────────────────────────────────────────────────
-- Zadnja prijava svakog uređaja u 2 sata; težina se prepolovi svakih 45 min, a
-- prijava bez potvrde lokacije vrijedi pola. Prozor nije parametar, da javna uloga
-- ne može izvlačiti povijest.
create or replace function public.crowd_now()
returns table (
  beach_id uuid,
  level public.crowd_level,
  reporters integer,
  on_site_reporters integer,
  last_reported_at timestamptz
)
language sql stable security definer
set search_path = public
as $$
  with last_per_device as (
    select distinct on (cr.beach_id, coalesce(cr.device_hash, cr.id::text))
      cr.beach_id, cr.level, cr.on_site, cr.created_at
    from crowd_reports cr
    where cr.created_at > now() - interval '2 hours'
    order by cr.beach_id, coalesce(cr.device_hash, cr.id::text), cr.created_at desc
  ),
  weighted as (
    select
      d.*,
      case d.level when 'empty' then 0 when 'moderate' then 1 else 2 end as val,
      power(0.5, extract(epoch from now() - d.created_at) / 2700.0)
        * case when d.on_site then 1.0 else 0.5 end as w
    from last_per_device d
  ),
  agg as (
    select
      w.beach_id,
      sum(w.val * w.w) / sum(w.w) as score,
      count(*)::int as reporters,
      (count(*) filter (where w.on_site))::int as on_site_reporters,
      max(w.created_at) as last_reported_at
    from weighted w
    group by w.beach_id
  )
  select
    a.beach_id,
    (case when a.score < 2.0 / 3 then 'empty'
          when a.score < 4.0 / 3 then 'moderate'
          else 'packed' end)::public.crowd_level,
    a.reporters, a.on_site_reporters, a.last_reported_at
  from agg a;
$$;

revoke all on function public.crowd_now() from public;
grant execute on function public.crowd_now() to anon, authenticated, service_role;

-- ── 4. Rok čuvanja oznake uređaja: 30 dana ─────────────────────────────────────
-- Razina i vrijeme ostaju (za buduću „uobičajenu gužvu po satu"), veza s uređajem ne.
-- Zove je /api/health, koji keep-alive workflow pinga dva puta dnevno.
create or replace function public.purge_crowd_devices()
returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  update crowd_reports
  set device_hash = null, report_lat = null, report_lng = null
  where created_at < now() - interval '30 days'
    and (device_hash is not null or report_lat is not null or report_lng is not null);
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

revoke all on function public.purge_crowd_devices() from public, anon, authenticated;
grant execute on function public.purge_crowd_devices() to service_role;

-- ── 5. Popularnost: gužva se više ne može „naklikati" ──────────────────────────
-- Prije: svaka anonimna prijava ikad = +1 bod. Sada: različiti uređaji s potvrđenom
-- lokacijom u zadnjih 30 dana, najviše 10 bodova. Potpis ostaje isti, pa view
-- beaches_geo (0010) ne treba dirati.
create or replace function public.crowd_counts()
returns table (beach_id uuid, cnt bigint)
language sql stable security definer
set search_path = public
as $$
  select cr.beach_id, least(count(distinct cr.device_hash), 10)
  from crowd_reports cr
  where cr.on_site and cr.created_at > now() - interval '30 days'
  group by cr.beach_id;
$$;

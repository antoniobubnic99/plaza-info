-- PlažaInfo — najbliži kafić, restoran, WC i tuš po plaži (redizajn, 2027-01).
-- Primjenjuje se ISKLJUČIVO na Supabase projekt PlazaInfo (izolacija).
--
-- ZAŠTO: `beaches.amenities` nosi samo da/ne, a „bar" ondje spaja kafić, bar i restoran.
-- Stranica plaže treba točku i udaljenost po vrsti. Parking ostaje na `beaches` (0006/0010)
-- jer ima vlastite podatke (naplata, napomena, korisnički ispravci).
--
-- Sigurno i prije i poslije deploya: kod bez ove tablice radi, samo prikaže manje.
-- `beaches_geo` se namjerno NE dira. Podatke puni `scripts/seed-places.ts`.

-- ── 1. Najbliže mjesto po vrsti ────────────────────────────────────────────────
create table if not exists public.beach_places (
  beach_id uuid not null references public.beaches (id) on delete cascade,
  kind text not null check (kind in ('cafe', 'restaurant', 'wc', 'shower')),
  name text, -- naziv iz OSM-a; null kad ga OSM nema
  lat double precision not null,
  lng double precision not null,
  distance_m integer not null check (distance_m >= 0), -- zračna udaljenost
  osm_id text,
  updated_at timestamptz not null default now(),
  primary key (beach_id, kind)
);

alter table public.beach_places enable row level security;

drop policy if exists "beach_places public read" on public.beach_places;
create policy "beach_places public read" on public.beach_places
  for select to anon, authenticated using (true);

-- Javno samo čitanje; upis ide isključivo preko service_role (seed skripta).
revoke all on public.beach_places from anon, authenticated;
grant select on public.beach_places to anon, authenticated;
grant all on public.beach_places to service_role;

-- ── 2. Naslovna fotografija po plaži (sličice u popisu) ────────────────────────
-- Isti izbor kao getBeachHeroPhoto: najnovija odobrena fotka plaže.
-- security_invoker → vrijede RLS pravila tablice `photos`.
create or replace view public.beach_covers
with (security_invoker = true) as
select distinct on (beach_id) beach_id, url
from public.photos
where status = 'approved' and kind = 'beach'
order by beach_id, created_at desc;

grant select on public.beach_covers to anon, authenticated;

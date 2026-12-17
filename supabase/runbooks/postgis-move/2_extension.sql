-- PostGIS move, korak 2/3 — ponovno kreiraj ekstenziju u schemi `extensions`.
-- Ako `drop extension` javi "must be owner of extension postgis":
--   Dashboard → Database → Extensions → postgis → isključi (Disable), pa uključi
--   (Enable) i kao schema odaberi `extensions`. Zatim preskoči ovu skriptu.
drop extension postgis;
create extension postgis with schema extensions;

select n.nspname as postgis_schema from pg_extension e
join pg_namespace n on n.oid = e.extnamespace where e.extname = 'postgis';  -- mora biti: extensions

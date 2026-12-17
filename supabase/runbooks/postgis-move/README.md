# Premještanje PostGIS-a iz `public` u `extensions`

Rješava Supabase upozorenje `rls_disabled_in_public` za `spatial_ref_sys`.
Pokreni redom u SQL Editoru projekta PlazaInfo, tek nakon backupa (Database → Backups).
1. `1_prepare.sql` — sprema koordinate + definicije, skida ovisnosti (atomarno)
2. `2_extension.sql` — ponovno kreira PostGIS u `extensions`
3. `3_restore.sql` — vraća kolonu, indeks, view, funkciju (atomarno) i briše privremenu schemu

Između koraka 1 i 3 stranica ne prikazuje plaže — izvedi sva tri odjednom (par minuta).
Ako korak 3 pukne, koordinate su i dalje u `_pgmove.beach_location`; javi grešku.
Naknadno: Security Advisor → Refresh; upozorenje mora nestati.

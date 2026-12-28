# Sigurnosno testiranje (Strix)

Strix skillovi u `.claude/skills/` su nepromijenjena kopija iz [usestrix/strix](https://github.com/usestrix/strix), commit `1435efc`, Apache-2.0 (`.claude/skills/STRIX-LICENSE`).

- Skeniraj **svježi klon, nikad radni direktorij**: Strix montira mapu u sandbox s pravom pisanja, a lokalne `.env` datoteke sadrže prave ključeve.
- Ne skeniraj produkciju bez izričitog odobrenja: agenti šalju prave exploite i mijenjaju podatke. Naplata te slanje mailova i objava uvijek su izvan opsega.
- Koristi lokalni CLI. `strix cloud` šalje izvorni kod na app.strix.ai i troši kredite, pa prvo pitaj.
- Uvijek postavi `--max-budget`. Nalazi idu u `strix_runs/` i ne commitaju se.

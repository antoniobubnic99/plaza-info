/**
 * PlažaInfo — najbliži kafić, restoran, WC i tuš po plaži (tablica `beach_places`, 0014).
 *
 * Za razliku od seed-amenities.ts (samo da/ne), ovdje se sprema TOČKA i zračna udaljenost,
 * a kafić i restoran su odvojene vrste. Izvor: OpenStreetMap (Overpass), isti županijski
 * chunkovi, retry i disk-cache (`data/places-cache/`).
 *
 * Pokretanje (iz .env.local):  NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *   npx tsx scripts/seed-places.ts --dry     # samo ispis, bez upisa
 *   npx tsx scripts/seed-places.ts           # izračuna i upiše za sve plaže
 *
 * IDEMPOTENTNO: svako pokretanje upiše isti rezultat, a retke za mjesta kojih više nema briše.
 * NE IZMIŠLJA PODATKE: bez OSM točke unutar granice nema retka.
 * IZOLACIJA: piše ISKLJUČIVO u PlazaInfo Supabase projekt (preko env-a) — nikad drugdje.
 */
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/** Učitaj .env.local bez ovisnosti (dotenv nije instaliran). Postavlja samo nepostavljene ključeve. */
function loadEnvLocal(): void {
  const file = join(dirname(fileURLToPath(import.meta.url)), '..', '.env.local');
  if (!existsSync(file)) return;
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = val;
  }
}

type Chunk = { name: string; bbox: [number, number, number, number] };
const COAST_CHUNKS: Chunk[] = [
  { name: 'Istra', bbox: [44.65, 13.45, 45.55, 14.35] },
  { name: 'Kvarner', bbox: [44.4, 14.2, 45.45, 15.05] },
  { name: 'Lika-Senj', bbox: [44.2, 14.6, 45.05, 15.5] },
  { name: 'Zadar', bbox: [43.75, 14.75, 44.5, 15.9] },
  { name: 'Šibenik', bbox: [43.35, 15.4, 44.05, 16.35] },
  { name: 'Split', bbox: [42.95, 15.9, 43.75, 17.35] },
  { name: 'Dubrovnik', bbox: [42.3, 17.0, 43.25, 18.65] },
];

const PLACE_KINDS = ['cafe', 'restaurant', 'wc', 'shower'] as const;
type PlaceKind = (typeof PLACE_KINDS)[number];

/** Dokle se mjesto još smatra „najbližim plaži". Tuš dalje od plaže nije tuš te plaže. */
const MAX_DISTANCE_M: Record<PlaceKind, number> = {
  cafe: 1500,
  restaurant: 1500,
  wc: 1500,
  shower: 300,
};

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const OVERPASS_RETRIES = 4;
const INTER_CHUNK_DELAY_MS = 30000; // razmak NAKON stvarnog mrežnog dohvata (ne nakon cache-hita)
const UPSERT_BATCH = 500;
const CACHE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'data', 'places-cache');

type OverpassElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

type Place = { osmId: string; kind: PlaceKind; name: string | null; lat: number; lng: number };

function haversineM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** OSM tagovi → vrsta. „bar" ide uz kafiće: caffe bar se u HR mapira i kao cafe i kao bar. */
function classify(tags: Record<string, string> | undefined): PlaceKind | null {
  if (!tags || tags.access === 'private' || tags.access === 'no') return null;
  switch (tags.amenity) {
    case 'cafe':
    case 'bar':
      return 'cafe';
    case 'restaurant':
      return 'restaurant';
    case 'toilets':
      return 'wc';
    case 'shower':
      return 'shower';
    default:
      return null;
  }
}

async function fetchOverpass(bbox: [number, number, number, number]): Promise<OverpassElement[]> {
  const query = `[out:json][timeout:180];
nwr["amenity"~"^(shower|toilets|bar|cafe|restaurant)$"](${bbox.join(',')});
out center tags;`;

  let lastErr: unknown;
  for (let attempt = 1; attempt <= OVERPASS_RETRIES; attempt++) {
    const endpoint = OVERPASS_ENDPOINTS[(attempt - 1) % OVERPASS_ENDPOINTS.length];
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': 'PlazaInfo-seed/1.0 (https://plaza-info; beach places seeding)',
        },
        body: 'data=' + encodeURIComponent(query),
      });
      if (!res.ok) throw new Error(`Overpass ${res.status} ${res.statusText}`);
      const json = (await res.json()) as { elements?: OverpassElement[]; remark?: string };
      // Overpass timeout vraća 200 s djelomičnim podacima i `remark` — to se ne smije cacheirati.
      if (json.remark) throw new Error(`Overpass: ${json.remark}`);
      return json.elements ?? [];
    } catch (err) {
      lastErr = err;
      if (attempt < OVERPASS_RETRIES) {
        const backoff = attempt * 20000; // 20s, 40s, 60s
        console.warn(
          `[places]   pokušaj ${attempt} (${endpoint}) pao: ${String(err)} — čekam ${backoff}ms`,
        );
        await sleep(backoff);
      }
    }
  }
  throw lastErr;
}

function toPlaces(els: OverpassElement[]): Place[] {
  const places: Place[] = [];
  for (const el of els) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const kind = classify(el.tags);
    if (lat == null || lng == null || !kind) continue;
    places.push({ osmId: `${el.type}/${el.id}`, kind, name: el.tags?.name ?? null, lat, lng });
  }
  return places;
}

/** Sva mjesta cijele obale. Chunkovi se preklapaju, pa se duplikati miču po OSM id-u. */
async function collectPlaces(): Promise<Place[]> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const byId = new Map<string, Place>();
  for (const chunk of COAST_CHUNKS) {
    const file = join(CACHE_DIR, `${chunk.name}.json`);
    const cached = existsSync(file);
    const places = cached
      ? (JSON.parse(readFileSync(file, 'utf8')) as Place[])
      : toPlaces(await fetchOverpass(chunk.bbox));
    if (!cached) writeFileSync(file, JSON.stringify(places), 'utf8');
    for (const p of places) byId.set(p.osmId, p);
    console.log(`[places] ${chunk.name}: ${places.length}${cached ? ' (cache)' : ''}`);
    if (!cached) await sleep(INTER_CHUNK_DELAY_MS);
  }
  return [...byId.values()];
}

type BeachRow = { id: string; lat: number; lng: number; name_hr: string };
type PlaceRow = {
  beach_id: string;
  kind: PlaceKind;
  name: string | null;
  lat: number;
  lng: number;
  distance_m: number;
  osm_id: string;
  updated_at: string;
};

function nearestByKind(beach: BeachRow, places: Place[], now: string): PlaceRow[] {
  const best = new Map<PlaceKind, { place: Place; d: number }>();
  for (const place of places) {
    const d = haversineM(beach.lat, beach.lng, place.lat, place.lng);
    if (d > MAX_DISTANCE_M[place.kind]) continue;
    const current = best.get(place.kind);
    if (!current || d < current.d) best.set(place.kind, { place, d });
  }
  return [...best.values()].map(({ place, d }) => ({
    beach_id: beach.id,
    kind: place.kind,
    name: place.name,
    lat: place.lat,
    lng: place.lng,
    distance_m: Math.round(d),
    osm_id: place.osmId,
    updated_at: now,
  }));
}

async function main(): Promise<void> {
  loadEnvLocal();
  const dry = process.argv.includes('--dry');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Nedostaje NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  }
  const db = createClient(url, key, { auth: { persistSession: false } });

  const { data, error } = await db.from('beaches_geo').select('id,lat,lng,name_hr').order('name_hr');
  if (error) throw new Error(`Dohvat plaža: ${error.message}`);
  const beaches = (data ?? []) as BeachRow[];

  const places = await collectPlaces();
  if (places.length === 0) throw new Error('Nijedno mjesto nije dohvaćeno — provjeri Overpass / cache.');

  const now = new Date().toISOString();
  const rows = beaches.flatMap((b) => nearestByKind(b, places, now));
  const totals = Object.fromEntries(
    PLACE_KINDS.map((k) => [k, rows.filter((r) => r.kind === k).length]),
  );
  console.log(`[places] Plaža: ${beaches.length}, OSM mjesta: ${places.length}. Po vrsti:`, totals);

  if (dry) {
    for (const r of rows.slice(0, 20)) {
      const beach = beaches.find((b) => b.id === r.beach_id);
      console.log(`[places] (dry) ${beach?.name_hr}: ${r.kind} ${r.name ?? ''} ${r.distance_m} m`);
    }
    return;
  }

  for (let i = 0; i < rows.length; i += UPSERT_BATCH) {
    const { error: upErr } = await db.from('beach_places').upsert(rows.slice(i, i + UPSERT_BATCH));
    if (upErr) throw new Error(`Upis beach_places: ${upErr.message}`);
  }
  // Tek kad je SVE upisano: makni retke iz ranijih pokretanja koji više ne vrijede.
  const { error: delErr } = await db.from('beach_places').delete().lt('updated_at', now);
  if (delErr) throw new Error(`Brisanje zastarjelih: ${delErr.message}`);
  console.log(`[places] Gotovo. Upisano redaka: ${rows.length}.`);
}

main().catch((err) => {
  console.error('[places] PAO:', err);
  process.exit(1);
});

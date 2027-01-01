// PlažaInfo — dohvat plaža (server + klijent kompatibilno; koristi anon Supabase klijent).
import { supabase } from './supabase';
import {
  dbToBeach,
  type Beach,
  type BeachPlace,
  type BeachRow,
  type CrowdLevel,
  type NearbyKind,
  type SeaAssessment,
} from './beaches';

/** Zadnji službeni uzorak kakvoće mora (IZOR) za jednu plažu. */
export interface SeaQualitySample {
  assessment: SeaAssessment | null;
  sampledAt: string; // YYYY-MM-DD
  seaTemp: number | null;
  source: string;
}

/**
 * Sve plaže iz `beaches_geo` viewa (statični podaci + lat/lng).
 * Za pilot regiju skup je malen (~70), pa učitavamo sve i filtriramo/sortiramo na klijentu.
 * Vraća [] ako Supabase nije konfiguriran (npr. prije nego env zaživi) — UI to elegantno pokrije.
 */
export async function getBeaches(): Promise<Beach[]> {
  if (!supabase) return [];
  const [{ data, error }, covers] = await Promise.all([
    supabase
      .from('beaches_geo')
      .select(BEACH_COLUMNS)
      .order('popularity_score', { ascending: false })
      .order('name_hr', { ascending: true }), // tie-break: abecedno kad je popularnost jednaka
    getBeachCovers(),
  ]);

  if (error) {
    console.error('[queries] getBeaches:', error.message);
    return [];
  }
  return (data as BeachRow[]).map((row) => ({
    ...dbToBeach(row),
    coverUrl: covers.get(row.id) ?? null,
  }));
}

/** PostgREST: tablica/view ne postoji — migracija 0014 još nije pokrenuta, nije greška. */
const MISSING_RELATION = 'PGRST205';

/** Naslovna fotografija po plaži (view `beach_covers`, 0014). Prazno dok migracije nema. */
async function getBeachCovers(): Promise<Map<string, string>> {
  if (!supabase) return new Map();
  const { data, error } = await supabase.from('beach_covers').select('beach_id, url');
  if (error) {
    if (error.code !== MISSING_RELATION) console.error('[queries] getBeachCovers:', error.message);
    return new Map();
  }
  return new Map((data as { beach_id: string; url: string }[]).map((r) => [r.beach_id, r.url]));
}

/**
 * Najbliži kafić, restoran, WC i tuš za plažu (tablica `beach_places`, 0014).
 * Vraća [] kad podataka nema — UI to čita kao „ne znamo", ne kao „nema ničega".
 */
export async function getBeachPlaces(beachId: string): Promise<BeachPlace[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('beach_places')
    .select('kind, name, lat, lng, distance_m')
    .eq('beach_id', beachId);
  if (error) {
    if (error.code !== MISSING_RELATION) console.error('[queries] getBeachPlaces:', error.message);
    return [];
  }
  return (
    data as { kind: NearbyKind; name: string | null; lat: number; lng: number; distance_m: number }[]
  ).map(({ distance_m, ...place }) => ({ ...place, distanceM: distance_m }));
}

// Zajednički skup stupaca za `beaches_geo` (statični podaci + lat/lng).
const BEACH_COLUMNS =
  'id, slug, name_hr, name_en, lat, lng, region, municipality, surface_type, length_m, orientation, description_hr, description_en, izor_point_id, osm_id, amenities, flags, rating_avg, rating_count, sea_assessment, parking_lat, parking_lng, parking_distance_m, parking_fee_status, parking_price_text, parking_note, popularity_score';

/**
 * Slugovi svih plaža — lagani dohvat za `generateStaticParams` detalj-stranice.
 * Vraća [] ako Supabase nije konfiguriran.
 */
export async function getBeachSlugs(): Promise<string[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('beaches_geo').select('slug');
  if (error) {
    console.error('[queries] getBeachSlugs:', error.message);
    return [];
  }
  return (data as { slug: string }[]).map((r) => r.slug);
}

/**
 * Jedna plaža po slugu (za detalj-stranicu). Vraća null ako ne postoji ili Supabase nije konfiguriran.
 */
export async function getBeachBySlug(slug: string): Promise<Beach | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('beaches_geo')
    .select(BEACH_COLUMNS)
    .eq('slug', slug)
    .maybeSingle();

  if (error) {
    console.error('[queries] getBeachBySlug:', error.message);
    return null;
  }
  return data ? dbToBeach(data as BeachRow) : null;
}

/**
 * Zadnji službeni uzorak kakvoće mora za plažu (IZOR). Najnoviji po `sampled_at`.
 * Vraća null ako nema podatka ili Supabase nije konfiguriran. Anon smije čitati (public read policy).
 */
export async function getBeachSeaQuality(
  beachId: string,
): Promise<SeaQualitySample | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('sea_quality')
    .select('assessment, sampled_at, sea_temp, source')
    .eq('beach_id', beachId)
    .order('sampled_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('[queries] getBeachSeaQuality:', error.message);
    return null;
  }
  if (!data) return null;
  const row = data as {
    assessment: SeaAssessment | null;
    sampled_at: string;
    sea_temp: number | null;
    source: string;
  };
  return {
    assessment: row.assessment,
    sampledAt: row.sampled_at,
    seaTemp: row.sea_temp,
    source: row.source,
  };
}

/** Trenutna gužva na plaži, izračunata iz svih prijava u zadnja 2 sata. */
export interface CrowdReportSummary {
  level: CrowdLevel;
  reporters: number; // različitih uređaja
  onSiteReporters: number; // od toga s potvrđenom lokacijom
  lastReportedAt: string; // ISO timestamptz
}

/**
 * Trenutna gužva po plaži (RPC `crowd_now`, 0015). Vraća mapu beachId → sažetak.
 * Greška se BACA, a ne pretvara u praznu mapu: „ne znamo" i „nema prijava" nisu isto,
 * pa crowdStore kod kvara zadrži zadnje poznato stanje.
 */
export async function getCrowdNow(): Promise<Record<string, CrowdReportSummary>> {
  if (!supabase) return {};
  const { data, error } = await supabase.rpc('crowd_now');
  if (error) {
    console.error('[queries] getCrowdNow:', error.message);
    throw new Error(error.message);
  }
  const map: Record<string, CrowdReportSummary> = {};
  for (const row of (data ?? []) as {
    beach_id: string;
    level: CrowdLevel;
    reporters: number;
    on_site_reporters: number;
    last_reported_at: string;
  }[]) {
    map[row.beach_id] = {
      level: row.level,
      reporters: row.reporters,
      onSiteReporters: row.on_site_reporters,
      lastReportedAt: row.last_reported_at,
    };
  }
  return map;
}

/** Odobrena korisnička recenzija plaže (javno vidljiva). */
export interface BeachReview {
  id: string;
  rating: number; // 1–5
  body: string | null;
  createdAt: string; // ISO timestamptz
}

/**
 * Odobrene recenzije za plažu (najnovije prve). Anon smije čitati samo `approved`
 * (RLS policy). Vraća [] ako nema odobrenih ili Supabase nije konfiguriran.
 */
export async function getBeachReviews(beachId: string): Promise<BeachReview[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('reviews')
    .select('id, rating, body, created_at')
    .eq('beach_id', beachId)
    .eq('status', 'approved')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    console.error('[queries] getBeachReviews:', error.message);
    return [];
  }
  return (data as { id: string; rating: number; body: string | null; created_at: string }[]).map(
    (r) => ({ id: r.id, rating: r.rating, body: r.body, createdAt: r.created_at }),
  );
}

export interface BeachPhoto {
  id: string;
  url: string;
  source: string; // 'user' | 'wikimedia' | 'mapillary'
  attribution: string | null; // autor/izvor (obavezno za CC-seedane slike)
  license: string | null; // npr. 'CC BY-SA 4.0'
}

type PhotoRow = {
  id: string;
  url: string;
  source?: string | null;
  attribution?: string | null;
  license?: string | null;
};

function rowToPhoto(p: PhotoRow): BeachPhoto {
  return {
    id: p.id,
    url: p.url,
    source: p.source ?? 'user',
    attribution: p.attribution ?? null,
    license: p.license ?? null,
  };
}

const PHOTO_COLUMNS = 'id, url, source, attribution, license';

/**
 * Odobrene fotke za plažu (najnovije prve). Anon smije čitati samo `approved` ili
 * `is_official` (RLS policy). Vraća [] ako nema odobrenih ili Supabase nije konfiguriran.
 * Fotke parkinga (`kind='parking'`, 0010) namjerno NE ulaze u galeriju plaže.
 */
export async function getBeachPhotos(beachId: string): Promise<BeachPhoto[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('photos')
    .select(PHOTO_COLUMNS)
    .eq('beach_id', beachId)
    .eq('status', 'approved')
    .eq('kind', 'beach')
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) {
    console.error('[queries] getBeachPhotos:', error.message);
    return [];
  }
  return (data as PhotoRow[]).map(rowToPhoto);
}

/**
 * Odobrene fotke PARKINGA te plaže (0010) — prikazuju se u panelu parkinga,
 * odvojeno od galerije plaže. Vraća [] ako nema odobrenih.
 */
export async function getParkingPhotos(beachId: string): Promise<BeachPhoto[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('photos')
    .select(PHOTO_COLUMNS)
    .eq('beach_id', beachId)
    .eq('status', 'approved')
    .eq('kind', 'parking')
    .order('created_at', { ascending: false })
    .limit(12);

  if (error) {
    console.error('[queries] getParkingPhotos:', error.message);
    return [];
  }
  return (data as PhotoRow[]).map(rowToPhoto);
}

/**
 * Najnovija odobrena fotka plaže (za hero/OG sliku), ili null.
 * Lagani upit (limit 1) — koristi ga `generateMetadata` da OG slika ne povuče cijelu galeriju.
 */
export async function getBeachHeroPhoto(beachId: string): Promise<BeachPhoto | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('photos')
    .select(PHOTO_COLUMNS)
    .eq('beach_id', beachId)
    .eq('status', 'approved')
    .eq('kind', 'beach')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('[queries] getBeachHeroPhoto:', error.message);
    return null;
  }
  return data ? rowToPhoto(data as PhotoRow) : null;
}

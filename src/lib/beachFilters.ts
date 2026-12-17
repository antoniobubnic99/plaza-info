// PlažaInfo — čiste funkcije za filtriranje/sortiranje plaža i vizualne oznake.
// Bez React/DOM ovisnosti — lako testabilno i dijeljeno između liste i karte.
import {
  beachName,
  type Beach,
  type CrowdLevel,
  type ParkingFeeStatus,
  type SeaAssessment,
  type SurfaceType,
} from './beaches';

export const SURFACE_TYPES: SurfaceType[] = ['sand', 'pebble', 'rock', 'concrete'];

// Filtrabilne zastavice (podskup BeachFlags koje seed/OSM stvarno puni + korisne).
export const FILTER_FLAGS = ['dogs', 'nudist', 'accessible'] as const;
export type FilterFlag = (typeof FILTER_FLAGS)[number];

// Filtrabilni sadržaji (booleani iz BeachAmenities; bez `rentals` koji je lista).
export const AMENITY_FILTERS = ['showers', 'wc', 'bar', 'loungers', 'lifeguard'] as const;
export type AmenityFilter = (typeof AMENITY_FILTERS)[number];

// Pragovi za „min rejting" dropdown (koristi agregat rating_avg iz 0005).
export const RATING_OPTIONS = [3, 4, 4.5] as const;

// Filtrabilne ocjene kakvoće mora (zadnji IZOR uzorak, sea_assessment iz 0008).
export const SEA_ASSESSMENTS: SeaAssessment[] = [
  'excellent',
  'good',
  'satisfactory',
  'unsatisfactory',
];

// Filtrabilne razine gužve (zadnja crowdsourced prijava, RPC latest_crowd_levels).
export const CROWD_LEVELS: CrowdLevel[] = ['empty', 'moderate', 'packed'];

// Boje markera po podlozi — usklađene s jadranskom paletom (globals.css).
const SURFACE_COLORS: Record<SurfaceType, string> = {
  sand: '#e0b84c',
  pebble: '#9aa0a6',
  rock: '#5b6b7a',
  concrete: '#94a3b8',
};
const UNKNOWN_SURFACE_COLOR = '#1f7fd4'; // sea-600

export function surfaceColor(surface: SurfaceType | null): string {
  return surface ? SURFACE_COLORS[surface] : UNKNOWN_SURFACE_COLOR;
}

// Boje gužve — usklađene s tokenima --color-crowd-* u globals.css.
const CROWD_COLORS: Record<CrowdLevel, string> = {
  empty: '#10a37f',
  moderate: '#c8860b',
  packed: '#c0392b',
};

export function crowdColor(level: CrowdLevel): string {
  return CROWD_COLORS[level];
}

// Boje ocjene kakvoće mora (IZOR) — od izvrsne (plavo-zelena) do nezadovoljavajuće (crvena).
const SEA_QUALITY_COLORS: Record<SeaAssessment, string> = {
  excellent: '#0d9488',
  good: '#10a37f',
  satisfactory: '#c8860b',
  unsatisfactory: '#c0392b',
};

export function seaQualityColor(assessment: SeaAssessment): string {
  return SEA_QUALITY_COLORS[assessment];
}

// Boje naplate parkinga (0010). „Nepoznato" zadržava dosadašnju plavu boju markera —
// odsutnost podatka ne smije izgledati kao tvrdnja da je parking besplatan.
const PARKING_FEE_COLORS: Record<ParkingFeeStatus, string> = {
  free: '#10a37f',
  paid: '#c8860b',
  unknown: '#1f5fae',
};

export function parkingFeeColor(status: ParkingFeeStatus): string {
  return PARKING_FEE_COLORS[status];
}

/** Boja markera: gužva ima prednost (aktualnija), inače podloga. */
export function markerColor(
  surface: SurfaceType | null,
  crowd: CrowdLevel | undefined,
): string {
  return crowd ? crowdColor(crowd) : surfaceColor(surface);
}

export interface BeachFilterState {
  query: string;
  surfaces: SurfaceType[];
  flags: FilterFlag[];
  amenities: AmenityFilter[];
  minRating: number; // 0 = bilo koji; inače prag na rating_avg
  seaAssessments: SeaAssessment[]; // prazno = bilo koja; inače OR po zadnjoj IZOR ocjeni
  crowds: CrowdLevel[]; // prazno = bilo koja; inače OR po zadnjoj prijavi gužve
  region: string | null; // odabrana županija iz prijedloga pretrage (null = sve)
}

export const EMPTY_FILTERS: BeachFilterState = {
  query: '',
  surfaces: [],
  flags: [],
  amenities: [],
  minRating: 0,
  seaAssessments: [],
  crowds: [],
  region: null,
};

/** Broj plaža koje stvarno nose svaku prisutnost-oznaku/sadržaj. */
export interface FilterCoverage {
  flags: Record<FilterFlag, number>;
  amenities: Record<AmenityFilter, number>;
}

/**
 * Pokrivenost prisutnost-filtera u učitanom skupu plaža.
 *
 * ZAŠTO: oznake i sadržaji su prisutnost-filtri — izostanak podatka se tretira kao „nema
 * toga" (za razliku od kategorijskih, gdje nepoznato ostaje vidljivo). Filter s nultom
 * pokrivenošću zato uvijek vraća prazan popis, što se čita kao pokvarena aplikacija.
 * Primjer: `lifeguard` je 0/844 jer cijela HR ima jednu OSM točku sa spasiocem.
 *
 * Računa se iz podataka, ne iz tvrdog popisa isključenja — filter se sam vrati čim prva
 * korisnička prijava donese podatak, bez izmjene koda.
 */
export function computeFilterCoverage(beaches: Beach[]): FilterCoverage {
  const flags = Object.fromEntries(FILTER_FLAGS.map((f) => [f, 0])) as Record<
    FilterFlag,
    number
  >;
  const amenities = Object.fromEntries(AMENITY_FILTERS.map((a) => [a, 0])) as Record<
    AmenityFilter,
    number
  >;
  for (const b of beaches) {
    for (const f of FILTER_FLAGS) if (b.flags[f]) flags[f] += 1;
    for (const a of AMENITY_FILTERS) if (b.amenities[a]) amenities[a] += 1;
  }
  return { flags, amenities };
}

export function hasActiveFilters(f: BeachFilterState): boolean {
  return (
    f.query.trim() !== '' ||
    f.surfaces.length > 0 ||
    f.flags.length > 0 ||
    f.amenities.length > 0 ||
    f.minRating > 0 ||
    f.seaAssessments.length > 0 ||
    f.crowds.length > 0 ||
    f.region !== null
  );
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export function filterBeaches(
  beaches: Beach[],
  filters: BeachFilterState,
  crowdLevels: Record<string, CrowdLevel> = {},
): Beach[] {
  const q = normalize(filters.query);
  const region = filters.region ? normalize(filters.region) : null;
  return beaches.filter((b) => {
    // Odabrana županija iz pretrage — tvrdi filter (korisnik je izabrao mjesto, ne pojam).
    if (region && normalize(b.region ?? '') !== region) return false;
    if (q) {
      const haystack = normalize(
        `${b.nameHr} ${b.nameEn ?? ''} ${b.municipality ?? ''} ${b.region ?? ''}`,
      );
      if (!haystack.includes(q)) return false;
    }
    // Kategorijski dropdown (podloga): isključi SAMO ako plaža ima poznatu vrijednost
    // koja se ne poklapa. Nepoznato (null) ostaje vidljivo — nepoznato ≠ negativno.
    if (filters.surfaces.length > 0) {
      if (b.surfaceType && !filters.surfaces.includes(b.surfaceType)) return false;
    }
    // Sadržaji/oznake su prisutnost-filtri: izostanak oznake znači „nema tog sadržaja".
    for (const flag of filters.flags) {
      if (!b.flags[flag]) return false;
    }
    for (const amenity of filters.amenities) {
      if (!b.amenities[amenity]) return false;
    }
    // Rejting: plaža BEZ ijedne ocjene nije loša plaža, samo neocijenjena — ne ispada
    // iz rezultata (isto načelo kao podloga/kakvoća mora). Prag se primjenjuje tek
    // kad postoji barem jedna odobrena recenzija.
    if (filters.minRating > 0 && b.ratingCount > 0 && b.ratingAvg < filters.minRating) {
      return false;
    }
    // Kakvoća mora (kategorijski): isto kao podloga — nepoznata ocjena ostaje vidljiva.
    if (filters.seaAssessments.length > 0) {
      if (b.seaAssessment && !filters.seaAssessments.includes(b.seaAssessment)) {
        return false;
      }
    }
    // Gužva (kategorijski): plaže bez ijedne prijave ostaju vidljive — nepoznato ≠ negativno.
    if (filters.crowds.length > 0) {
      const level = crowdLevels[b.id];
      if (level && !filters.crowds.includes(level)) return false;
    }
    return true;
  });
}

// URL search-params serijalizacija filtera (dijeljivo stanje). Prazne vrijednosti se izostavljaju.
export function filtersToSearchParams(f: BeachFilterState): URLSearchParams {
  const p = new URLSearchParams();
  if (f.query.trim()) p.set('q', f.query.trim());
  if (f.surfaces.length) p.set('surface', f.surfaces.join(','));
  if (f.flags.length) p.set('flag', f.flags.join(','));
  if (f.amenities.length) p.set('amenity', f.amenities.join(','));
  if (f.minRating > 0) p.set('rating', String(f.minRating));
  if (f.seaAssessments.length) p.set('sea', f.seaAssessments.join(','));
  if (f.crowds.length) p.set('crowd', f.crowds.join(','));
  if (f.region) p.set('region', f.region);
  return p;
}

export function filtersFromSearchParams(p: URLSearchParams): BeachFilterState {
  const csv = <T extends string>(key: string, allowed: readonly T[]): T[] => {
    const raw = p.get(key);
    if (!raw) return [];
    return raw.split(',').filter((v): v is T => (allowed as readonly string[]).includes(v));
  };
  const rating = Number(p.get('rating'));
  return {
    query: p.get('q') ?? '',
    surfaces: csv('surface', SURFACE_TYPES),
    flags: csv('flag', FILTER_FLAGS),
    amenities: csv('amenity', AMENITY_FILTERS),
    minRating: RATING_OPTIONS.includes(rating as (typeof RATING_OPTIONS)[number]) ? rating : 0,
    seaAssessments: csv('sea', SEA_ASSESSMENTS),
    crowds: csv('crowd', CROWD_LEVELS),
    region: p.get('region'),
  };
}

// Haversine udaljenost u kilometrima.
export function haversineKm(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export interface BeachWithDistance extends Beach {
  distanceKm: number;
}

/** Sortira po udaljenosti od zadane točke (najbliže prvo). */
export function sortByDistance(
  beaches: Beach[],
  fromLat: number,
  fromLng: number,
): BeachWithDistance[] {
  return beaches
    .map((b) => ({
      ...b,
      distanceKm: haversineKm(fromLat, fromLng, b.lat, b.lng),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/** Sortira abecedno po imenu u zadanom jeziku. */
export function sortByName(beaches: Beach[], locale: string): Beach[] {
  return [...beaches].sort((a, b) =>
    beachName(a, locale).localeCompare(beachName(b, locale), locale),
  );
}

/**
 * Sortira po popularnosti (kombinirani signal iz beaches_geo, 0009) — najviše prvo.
 * Plaže bez ijednog signala (score 0) padnu na dno, ali ostaju u popisu.
 * Tie-break: abecedno po imenu, da je poredak stabilan i predvidiv.
 */
export function sortByPopularity(beaches: Beach[], locale: string): Beach[] {
  return [...beaches].sort((a, b) => {
    if (b.popularityScore !== a.popularityScore) {
      return b.popularityScore - a.popularityScore;
    }
    return beachName(a, locale).localeCompare(beachName(b, locale), locale);
  });
}

// Doprinosi indeksu kvalitete. Zbroj maksimuma = 100.
const SEA_POINTS: Record<SeaAssessment, number> = {
  excellent: 40,
  good: 30,
  satisfactory: 15,
  unsatisfactory: 0,
};
const POINTS_PER_AMENITY = 6; // 5 sadržaja × 6 = 30
const MAX_AMENITY_POINTS = 30;
const MAX_POPULARITY_POINTS = 20;
const DETAIL_POINTS = 10; // poznata podloga + poznat parking

/**
 * Indeks kvalitete (0–100) iz podataka koje o plaži VEĆ imamo — kakvoća mora (IZOR),
 * sadržaji, popularnost i potpunost podataka.
 *
 * NIJE ocjena korisnika i ne prikazuje se kao zvjezdice. Služi samo dok plaža nema
 * nijednu recenziju; čim stigne prva, prosjek recenzija preuzima prikaz. Namjerno se
 * ne uvoze vanjske ocjene (Google Maps ToS zabranjuje trajno spremanje i prikaz izvan
 * njihove karte), pa ovdje nema izmišljenih ni tuđih podataka.
 */
export function qualityIndex(beach: Beach): number {
  let score = 0;
  if (beach.seaAssessment) score += SEA_POINTS[beach.seaAssessment];

  const amenityCount = AMENITY_FILTERS.filter((a) => beach.amenities[a]).length;
  score += Math.min(amenityCount * POINTS_PER_AMENITY, MAX_AMENITY_POINTS);

  score += Math.min(beach.popularityScore, MAX_POPULARITY_POINTS);

  const knownDetails = [beach.surfaceType != null, beach.parkingDistanceM != null].filter(
    Boolean,
  ).length;
  score += (knownDetails / 2) * DETAIL_POINTS;

  return Math.round(Math.min(score, 100));
}

/** Formatira udaljenost za prikaz (m ispod 1 km, inače 1 decimala km). */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

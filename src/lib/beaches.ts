// Domenski tipovi i mapperi za plaže. Jezično neutralno spremanje; UI prevodi preko next-intl.

export type SurfaceType = 'sand' | 'pebble' | 'rock' | 'concrete';
export type SeaAssessment = 'excellent' | 'good' | 'satisfactory' | 'unsatisfactory';
export type CrowdLevel = 'empty' | 'moderate' | 'packed';

/**
 * Naplata parkinga (0010). `unknown` je punopravna vrijednost, a ne izostanak podatka:
 * portal radije prizna da ne zna nego da posjetitelju prikaže izmišljenu cijenu.
 */
export type ParkingFeeStatus = 'free' | 'paid' | 'unknown';

export const PARKING_FEE_STATUSES: ParkingFeeStatus[] = ['free', 'paid', 'unknown'];

export interface BeachAmenities {
  showers?: boolean;
  wc?: boolean;
  bar?: boolean;
  loungers?: boolean;
  rentals?: string[];
  lifeguard?: boolean;
}

export interface BeachFlags {
  sandy?: boolean;
  shade?: boolean;
  dogs?: boolean;
  nudist?: boolean;
  accessible?: boolean;
  shallow?: boolean;
  parking?: boolean;
  vibe?: 'calm' | 'party';
}

export interface Beach {
  id: string;
  slug: string;
  nameHr: string;
  nameEn: string | null;
  lat: number;
  lng: number;
  region: string | null;
  municipality: string | null;
  surfaceType: SurfaceType | null;
  lengthM: number | null;
  orientation: string | null;
  descriptionHr: string | null;
  descriptionEn: string | null;
  izorPointId: string | null;
  osmId: string | null;
  amenities: BeachAmenities;
  flags: BeachFlags;
  ratingAvg: number; // 0 kad nema odobrenih recenzija (agregat iz beaches_geo)
  ratingCount: number;
  seaAssessment: SeaAssessment | null; // ocjena najnovijeg IZOR uzorka (beaches_geo, 0008)
  parkingLat: number | null; // najbliži OSM parking (seed-parking.ts, 0006)
  parkingLng: number | null;
  parkingDistanceM: number | null; // zračna udaljenost plaža → parking, m
  parkingFeeStatus: ParkingFeeStatus; // naplata (0010); 'unknown' dok se ne sazna
  parkingPriceText: string | null; // slobodan iznos („2 EUR/hour") — samo prikaz
  parkingNote: string | null;
  popularityScore: number; // kombinirani signal za default sort (beaches_geo, 0009)
  coverUrl: string | null; // sličica za popis (beach_covers, 0014); puni je samo getBeaches
}

/** Vrste najbližih mjesta (0014). Parking nije ovdje: ima vlastita polja na plaži. */
export type NearbyKind = 'cafe' | 'restaurant' | 'wc' | 'shower';

export const NEARBY_KINDS: NearbyKind[] = ['cafe', 'restaurant', 'wc', 'shower'];

/** Najbliže mjesto jedne vrste uz plažu (tablica `beach_places`). */
export interface BeachPlace {
  kind: NearbyKind;
  name: string | null;
  lat: number;
  lng: number;
  distanceM: number; // zračna udaljenost
}

/** Red iz `beaches_geo` viewa ili `beaches_near` funkcije. */
export interface BeachRow {
  id: string;
  slug: string;
  name_hr: string;
  name_en: string | null;
  lat: number;
  lng: number;
  region: string | null;
  municipality: string | null;
  surface_type: SurfaceType | null;
  length_m?: number | null;
  orientation?: string | null;
  description_hr?: string | null;
  description_en?: string | null;
  izor_point_id?: string | null;
  osm_id?: string | null;
  amenities: BeachAmenities | null;
  flags: BeachFlags | null;
  rating_avg?: number | string | null; // numeric dolazi kao string preko PostgREST-a
  rating_count?: number | null;
  sea_assessment?: SeaAssessment | null;
  parking_lat?: number | null;
  parking_lng?: number | null;
  parking_distance_m?: number | null;
  parking_fee_status?: ParkingFeeStatus | null;
  parking_price_text?: string | null;
  parking_note?: string | null;
  popularity_score?: number | string | null; // numeric dolazi kao string preko PostgREST-a
}

export function dbToBeach(row: BeachRow): Beach {
  return {
    id: row.id,
    slug: row.slug,
    nameHr: row.name_hr,
    nameEn: row.name_en,
    lat: row.lat,
    lng: row.lng,
    region: row.region,
    municipality: row.municipality,
    surfaceType: row.surface_type,
    lengthM: row.length_m ?? null,
    orientation: row.orientation ?? null,
    descriptionHr: row.description_hr ?? null,
    descriptionEn: row.description_en ?? null,
    izorPointId: row.izor_point_id ?? null,
    osmId: row.osm_id ?? null,
    amenities: row.amenities ?? {},
    flags: row.flags ?? {},
    ratingAvg: row.rating_avg != null ? Number(row.rating_avg) : 0,
    ratingCount: row.rating_count ?? 0,
    seaAssessment: row.sea_assessment ?? null,
    parkingLat: row.parking_lat ?? null,
    parkingLng: row.parking_lng ?? null,
    parkingDistanceM: row.parking_distance_m ?? null,
    parkingFeeStatus: row.parking_fee_status ?? 'unknown',
    parkingPriceText: row.parking_price_text ?? null,
    parkingNote: row.parking_note ?? null,
    popularityScore: row.popularity_score != null ? Number(row.popularity_score) : 0,
    coverUrl: null,
  };
}

/** Naziv plaže po jeziku: HR → HR; ostali lokali → EN (pada natrag na HR). */
export function beachName(beach: Beach, locale: string): string {
  if (locale !== 'hr') return beach.nameEn ?? beach.nameHr;
  return beach.nameHr;
}

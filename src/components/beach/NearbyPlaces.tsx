'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { NEARBY_KINDS, type Beach, type BeachPlace } from '@/lib/beaches';
import { formatDistance } from '@/lib/beachFilters';
import Icon from '@/components/ui/Icon';
import type { IconName } from '@/components/ui/icons';
import type { MapFocus, MapPlace } from './MapView';

// MapLibre je isključivo klijentski (window/WebGL) → bez SSR-a.
const MapView = dynamic(() => import('./MapView'), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-sea-100" />,
});

/** Duljina crte udaljenosti: pun pojas = 500 m (oko 6 minuta hoda). */
const TRACK_M = 500;

interface NearbyRow {
  kind: 'parking' | BeachPlace['kind'];
  detail: string | null;
  lat: number;
  lng: number;
  distanceM: number;
}

interface NearbyPlacesProps {
  beach: Beach;
  places: BeachPlace[];
  /** Mini-karta odmah u kartici (samostalna stranica plaže). */
  withMap: boolean;
  /** Prikaz na velikoj karti pored kartice (explorer na računalu). */
  onShowPlace?: (place: MapPlace) => void;
}

/** „Što je najbliže": parking, kafić, restoran, WC i tuš sa zračnom udaljenošću. */
export default function NearbyPlaces({ beach, places, withMap, onShowPlace }: NearbyPlacesProps) {
  const t = useTranslations('Nearby');
  const tParking = useTranslations('Parking');
  const [active, setActive] = useState<MapPlace | null>(null);
  const [miniMap, setMiniMap] = useState(withMap);
  const [focus, setFocus] = useState<MapFocus>(() => ({
    lng: beach.lng,
    lat: beach.lat,
    zoom: 15,
    nonce: 0,
  }));

  const rows: NearbyRow[] = NEARBY_KINDS.flatMap((kind) => {
    const p = places.find((x) => x.kind === kind);
    return p ? [{ kind, detail: p.name, lat: p.lat, lng: p.lng, distanceM: p.distanceM }] : [];
  });
  if (beach.parkingLat != null && beach.parkingLng != null && beach.parkingDistanceM != null) {
    rows.push({
      kind: 'parking',
      detail:
        beach.parkingPriceText ??
        (beach.parkingFeeStatus === 'unknown' ? null : tParking(`fee_${beach.parkingFeeStatus}`)),
      lat: beach.parkingLat,
      lng: beach.parkingLng,
      distanceM: beach.parkingDistanceM,
    });
  }
  rows.sort((a, b) => a.distanceM - b.distanceM);

  // Prazan skup = podaci nisu učitani, pa se o manjku ne tvrdi ništa. Tuš se ne spominje:
  // on se traži samo do 300 m, za razliku od ostalih.
  const missing =
    places.length === 0
      ? []
      : NEARBY_KINDS.filter((k) => k !== 'shower' && !places.some((p) => p.kind === k));

  function show(row: NearbyRow) {
    const icon: IconName = row.kind;
    const place: MapPlace = {
      icon,
      label: row.kind === 'parking' ? t('parking') : (row.detail ?? t(row.kind)),
      lat: row.lat,
      lng: row.lng,
    };
    setActive(place);
    if (onShowPlace && window.matchMedia('(min-width: 768px)').matches) {
      onShowPlace(place);
      return;
    }
    setMiniMap(true);
    setFocus((f) => ({ lng: row.lng, lat: row.lat, zoom: 16, nonce: f.nonce + 1 }));
  }

  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="nearby-heading">
      <h2 id="nearby-heading" className="text-[21px] font-bold">
        {t('heading')}
      </h2>
      <p className="mt-1 text-sm text-muted">{t('note', { m: TRACK_M })}</p>

      {miniMap && (
        <div
          className={`relative mt-3 h-56 overflow-hidden rounded-2xl ${withMap ? 'sm:h-72' : 'md:hidden'}`}
        >
          <MapView
            beaches={[beach]}
            crowdLevels={{}}
            selectedId={beach.id}
            onSelect={() => {}}
            focus={focus}
            userLocation={null}
            place={active}
          />
        </div>
      )}

      <ul className="mt-2">
        {rows.map((row) => {
          const on = active != null && active.lat === row.lat && active.lng === row.lng;
          return (
            <li key={row.kind}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => show(row)}
                className="grid w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2.5 text-left hover:text-sea-600 aria-pressed:text-sea-600"
              >
                <Icon name={row.kind} size={24} />
                <span className="min-w-0">
                  <span className="font-semibold">{t(row.kind)}</span>{' '}
                  {row.detail && <span className="text-sm text-muted">{row.detail}</span>}
                </span>
                <span className="font-semibold">{formatDistance(row.distanceM / 1000)}</span>
                <span aria-hidden className="col-span-2 col-start-2 h-1.5 rounded-full bg-sea-100">
                  <span
                    className="relative block h-full min-w-2 rounded-full bg-sea-600 after:absolute after:-right-1 after:-top-1 after:size-3.5 after:rounded-full after:border-4 after:border-sea-600 after:bg-white"
                    style={{ width: `${Math.min(100, (row.distanceM / TRACK_M) * 100)}%` }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && (
        <p className="mt-1 text-sm text-muted">
          {t('missing', { list: missing.map((k) => t(k)).join(', ') })}
        </p>
      )}
    </section>
  );
}

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import LocaleSwitcher from '@/components/i18n/LocaleSwitcher';
import {
  beachName,
  PARKING_FEE_STATUSES,
  type Beach,
  type CrowdLevel,
} from '@/lib/beaches';
import {
  CROWD_LEVELS,
  EMPTY_FILTERS,
  computeFilterCoverage,
  filterBeaches,
  filtersFromSearchParams,
  filtersToSearchParams,
  hasActiveFilters,
  haversineKm,
  parkingFeeColor,
  sortByDistance,
  sortByPopularity,
  type BeachFilterState,
} from '@/lib/beachFilters';
import { useCrowdLevels } from '@/lib/crowdStore';
import { locateOnce } from '@/lib/geolocate';
import { useGeoConsent } from '@/lib/geoConsent';
import { buildPlaceIndex, suggestPlaces, type PlaceSuggestion } from '@/lib/placeIndex';
import GeoConsentDialog from '@/components/legal/GeoConsentDialog';
import SiteFooter from '@/components/legal/SiteFooter';
import CrowdMeter from '@/components/ui/CrowdMeter';
import Icon from '@/components/ui/Icon';
import PhotoCredit from './PhotoCredit';
import SearchBox from './SearchBox';
import type { MapFocus, MapPlace } from './MapView';
import FilterBar from './FilterBar';
import BeachList from './BeachList';
import BeachDetailPanel from './BeachDetailPanel';
import ParkingDetailPanel from './ParkingDetailPanel';

// MapLibre je isključivo klijentski (koristi window/WebGL) → bez SSR-a.
const MapView = dynamic(() => import('./MapView'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-sea-100" />,
});

interface BeachExplorerProps {
  beaches: Beach[];
  locale: string;
}

const CROWD_TEXT: Record<CrowdLevel, string> = {
  empty: 'text-crowd-empty',
  moderate: 'text-crowd-moderate',
  packed: 'text-crowd-packed',
};

/** Zračna snimka plaže Ovčice u Splitu (public/hero-plaza.jpg); CC BY traži potpis autora. */
const HERO = { attribution: 'dronepicr, Wikimedia Commons', license: 'CC BY 2.0' };

export default function BeachExplorer({ beaches, locale }: BeachExplorerProps) {
  const t = useTranslations('Map');
  const tCrowd = useTranslations('Crowd');
  const tParking = useTranslations('Parking');

  const [filters, setFilters] = useState<BeachFilterState>(EMPTY_FILTERS);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [nearActive, setNearActive] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Isti odabir, dvije vrste panela: klik na marker plaže vs. klik na „P" marker (stavka 5).
  // Parking nije zaseban entitet nego dio plaže, pa dijeli `selectedId`.
  const [selectedKind, setSelectedKind] = useState<'beach' | 'parking'>('beach');
  const [focus, setFocus] = useState<MapFocus | null>(null);
  // Zadnje razine gužve (za bojanje markera) — dijeljeni izvor, jedan poll na 60 s po klijentu
  // bez obzira na to je li panel otvoren.
  const crowdLevels = useCrowdLevels();
  // Mjesto uz plažu (kafić, WC…) odabrano u kartici — pokazuje se na velikoj karti.
  const [place, setPlace] = useState<MapPlace | null>(null);
  // Mobitel: popis ili karta preko cijelog zaslona. Na računalu su uvijek oboje vidljivi.
  const [mobileMap, setMobileMap] = useState(false);
  // Središte odabranog mjesta iz pretrage (mjesto/županija) — sidro za sortiranje po blizini.
  const [placeAnchor, setPlaceAnchor] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);
  const hydratedRef = useRef(false);
  // Pristanak prije geolokacije — dijeli ga i forma za prijavu plaže (LocationPicker).
  const geo = useGeoConsent();

  // URL → stanje (mount + back/forward): filteri + odabrana plaža su dijeljivi.
  useEffect(() => {
    const readUrl = () => {
      const params = new URLSearchParams(window.location.search);
      setFilters(filtersFromSearchParams(params));
      const slug = params.get('plaza');
      const b = slug ? beaches.find((x) => x.slug === slug) : null;
      setSelectedId(b?.id ?? null);
      // `parking=1` je valjan samo ako plaža stvarno ima parking (ručno složen URL).
      const wantsParking = params.get('parking') === '1' && b?.parkingLat != null;
      setSelectedKind(wantsParking ? 'parking' : 'beach');
      if (b) setFocus({ lng: b.lng, lat: b.lat, zoom: 14, nonce: Date.now() });
      hydratedRef.current = true;
    };
    readUrl();
    window.addEventListener('popstate', readUrl);
    return () => window.removeEventListener('popstate', readUrl);
  }, [beaches]);

  // Stanje → URL (nakon hidracije): replaceState da ne zatrpava povijest.
  useEffect(() => {
    if (!hydratedRef.current) return;
    const params = filtersToSearchParams(filters);
    if (selectedId) {
      const b = beaches.find((x) => x.id === selectedId);
      if (b) params.set('plaza', b.slug);
      if (selectedKind === 'parking') params.set('parking', '1');
    }
    const qs = params.toString();
    window.history.replaceState(
      null,
      '',
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname,
    );
  }, [filters, selectedId, selectedKind, beaches]);

  const filtered = useMemo(
    () => filterBeaches(beaches, filters, crowdLevels),
    [beaches, filters, crowdLevels],
  );

  // Pokrivenost oznaka/sadržaja — filter s nultom pokrivenošću se gasi umjesto da nudi
  // zajamčeno prazan rezultat (npr. „Spasilac": 0 od 844 plaža ima taj OSM podatak).
  const coverage = useMemo(() => computeFilterCoverage(beaches), [beaches]);

  // Indeks županija/mjesta iz učitanih plaža — gradi se jednom, bez vanjskog geokodera.
  const placeIndex = useMemo(() => buildPlaceIndex(beaches), [beaches]);
  const suggestions = useMemo(
    () => suggestPlaces(filters.query, placeIndex, beaches, locale),
    [filters.query, placeIndex, beaches, locale],
  );

  // Uz filter gužve na karti i u brojaču ostaju samo plaže sa svježom prijavom; ostale
  // idu u zasebnu skupinu na dnu popisa — „ne znamo" se ne smije čitati kao „Prazno".
  const crowdFilterOn = filters.crowds.length > 0;
  const matched = useMemo(
    () => (crowdFilterOn ? filtered.filter((b) => crowdLevels[b.id]) : filtered),
    [crowdFilterOn, filtered, crowdLevels],
  );

  const listBeaches = useMemo(() => {
    // Odabrano mjesto iz pretrage („u blizini grada Zadra") sortira po udaljenosti
    // od njegova središta; korisnikova lokacija ima prednost ako je aktivna.
    const anchor = nearActive && userLocation ? userLocation : placeAnchor;
    const sorted = anchor
      ? sortByDistance(filtered, anchor.lat, anchor.lng)
      : sortByPopularity(filtered, locale); // default: najpopularnije prvo (0009)
    if (!crowdFilterOn) return sorted;
    return [
      ...sorted.filter((b) => crowdLevels[b.id]),
      ...sorted.filter((b) => !crowdLevels[b.id]),
    ];
  }, [filtered, nearActive, userLocation, placeAnchor, locale, crowdFilterOn, crowdLevels]);

  const selectedBeach = useMemo(
    () => beaches.find((b) => b.id === selectedId) ?? null,
    [beaches, selectedId],
  );

  const searching = hasActiveFilters(filters) || nearActive || placeAnchor != null;
  const listTitle =
    nearActive && userLocation
      ? t('listNear')
      : placeAnchor
        ? t('listAround', { place: placeAnchor.label })
        : filters.region
          ? t('listRegion', { region: filters.region })
          : searching
            ? t('listResults')
            : t('listPopular');

  function closePanel() {
    setSelectedId(null);
    setPlace(null);
  }

  function handleShowPlace(next: MapPlace) {
    setPlace(next);
    setFocus({ lng: next.lng, lat: next.lat, zoom: 16, nonce: Date.now() });
  }

  function handleSelect(id: string) {
    setPlace(null);
    setSelectedId(id);
    setSelectedKind('beach');
    const b = beaches.find((x) => x.id === id);
    if (b) setFocus({ lng: b.lng, lat: b.lat, zoom: 14, nonce: Date.now() });
  }

  /** Klik na „P" marker: otvara panel parkinga i zumira na sam parking. */
  function handleSelectParking(id: string) {
    const b = beaches.find((x) => x.id === id);
    if (!b || b.parkingLat == null || b.parkingLng == null) return;
    setPlace(null);
    setSelectedId(id);
    setSelectedKind('parking');
    setFocus({ lng: b.parkingLng, lat: b.parkingLat, zoom: 16, nonce: Date.now() });
  }

  /**
   * „Blizu mene": prvo naš pristanak (zašto tražimo lokaciju), pa tek onda
   * `locateOnce()` koji okida preglednikov upit za dopuštenje.
   */
  function handleNearMe() {
    geo.withConsent(() => {
      void runNearMe();
    });
  }

  async function runNearMe() {
    setLocating(true);
    setGeoError(null);
    try {
      const loc = await locateOnce();
      setUserLocation(loc);
      setNearActive(true);
      setFocus({ lng: loc.lng, lat: loc.lat, zoom: 12, nonce: Date.now() });
    } catch (reason) {
      setGeoError(reason === 'unsupported' ? t('geoUnsupported') : t('geoError'));
    } finally {
      setLocating(false);
    }
  }

  /**
   * Odabir iz prijedloga pretrage:
   * - plaža → otvori je,
   * - mjesto → zumiraj i poredaj po blizini tog mjesta (upit se briše da ne filtrira dvaput),
   * - županija → tvrdi filter po županiji.
   */
  function handlePickSuggestion(s: PlaceSuggestion) {
    if (s.kind === 'beach' && s.beachId) {
      setFilters((f) => ({ ...f, query: '' }));
      handleSelect(s.beachId);
      return;
    }
    if (s.kind === 'municipality') {
      setFilters((f) => ({ ...f, query: '' }));
      setNearActive(false); // izričito odabrano mjesto pobjeđuje „blizu mene"
      setPlaceAnchor({ lat: s.lat, lng: s.lng, label: s.label });
      setFocus({ lng: s.lng, lat: s.lat, zoom: 12, nonce: Date.now() });
      return;
    }
    setFilters((f) => ({ ...f, query: '', region: s.label }));
    setPlaceAnchor(null);
    setFocus({ lng: s.lng, lat: s.lat, zoom: 9, nonce: Date.now() });
  }

  /** Miče sidro mjesta ili filter županije (isti čip u traci filtera). */
  function handleClearPlace() {
    setPlaceAnchor(null);
    setFilters((f) => ({ ...f, region: null }));
  }

  function handleReset() {
    setFilters(EMPTY_FILTERS);
    setNearActive(false);
    setPlaceAnchor(null);
    setGeoError(null);
  }

  const selectedDistance =
    selectedBeach && nearActive && userLocation
      ? haversineKm(userLocation.lat, userLocation.lng, selectedBeach.lat, selectedBeach.lng)
      : null;

  return (
    <main className="relative flex h-dvh flex-col overflow-hidden bg-white md:flex-row">
      {/* Lijevi stupac: tražilica + popis; odabrana plaža ga prekrije karticom. */}
      <div
        className={`relative flex min-h-0 flex-col md:h-full md:w-[440px] md:flex-none ${
          mobileMap ? 'z-20 flex-none md:z-auto' : 'flex-1'
        }`}
      >
        {/* `invisible` (ne unmount) čuva položaj listanja i miče popis iz redoslijeda tipke Tab. */}
        <div className={`flex min-h-0 flex-1 flex-col ${selectedBeach ? 'invisible' : ''}`}>
          <header className="flex shrink-0 items-center justify-between gap-2 px-5 py-2.5">
            <span className="font-display text-[21px] font-extrabold tracking-tight">
              Plaža<span className="text-sea-600">Info</span>
            </span>
            <nav className="flex items-center gap-2 max-[400px]:gap-0">
              <Link href="/prijava" className="btn btn-soft px-3">
                <Icon name="plus" className="max-[400px]:hidden" />
                {t('submitBeach')}
              </Link>
              <LocaleSwitcher />
            </nav>
          </header>

          <div
            className={`min-h-0 flex-1 md:overflow-y-auto ${mobileMap ? '' : 'overflow-y-auto'}`}
          >
            {/* Naslovna slika samo na mobitelu: na računalu to mjesto drži karta. */}
            {!searching && !mobileMap && (
              <div className="relative md:hidden">
                {/* eslint-disable-next-line @next/next/no-img-element -- statična slika iz public/; bez next/image da ne troši Vercel kvotu */}
                <img
                  src="/hero-plaza.jpg"
                  alt={t('heroAlt')}
                  width={1000}
                  height={562}
                  className="h-[200px] w-full bg-sea-100 object-cover"
                />
                <PhotoCredit photo={HERO} variant="overlay" />
              </div>
            )}
            <h1
              className={`px-5 pb-3.5 text-[34px]/[1.1] font-bold md:pt-2 ${
                searching || mobileMap ? 'sr-only md:not-sr-only md:px-5 md:pb-3.5' : 'pt-5'
              }`}
            >
              {t('heroTitle')}
            </h1>

            <div className="sticky top-0 z-20 bg-white pb-2 pt-1">
              <div className="px-5 pb-2.5">
                <SearchBox
                  query={filters.query}
                  onQueryChange={(q) => setFilters((f) => ({ ...f, query: q }))}
                  suggestions={suggestions}
                  onPick={handlePickSuggestion}
                  onNearMe={handleNearMe}
                  locating={locating}
                />
              </div>
              <div className="max-h-[60dvh] overflow-y-auto">
                <FilterBar
                  filters={filters}
                  onChange={setFilters}
                  onReset={handleReset}
                  onNearMe={nearActive ? () => setNearActive(false) : handleNearMe}
                  nearActive={nearActive}
                  locating={locating}
                  placeLabel={placeAnchor?.label ?? filters.region}
                  onClearPlace={handleClearPlace}
                  resultCount={matched.length}
                  coverage={coverage}
                />
              </div>
              {geoError && (
                <p role="alert" className="px-5 pt-2 text-sm font-semibold text-crowd-packed">
                  {geoError}
                </p>
              )}
            </div>

            <div className={mobileMap ? 'hidden md:block' : ''}>
              <div className="flex items-baseline justify-between gap-3 px-5 pb-1 pt-2">
                <h2 className="text-[21px] font-bold">{listTitle}</h2>
                <span className="shrink-0 text-sm text-muted">
                  {t('resultsCount', { count: matched.length })}
                </span>
              </div>
              {searching && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-8 px-5 text-sm font-semibold text-sea-600 hover:underline"
                >
                  {t('resetFilters')}
                </button>
              )}
              <BeachList
                beaches={listBeaches}
                selectedId={selectedId}
                onSelect={handleSelect}
                locale={locale}
                showDistance={(nearActive && userLocation != null) || placeAnchor != null}
                crowdLevels={crowdLevels}
                separateUnknownCrowd={crowdFilterOn}
              />
              {/* Naslovnica nema klasičan footer → pravne poveznice i ODbL idu na kraj popisa. */}
              <SiteFooter variant="compact" />
            </div>
          </div>
        </div>

        {selectedBeach && (
          <section
            aria-label={beachName(selectedBeach, locale)}
            className="fixed inset-0 z-40 bg-white md:absolute md:z-20"
          >
            {selectedKind === 'parking' ? (
              <ParkingDetailPanel
                key={`${selectedBeach.id}-parking`}
                beach={selectedBeach}
                locale={locale}
                onClose={closePanel}
                onOpenBeach={() => handleSelect(selectedBeach.id)}
              />
            ) : (
              <BeachDetailPanel
                key={selectedBeach.id}
                beach={selectedBeach}
                locale={locale}
                variant="panel"
                distanceKm={selectedDistance}
                onClose={closePanel}
                onShowPlace={handleShowPlace}
              />
            )}
          </section>
        )}
      </div>

      {/* Karta. U mobilnom popisu je nevidljiva, ali zadrži veličinu pa se odmah otvori. */}
      <div
        className={`min-h-0 md:visible md:relative md:inset-auto md:flex-1 ${
          mobileMap ? 'relative flex-1' : 'invisible absolute inset-0'
        }`}
      >
        <MapView
          beaches={matched}
          crowdLevels={crowdLevels}
          selectedId={selectedKind === 'beach' ? selectedId : null}
          onSelect={handleSelect}
          focus={focus}
          userLocation={userLocation}
          onSelectParking={handleSelectParking}
          selectedParkingId={selectedKind === 'parking' ? selectedId : null}
          place={place}
        />
        {/* Legenda: stupići nose gužvu, boja slova P naplatu parkinga. */}
        <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-col gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-[13px] shadow-md md:bottom-10 md:top-auto">
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
            <span className="font-semibold">{t('crowdLegend')}</span>
            {CROWD_LEVELS.map((lvl) => (
              <span key={lvl} className={`flex items-center gap-1.5 font-semibold ${CROWD_TEXT[lvl]}`}>
                <CrowdMeter level={lvl} />
                {tCrowd(lvl)}
              </span>
            ))}
          </div>
          <div className="hidden flex-wrap items-center gap-x-3.5 gap-y-1 md:flex">
            <span className="font-semibold">{tParking('legend')}</span>
            {PARKING_FEE_STATUSES.map((s) => (
              <span key={s} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className="size-3 rounded-sm"
                  style={{ background: parkingFeeColor(s) }}
                />
                {tParking(`fee_${s}`)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Mobitel: prebacivanje popis ↔ karta. */}
      {!selectedBeach && (
        <button
          type="button"
          onClick={() => setMobileMap((v) => !v)}
          className="btn absolute bottom-5 left-1/2 z-30 -translate-x-1/2 bg-sea-950 text-white shadow-lg md:hidden"
        >
          <Icon name={mobileMap ? 'list' : 'map'} />
          {mobileMap ? t('showList') : t('showMap')}
        </button>
      )}

      {geo.asking && (
        <GeoConsentDialog onAccept={geo.accept} onDecline={geo.decline} />
      )}
    </main>
  );
}

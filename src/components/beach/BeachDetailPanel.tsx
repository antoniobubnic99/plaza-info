'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { contentLang, intlLocale } from '@/i18n/locales';
import { beachName, type Beach, type BeachPlace, type CrowdLevel } from '@/lib/beaches';
import { formatDistance, qualityIndex, seaQualityColor } from '@/lib/beachFilters';
import {
  getBeachPhotos,
  getBeachPlaces,
  getBeachReviews,
  getBeachSeaQuality,
  type BeachPhoto,
  type BeachReview,
  type SeaQualitySample,
} from '@/lib/queries';
import { useCrowdInfo } from '@/lib/crowdStore';
import OsmAttribution from '@/components/legal/OsmAttribution';
import CrowdMeter from '@/components/ui/CrowdMeter';
import Icon from '@/components/ui/Icon';
import CrowdReport from './CrowdReport';
import type { MapPlace } from './MapView';
import NearbyPlaces from './NearbyPlaces';
import PhotosSection from './PhotosSection';
import PhotoCredit from './PhotoCredit';
import ReviewsSection from './ReviewsSection';
import SubmitBeachForm from './SubmitBeachForm';

const AMENITY_KEYS = ['showers', 'wc', 'bar', 'loungers', 'lifeguard'] as const;
const FLAG_KEYS = ['dogs', 'nudist', 'accessible'] as const;
const TABS = ['overview', 'reviews', 'photos'] as const;
type Tab = (typeof TABS)[number];

const CROWD_TILE: Record<CrowdLevel, string> = {
  empty: 'bg-crowd-empty-tint text-crowd-empty',
  moderate: 'bg-crowd-moderate-tint text-crowd-moderate',
  packed: 'bg-crowd-packed-tint text-crowd-packed',
};

const mapsDirections = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

interface BeachDetailPanelProps {
  beach: Beach;
  locale: string;
  /** `panel` = kartica u appu (explorer); `page` = SSG detalj-stranica. */
  variant?: 'panel' | 'page';
  /** Zračna udaljenost od korisnika (samo kad je „blizu mene" aktivno). */
  distanceKm?: number | null;
  /** Zatvori panel — samo `panel` varijanta. */
  onClose?: () => void;
  /** Pokaži odabrano mjesto na velikoj karti — samo `panel` varijanta. */
  onShowPlace?: (place: MapPlace) => void;
  /** SSR podaci s detalj-stranice; kad izostanu (panel), komponenta ih dohvaća sama. */
  initialSeaQuality?: SeaQualitySample | null;
  initialPhotos?: BeachPhoto[];
  initialReviews?: BeachReview[];
  initialPlaces?: BeachPlace[];
}

/**
 * Kartica plaže — koristi je i in-app panel (BeachExplorer) i SSG detalj-stranica
 * (`plaza/[slug]`). Jedan izvor istine → nema drifta sadržaja. Sve tri kartice (Pregled,
 * Recenzije, Fotografije) uvijek su u HTML-u, samo skrivene, pa ih tražilice i dalje vide.
 */
export default function BeachDetailPanel({
  beach,
  locale,
  variant = 'panel',
  distanceKm = null,
  onClose,
  onShowPlace,
  initialSeaQuality,
  initialPhotos,
  initialReviews,
  initialPlaces,
}: BeachDetailPanelProps) {
  const t = useTranslations('Beach');
  const tSurface = useTranslations('Surface');
  const tFlags = useTranslations('Flags');
  const tAmenities = useTranslations('Amenities');
  const tCrowd = useTranslations('Crowd');
  const tSea = useTranslations('SeaQuality');
  const tParking = useTranslations('Parking');

  const name = beachName(beach, locale);
  const place = beach.municipality ?? beach.region ?? null;
  const description =
    contentLang(locale) === 'en' ? beach.descriptionEn : beach.descriptionHr;
  const surfaceLabel = beach.surfaceType ? tSurface(beach.surfaceType) : null;
  // Zamjena za ocjenu dok plaža nema nijednu recenziju (stavka 9). Klijentski račun iz
  // podataka koje već imamo — nema dohvata ni stupca u bazi.
  const quality = qualityIndex(beach);
  const isPanel = variant === 'panel';
  const Title = isPanel ? 'h2' : 'h1';
  const metaLine = [
    surfaceLabel,
    place,
    distanceKm != null ? formatDistance(distanceKm) : null,
  ]
    .filter(Boolean)
    .join(', ');

  const [sea, setSea] = useState<SeaQualitySample | null>(initialSeaQuality ?? null);
  const [photos, setPhotos] = useState<BeachPhoto[]>(initialPhotos ?? []);
  const [reviews, setReviews] = useState<BeachReview[]>(initialReviews ?? []);
  const [places, setPlaces] = useState<BeachPlace[]>(initialPlaces ?? []);
  // Živa gužva za ovu plažu — iz dijeljenog izvora.
  const crowdInfo = useCrowdInfo(beach.id);
  const crowd = crowdInfo?.level ?? null;
  const [tab, setTab] = useState<Tab>('overview');
  const crowdRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const [shared, setShared] = useState(false);
  const [showParkingForm, setShowParkingForm] = useState(false);

  // Panel varijanta nema SSR podatke → dohvat kakvoće mora / fotki / recenzija po plaži.
  // (Explorer remounta panel po beach.id, pa je početno stanje uvijek svježe.)
  useEffect(() => {
    if (initialSeaQuality !== undefined) return;
    let active = true;
    getBeachSeaQuality(beach.id)
      .then((s) => active && setSea(s))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [beach.id, initialSeaQuality]);

  useEffect(() => {
    if (initialPhotos !== undefined) return;
    let active = true;
    getBeachPhotos(beach.id)
      .then((p) => active && setPhotos(p))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [beach.id, initialPhotos]);

  useEffect(() => {
    if (initialReviews !== undefined) return;
    let active = true;
    getBeachReviews(beach.id)
      .then((r) => active && setReviews(r))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [beach.id, initialReviews]);

  useEffect(() => {
    if (initialPlaces !== undefined) return;
    let active = true;
    getBeachPlaces(beach.id)
      .then((p) => active && setPlaces(p))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [beach.id, initialPlaces]);

  /** Skok iz gornjeg dijela kartice na karticu sadržaja ispod. */
  function jumpTo(next: Tab, target: React.RefObject<HTMLDivElement | null>) {
    setTab(next);
    // Skrivena kartica dobije visinu tek nakon rendera.
    window.requestAnimationFrame(() => target.current?.scrollIntoView({ block: 'start' }));
  }

  /** Strelice lijevo/desno kroz kartice (ARIA tabs obrazac). */
  function handleTabKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  }

  async function handleShare() {
    const url = `${window.location.origin}/${locale}/plaza/${beach.slug}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: name, url });
        return;
      } catch {
        /* korisnik odustao → padni na kopiranje */
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShared(true);
      window.setTimeout(() => setShared(false), 2000);
    } catch {
      /* clipboard nedostupan → tiho */
    }
  }

  const activeFlags = FLAG_KEYS.filter((fl) => beach.flags[fl]);
  const activeAmenities = AMENITY_KEYS.filter((am) => beach.amenities[am]);
  const hero = photos[0];
  const features = [
    ...activeAmenities.map((am) => tAmenities(am)),
    ...activeFlags.map((fl) => tFlags(fl)),
  ];
  const tabLabel: Record<Tab, string> = {
    overview: t('tabOverview'),
    reviews: reviews.length > 0 ? t('tabCount', { label: t('tabReviews'), count: reviews.length }) : t('tabReviews'),
    photos: photos.length > 0 ? t('tabCount', { label: t('tabPhotos'), count: photos.length }) : t('tabPhotos'),
  };
  const details: [string, string][] = [];
  if (surfaceLabel) details.push([t('surfaceLabel'), surfaceLabel]);
  if (place) details.push([t('locationLabel'), place]);
  if (beach.lengthM != null) details.push([t('lengthLabel'), t('lengthValue', { m: beach.lengthM })]);
  // Naplata se prikazuje i kad je nepoznata: „ne znamo" je korisnije od izostanka retka.
  if (beach.parkingLat != null) {
    details.push([
      tParking('feeLabel'),
      beach.parkingPriceText ?? tParking(`fee_${beach.parkingFeeStatus}`),
    ]);
  }
  details.push([t('qualityIndex'), t('qualityIndexValue', { score: quality })]);

  const backLabel = (
    <>
      <Icon name="back" />
      {t('backToMap')}
    </>
  );
  const backClass = 'btn absolute left-3 top-3 bg-white pl-2.5 shadow-md hover:bg-sea-50';

  return (
    <div className={isPanel ? 'h-full overflow-y-auto bg-white' : 'bg-white'}>
      <div className="relative">
        {hero ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- Storage URL; bez next/image da ne troši Vercel kvotu */}
            <img
              src={hero.url}
              alt={t('heroAlt', { name })}
              width={1200}
              height={630}
              fetchPriority="high"
              className={`h-60 w-full bg-sea-100 object-cover ${isPanel ? '' : 'sm:h-80 sm:rounded-2xl'}`}
            />
            <button
              type="button"
              onClick={() => jumpTo('photos', tabsRef)}
              className="btn absolute bottom-7 right-3 bg-white shadow-md hover:bg-sea-50"
            >
              <Icon name="camera" />
              {t('photoCount', { count: photos.length })}
            </button>
            <PhotoCredit photo={hero} variant="overlay" />
          </>
        ) : (
          <div
            aria-hidden
            data-surface={beach.surfaceType}
            className={`surface-tile h-32 ${isPanel ? '' : 'sm:rounded-2xl'}`}
          />
        )}
        {onClose ? (
          <button type="button" onClick={onClose} className={backClass}>
            {backLabel}
          </button>
        ) : (
          <Link href="/" className={backClass}>
            {backLabel}
          </Link>
        )}
      </div>

      <div className="flex flex-col gap-3.5 px-5 pt-4.5">
        <div className="flex flex-col gap-1.5">
          <Title className="text-[32px]/[1.12] font-bold">{name}</Title>
          {metaLine && <p className="text-muted">{metaLine}</p>}
          {beach.ratingCount > 0 ? (
            <p className="flex items-center gap-1.5">
              <Icon name="star" size={18} className="text-star" />
              <strong className="font-semibold">{beach.ratingAvg.toFixed(1)}</strong>
              <span className="text-sm text-muted">
                {t('reviewsSummary', { count: beach.ratingCount })}
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted">{t('noReviews')}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div
            className={`flex flex-col gap-2 rounded-2xl p-3.5 ${crowd ? CROWD_TILE[crowd] : 'bg-sea-50 text-muted'}`}
          >
            <span className="text-sm text-sea-950">{t('crowdHeading')}</span>
            <span className="flex min-h-7 items-end gap-2.5">
              <CrowdMeter level={crowd} size="lg" />
              <strong className="font-display text-[21px]/none font-bold">
                {crowd ? tCrowd(crowd) : t('unknown')}
              </strong>
            </span>
            <span className="text-[13px] text-sea-950">
              {crowdInfo
                ? [
                    tCrowd('summary', { count: crowdInfo.reporters }),
                    crowdInfo.onSiteReporters > 0
                      ? tCrowd('onSite', { count: crowdInfo.onSiteReporters })
                      : null,
                    tCrowd('ago', { minutes: crowdInfo.minutesAgo }),
                  ]
                    .filter(Boolean)
                    .join(', ')
                : t('crowdNone')}
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-2 rounded-2xl bg-tint p-3.5">
            <span className="text-sm">{tSea('heading')}</span>
            <span
              className="flex min-h-7 items-end gap-2"
              style={sea?.assessment ? { color: seaQualityColor(sea.assessment) } : undefined}
            >
              <Icon name="wave" size={26} />
              <strong className="min-w-0 font-display text-[21px]/none font-bold [overflow-wrap:anywhere]">
                {sea?.assessment ? tSea(sea.assessment) : t('unknown')}
              </strong>
            </span>
            <span className="text-[13px]">
              {sea?.assessment
                ? tSea('sampled', {
                    date: new Date(sea.sampledAt).toLocaleDateString(intlLocale(locale)),
                  })
                : t('seaNone')}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={mapsDirections(beach.lat, beach.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary flex-1"
          >
            <Icon name="route" />
            {t('directionsShort')}
          </a>
          <button
            type="button"
            onClick={() => jumpTo('overview', crowdRef)}
            className="btn btn-soft"
          >
            <Icon name="people" />
            {t('reportCrowd')}
          </button>
          <button
            type="button"
            onClick={handleShare}
            aria-label={t('share')}
            title={t('share')}
            className="btn btn-soft px-3"
          >
            <Icon name="share" />
          </button>
        </div>
        <p role="status" className="text-sm font-semibold empty:hidden">
          {shared ? t('shareCopied') : ''}
        </p>
      </div>

      <div
        ref={tabsRef}
        role="tablist"
        aria-label={name}
        onKeyDown={handleTabKey}
        className="sticky top-0 z-10 mt-3 flex gap-6 overflow-x-auto border-b border-sea-100 bg-white px-5 [scrollbar-width:none]"
      >
        {TABS.map((key) => (
          <button
            key={key}
            id={`tab-${key}`}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-controls={`panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            onClick={() => setTab(key)}
            className="min-h-12 whitespace-nowrap border-b-3 border-transparent px-0.5 font-semibold text-muted -outline-offset-3 hover:text-sea-950 aria-selected:border-sea-600 aria-selected:text-sea-950"
          >
            {tabLabel[key]}
          </button>
        ))}
      </div>

      <div
        id="panel-overview"
        role="tabpanel"
        aria-labelledby="tab-overview"
        hidden={tab !== 'overview'}
      >
        <div className="flex flex-col gap-7 px-5 pb-8 pt-5">
          <div ref={crowdRef} className="scroll-mt-16">
            <CrowdReport beachId={beach.id} />
          </div>

          <div>
            <NearbyPlaces
              beach={beach}
              places={places}
              withMap={!isPanel}
              onShowPlace={onShowPlace}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {beach.parkingLat != null && beach.parkingLng != null && (
                <a
                  href={mapsDirections(beach.parkingLat, beach.parkingLng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-soft"
                >
                  <Icon name="parking" />
                  {t('directionsParking')}
                </a>
              )}
              <button
                type="button"
                aria-expanded={showParkingForm}
                onClick={() => setShowParkingForm((v) => !v)}
                className="btn btn-soft"
              >
                {beach.parkingLat != null ? t('fixParking') : t('addParking')}
              </button>
            </div>
            {/* Prijava/ispravak parkinga za ovu plažu (prijavljeni korisnik → moderacija) */}
            {showParkingForm && (
              <section
                aria-label={beach.parkingLat != null ? t('fixParking') : t('addParking')}
                className="mt-4 rounded-2xl bg-sea-50 p-4"
              >
                <SubmitBeachForm
                  mode="parking"
                  targetBeachId={beach.id}
                  targetBeachName={name}
                  targetCenter={{ lat: beach.lat, lng: beach.lng }}
                />
              </section>
            )}
          </div>

          {features.length > 0 && (
            <section aria-labelledby="amenities-heading">
              <h2 id="amenities-heading" className="text-[21px] font-bold">
                {t('amenitiesHeading')}
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {features.map((label) => (
                  <li key={label} className="rounded-xl bg-sea-50 px-3 py-1.5 text-sm font-medium">
                    {label}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="about-heading">
            <h2 id="about-heading" className="text-[21px] font-bold">
              {t('aboutHeading')}
            </h2>
            <p className="mt-2 leading-relaxed">{description ?? t('noDescription')}</p>
            <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5">
              {details.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-right font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-muted">{t('qualityIndexNote')}</p>
            <p className="mt-2 text-sm text-muted">
              {tSea('heading')}: {tSea('note')}.
              {sea?.seaTemp != null && ` ${tSea('seaTemp', { temp: sea.seaTemp })}.`}
            </p>
            {/* ODbL: podloga, duljina, parking i mjesta izvedeni su iz OSM-a. */}
            <OsmAttribution className="mt-2" />
            {beach.osmId && (
              <a
                href={`https://www.openstreetmap.org/${beach.osmId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block text-sm text-sea-600 hover:underline"
              >
                {t('viewOnOsm')}
              </a>
            )}
          </section>
        </div>
      </div>

      <div
        id="panel-reviews"
        role="tabpanel"
        aria-labelledby="tab-reviews"
        hidden={tab !== 'reviews'}
        className="px-5 pb-8 pt-5"
      >
        <ReviewsSection beachId={beach.id} initialReviews={reviews} locale={locale} />
      </div>

      <div
        id="panel-photos"
        role="tabpanel"
        aria-labelledby="tab-photos"
        hidden={tab !== 'photos'}
        className="px-5 pb-8 pt-5"
      >
        <PhotosSection beachId={beach.id} beachName={name} initialPhotos={photos} />
      </div>
    </div>
  );
}

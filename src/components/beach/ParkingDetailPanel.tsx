'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { beachName, type Beach, type ParkingFeeStatus } from '@/lib/beaches';
import { formatDistance, parkingFeeColor } from '@/lib/beachFilters';
import { getParkingPhotos, type BeachPhoto } from '@/lib/queries';
import OsmAttribution from '@/components/legal/OsmAttribution';
import Icon from '@/components/ui/Icon';
import PhotoCredit from './PhotoCredit';
import PhotoLightbox from './PhotoLightbox';
import SubmitBeachForm from './SubmitBeachForm';

interface ParkingDetailPanelProps {
  beach: Beach;
  locale: string;
  /** Zatvori panel parkinga. */
  onClose: () => void;
  /** Prijelaz na panel same plaže (parking je uvijek vezan uz plažu). */
  onOpenBeach: () => void;
}

/**
 * Panel parkinga — otvara se klikom na „P" marker na karti (stavka 5).
 * Parking nije zasebna tablica nego skup polja na plaži (0006 + 0010), pa panel
 * prima cijelu plažu i prikazuje samo njezin parking dio.
 *
 * Načelo prikaza: nepoznato se PRIZNAJE („cijena nije poznata") umjesto da se
 * izmisli iznos — isto pravilo koje vrijedi za kakvoću mora i sadržaje.
 */
export default function ParkingDetailPanel({
  beach,
  locale,
  onClose,
  onOpenBeach,
}: ParkingDetailPanelProps) {
  const t = useTranslations('Parking');
  const tBeach = useTranslations('Beach');
  const name = beachName(beach, locale);

  const [photos, setPhotos] = useState<BeachPhoto[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    let active = true;
    getParkingPhotos(beach.id)
      .then((p) => active && setPhotos(p))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [beach.id]);

  const fee: ParkingFeeStatus = beach.parkingFeeStatus;
  const hasCoords = beach.parkingLat != null && beach.parkingLng != null;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <header className="border-b border-sea-100 px-5 pb-4 pt-3">
        <button type="button" onClick={onClose} className="btn -ml-2.5 pl-1.5 hover:bg-sea-50">
          <Icon name="back" />
          {tBeach('backToMap')}
        </button>
        <h2 className="mt-1 text-[32px]/[1.12] font-bold">{t('heading')}</h2>
        <p className="mt-1 text-muted">{t('forBeach', { name })}</p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        {/* Naplata — glavna informacija zbog koje se panel i otvara */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ background: parkingFeeColor(fee) }}
          >
            {t(`fee_${fee}`)}
          </span>
          {beach.parkingDistanceM != null && (
            <span className="text-sm text-muted">
              {t('distanceValue', {
                distance: formatDistance(beach.parkingDistanceM / 1000),
              })}
            </span>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3">
          <div className="flex justify-between gap-4 border-b border-sea-100 pb-2">
            <dt className="text-sm text-muted">{t('priceLabel')}</dt>
            <dd className="text-right text-sm font-medium text-sea-950">
              {beach.parkingPriceText ?? (fee === 'free' ? t('priceFree') : t('priceUnknown'))}
            </dd>
          </div>
          {beach.parkingNote && (
            <div className="flex justify-between gap-4 border-b border-sea-100 pb-2">
              <dt className="text-sm text-muted">{t('noteLabel')}</dt>
              <dd className="text-right text-sm font-medium text-sea-950">{beach.parkingNote}</dd>
            </div>
          )}
        </dl>

        <p className="mt-3 text-xs text-muted">{t('sourceNote')}</p>
        {/* ODbL: podaci o parkingu su izvedeni iz OSM-a. */}
        <OsmAttribution className="mt-1" />

        {/* Fotografije parkinga (odvojene od galerije plaže — photos.kind) */}
        <section aria-labelledby="parking-photos-heading" className="mt-6">
          <h3 id="parking-photos-heading" className="text-lg font-bold">
            {t('photosHeading')}
          </h3>
          {photos.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('photosEmpty')}</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {photos.map((p, i) => (
                <li
                  key={p.id}
                  className="overflow-hidden rounded-lg border border-sea-100 bg-sea-50"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(i)}
                    aria-label={t('openPhoto', { name })}
                    className="block w-full cursor-zoom-in transition hover:opacity-90"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- Storage URL; bez next/image da ne troši Vercel kvotu */}
                    <img
                      src={p.url}
                      alt={t('photoAlt', { name })}
                      loading="lazy"
                      width={400}
                      height={300}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </button>
                  <PhotoCredit photo={p} variant="caption" />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Akcije */}
        <div className="mt-6 flex flex-wrap gap-2">
          {hasCoords && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${beach.parkingLat},${beach.parkingLng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              {t('directions')}
            </a>
          )}
          <button
            type="button"
            onClick={onOpenBeach}
            className="btn btn-soft"
          >
            {t('openBeach')}
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="btn btn-soft"
          >
            {t('fix')}
          </button>
        </div>

        {showForm && (
          <section
            aria-label={t('fix')}
            className="mt-4 rounded-2xl bg-sea-50 p-4"
          >
            <SubmitBeachForm
              mode="parking"
              targetBeachId={beach.id}
              targetBeachName={name}
              targetCenter={
                hasCoords
                  ? { lat: beach.parkingLat as number, lng: beach.parkingLng as number }
                  : { lat: beach.lat, lng: beach.lng }
              }
              initialParkingPoint={
                hasCoords
                  ? { lat: beach.parkingLat as number, lng: beach.parkingLng as number }
                  : null
              }
            />
          </section>
        )}
      </div>

      {lightboxIndex !== null && (
        <PhotoLightbox
          photos={photos}
          index={lightboxIndex}
          beachName={name}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
        />
      )}
    </div>
  );
}

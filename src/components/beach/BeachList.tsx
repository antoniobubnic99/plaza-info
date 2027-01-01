'use client';

import { useTranslations } from 'next-intl';
import { beachName, type Beach, type CrowdLevel } from '@/lib/beaches';
import { formatDistance, qualityIndex } from '@/lib/beachFilters';
import { thumbUrl } from '@/lib/thumbUrl';
import CrowdMeter from '@/components/ui/CrowdMeter';
import Icon from '@/components/ui/Icon';

type ListBeach = Beach & { distanceKm?: number };

interface BeachListProps {
  beaches: ListBeach[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  locale: string;
  showDistance: boolean;
  crowdLevels: Record<string, CrowdLevel>;
  /** Popis je poredan tako da su plaže bez svježe prijave gužve na kraju → ubaci razdjelnik. */
  separateUnknownCrowd?: boolean;
}

const CROWD_TEXT: Record<CrowdLevel, string> = {
  empty: 'text-crowd-empty',
  moderate: 'text-crowd-moderate',
  packed: 'text-crowd-packed',
};

export default function BeachList({
  beaches,
  selectedId,
  onSelect,
  locale,
  showDistance,
  crowdLevels,
  separateUnknownCrowd = false,
}: BeachListProps) {
  const t = useTranslations('Map');
  const tSurface = useTranslations('Surface');
  const tCrowd = useTranslations('Crowd');
  const tSea = useTranslations('SeaQuality');

  if (beaches.length === 0) {
    return <p className="px-5 py-8 text-muted">{t('noResults')}</p>;
  }

  const firstUnknown = separateUnknownCrowd ? beaches.findIndex((b) => !crowdLevels[b.id]) : -1;

  return (
    <ul>
      {beaches.map((b, i) => {
        const crowd = crowdLevels[b.id];
        return (
          // 800+ redaka: preglednik preskače crtanje onih izvan zaslona.
          <li key={b.id} className="[contain-intrinsic-size:auto_112px] [content-visibility:auto]">
            {i === firstUnknown && (
              <p className="bg-sea-50 px-5 py-2.5 text-sm font-semibold">
                {tCrowd('unknownGroup', { count: beaches.length - firstUnknown })}
              </p>
            )}
            <button
              type="button"
              onClick={() => onSelect(b.id)}
              aria-current={b.id === selectedId}
              className="grid w-full grid-cols-[88px_minmax(0,1fr)] items-center gap-3.5 px-5 py-3 text-left -outline-offset-3 hover:bg-sea-50 aria-[current=true]:bg-tint"
            >
              {b.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- vanjski/Storage URL; bez next/image da ne troši Vercel kvotu
                <img
                  src={thumbUrl(b.coverUrl)}
                  alt=""
                  loading="lazy"
                  width={88}
                  height={88}
                  className="size-22 rounded-[14px] bg-sea-50 object-cover"
                />
              ) : (
                <span
                  aria-hidden
                  data-surface={b.surfaceType}
                  className="surface-tile grid size-22 place-items-center rounded-[14px] text-sea-400"
                >
                  {!b.surfaceType && <Icon name="wave" size={32} />}
                </span>
              )}
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0 font-display text-[19px]/[1.2] font-bold">
                    {beachName(b, locale)}
                  </span>
                  {b.ratingCount > 0 ? (
                    <span className="flex shrink-0 items-center gap-1 font-semibold">
                      <Icon name="star" size={16} className="text-star" />
                      {b.ratingAvg.toFixed(1)}
                    </span>
                  ) : (
                    /* Bez recenzija: indeks iz vlastitih podataka, bez zvjezdice, da se ne
                       čita kao ocjena posjetitelja. */
                    <span className="shrink-0 text-[13px]/6 text-muted">
                      {t('qualityIndexShort', { score: qualityIndex(b) })}
                    </span>
                  )}
                </span>
                <span className="truncate text-sm text-muted">
                  {[b.surfaceType ? tSurface(b.surfaceType) : null, b.municipality ?? b.region]
                    .filter(Boolean)
                    .join(', ') || t('surfaceUnknown')}
                </span>
                <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[13px]">
                  {showDistance && b.distanceKm != null && (
                    <span className="font-semibold">{formatDistance(b.distanceKm)}</span>
                  )}
                  {/* Gužva uživo: vidljiva odmah u popisu, ne tek nakon otvaranja plaže. */}
                  {crowd && (
                    <span
                      className={`flex items-center gap-1.5 font-semibold ${CROWD_TEXT[crowd]}`}
                    >
                      <CrowdMeter level={crowd} />
                      <span className="sr-only">{t('crowdLegend')}: </span>
                      {tCrowd(crowd)}
                    </span>
                  )}
                  {b.seaAssessment && (
                    <span className="flex items-center gap-1.5 text-muted">
                      <Icon name="wave" size={16} />
                      {t('seaShort', { assessment: tSea(b.seaAssessment).toLowerCase() })}
                    </span>
                  )}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

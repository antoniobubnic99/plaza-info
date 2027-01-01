'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  AMENITY_FILTERS,
  CROWD_LEVELS,
  FILTER_FLAGS,
  RATING_OPTIONS,
  SEA_ASSESSMENTS,
  SURFACE_TYPES,
  type BeachFilterState,
  type FilterCoverage,
} from '@/lib/beachFilters';
import CrowdMeter from '@/components/ui/CrowdMeter';
import Icon from '@/components/ui/Icon';

interface FilterBarProps {
  filters: BeachFilterState;
  onChange: (next: BeachFilterState) => void;
  onReset: () => void;
  onNearMe: () => void;
  nearActive: boolean;
  locating: boolean;
  /** Naziv mjesta oko kojeg je popis poredan (odabir iz tražilice). */
  placeLabel: string | null;
  onClearPlace: () => void;
  resultCount: number;
  /** Pokrivenost prisutnost-filtera u podacima: nulta gasi opciju umjesto praznog rezultata. */
  coverage: FilterCoverage;
}

interface ChipOption {
  key: string;
  label: React.ReactNode;
  on: boolean;
  /** Filter bez ijedne plaže u podacima: vidljiv, ali se ne može uključiti. */
  noData?: boolean;
  toggle: () => void;
}

function toggled<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Red brzih filtera; gumb „Filtri" otvara panel sa svim skupinama ispod njega. */
export default function FilterBar({
  filters,
  onChange,
  onReset,
  onNearMe,
  nearActive,
  locating,
  placeLabel,
  onClearPlace,
  resultCount,
  coverage,
}: FilterBarProps) {
  const t = useTranslations('Map');
  const tSurface = useTranslations('Surface');
  const tFlags = useTranslations('Flags');
  const tAmenities = useTranslations('Amenities');
  const tSea = useTranslations('SeaQuality');
  const tCrowd = useTranslations('Crowd');
  const panelId = useId();
  const [open, setOpen] = useState(false);

  const surfaces: ChipOption[] = SURFACE_TYPES.map((s) => ({
    key: s,
    label: tSurface(s),
    on: filters.surfaces.includes(s),
    toggle: () => onChange({ ...filters, surfaces: toggled(filters.surfaces, s) }),
  }));
  const crowds: ChipOption[] = CROWD_LEVELS.map((c) => ({
    key: c,
    label: (
      <>
        <CrowdMeter level={c} />
        {tCrowd(c)}
      </>
    ),
    on: filters.crowds.includes(c),
    toggle: () => onChange({ ...filters, crowds: toggled(filters.crowds, c) }),
  }));
  const amenities: ChipOption[] = AMENITY_FILTERS.map((a) => ({
    key: a,
    label: tAmenities(a),
    on: filters.amenities.includes(a),
    noData: coverage.amenities[a] === 0,
    toggle: () => onChange({ ...filters, amenities: toggled(filters.amenities, a) }),
  }));
  const flags: ChipOption[] = FILTER_FLAGS.map((f) => ({
    key: f,
    label: tFlags(f),
    on: filters.flags.includes(f),
    noData: coverage.flags[f] === 0,
    toggle: () => onChange({ ...filters, flags: toggled(filters.flags, f) }),
  }));
  const sea: ChipOption[] = SEA_ASSESSMENTS.map((s) => ({
    key: s,
    label: tSea(s),
    on: filters.seaAssessments.includes(s),
    toggle: () => onChange({ ...filters, seaAssessments: toggled(filters.seaAssessments, s) }),
  }));
  const ratings: ChipOption[] = RATING_OPTIONS.map((r) => ({
    key: String(r),
    label: (
      <>
        <Icon name="star" size={16} />
        {t('ratingFrom', { rating: r })}
      </>
    ),
    on: filters.minRating === r,
    toggle: () => onChange({ ...filters, minRating: filters.minRating === r ? 0 : r }),
  }));

  const groups: { title: string; options: ChipOption[] }[] = [
    { title: t('filterCrowd'), options: crowds },
    { title: t('filterSurface'), options: surfaces },
    { title: t('filterAmenities'), options: amenities },
    { title: t('filterFlags'), options: flags },
    { title: tSea('heading'), options: sea },
    { title: t('filterRating'), options: ratings },
  ];
  const activeCount = groups.flatMap((g) => g.options).filter((o) => o.on).length;
  const pick = (options: ChipOption[], ...keys: string[]) =>
    options.filter((o) => keys.includes(o.key));
  const quick = [
    ...pick(crowds, 'empty'),
    ...pick(surfaces, 'sand', 'pebble'),
    ...pick(amenities, 'showers', 'wc'),
    ...pick(flags, 'dogs'),
  ];

  const renderChip = (o: ChipOption) => {
    // Uključen filter bez podataka (npr. iz dijeljenog URL-a) mora se moći ugasiti.
    const off = o.noData === true && !o.on;
    return (
      <button
        key={o.key}
        type="button"
        aria-pressed={o.on}
        disabled={off}
        onClick={o.toggle}
        className="chip"
      >
        {o.label}
        {off && <span className="text-[13px] font-normal">({t('filterNoData')})</span>}
      </button>
    );
  };

  return (
    <div>
      <div className="flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none]">
        <button
          type="button"
          data-active={activeCount > 0}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className="chip"
        >
          <Icon name="filter" />
          {activeCount > 0 ? t('filtersCount', { count: activeCount }) : t('filters')}
        </button>
        {placeLabel && (
          <button
            type="button"
            data-active
            onClick={onClearPlace}
            aria-label={t('clearPlace', { place: placeLabel })}
            className="chip"
          >
            {placeLabel}
            <Icon name="close" size={16} />
          </button>
        )}
        <button
          type="button"
          aria-pressed={nearActive}
          disabled={locating}
          onClick={onNearMe}
          className="chip"
        >
          <Icon name="near" />
          {locating ? t('locating') : t('nearMe')}
        </button>
        {quick.map(renderChip)}
      </div>

      {open && (
        <div id={panelId} className="mt-2 flex flex-col gap-4 bg-sea-50 px-5 py-4">
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <h3 className="text-[15px] font-bold">{g.title}</h3>
              <div className="mt-2 flex flex-wrap gap-2">{g.options.map(renderChip)}</div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setOpen(false)} className="btn btn-primary flex-1">
              {t('showResults', { count: resultCount })}
            </button>
            <button type="button" onClick={onReset} className="btn btn-soft">
              {t('resetFilters')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

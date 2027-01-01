'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { PlaceSuggestion } from '@/lib/placeIndex';
import Icon from '@/components/ui/Icon';
import type { IconName } from '@/components/ui/icons';

interface SearchBoxProps {
  query: string;
  onQueryChange: (q: string) => void;
  suggestions: PlaceSuggestion[];
  onPick: (s: PlaceSuggestion) => void;
  onNearMe: () => void;
  locating: boolean;
}

const KIND_ICON: Record<PlaceSuggestion['kind'], IconName> = {
  beach: 'wave',
  municipality: 'pin',
  region: 'map',
};

/**
 * Glavna tražilica (combobox). Prva opcija je uvijek „Plaže blizu mene", zatim pogoci.
 * Tipke: strelice biraju, Enter potvrđuje, Escape zatvara.
 */
export default function SearchBox({
  query,
  onQueryChange,
  suggestions,
  onPick,
  onNearMe,
  locating,
}: SearchBoxProps) {
  const t = useTranslations('Map');
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1); // 0 = blizu mene, 1… = prijedlozi

  const optionCount = suggestions.length + 1;
  const notFound = query.trim().length >= 2 && suggestions.length === 0;

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(index: number) {
    close();
    if (index === 0) onNearMe();
    else onPick(suggestions[index - 1]);
  }

  function handleKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i < 0 && step < 0 ? optionCount - 1 : (i + step + optionCount) % optionCount));
    } else if (e.key === 'Enter') {
      if (open && active >= 0) choose(active);
      else close();
    } else if (e.key === 'Escape') {
      close();
    }
  }

  const optionClass = (index: number) =>
    `flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-1.5 text-left ${
      active === index ? 'bg-sea-50' : 'hover:bg-sea-50'
    }`;

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <div className="flex h-14 items-center gap-2.5 rounded-2xl border-2 border-sea-950 bg-white pl-4 pr-2 focus-within:border-sea-600 focus-within:ring-3 focus-within:ring-tint">
        <Icon name="search" size={22} />
        <input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={handleKey}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            aria-label={t('clearSearch')}
            className="grid size-10 place-items-center rounded-lg text-muted hover:bg-sea-50"
          >
            <Icon name="close" />
          </button>
        )}
      </div>

      {open && (
        // Bez ovoga klik na opciju prvo ugasi fokus polja i zatvori popis.
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-[60vh] overflow-y-auto rounded-2xl border border-sea-100 bg-white shadow-[0_12px_32px_rgb(11_39_64/0.18)]"
        >
          <ul id={listId} role="listbox" aria-label={t('searchPlaceholder')}>
            <li
              id={`${listId}-0`}
              role="option"
              aria-selected={active === 0}
              onClick={() => choose(0)}
              className={`${optionClass(0)} font-semibold text-sea-600`}
            >
              <Icon name="near" />
              {locating ? t('locating') : t('nearMeLong')}
            </li>
            {suggestions.map((s, i) => (
              <li
                key={`${s.kind}-${s.label}-${s.beachId ?? ''}`}
                id={`${listId}-${i + 1}`}
                role="option"
                aria-selected={active === i + 1}
                onClick={() => choose(i + 1)}
                className={optionClass(i + 1)}
              >
                <Icon name={KIND_ICON[s.kind]} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.label}</span>
                  <span className="block truncate text-[13px] text-muted">
                    {[t(`placeKind_${s.kind}`), s.context].filter(Boolean).join(', ')}
                  </span>
                </span>
                {s.count > 0 && (
                  <span className="shrink-0 text-[13px] text-muted">
                    {t('placeBeachCount', { count: s.count })}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {notFound && (
            <div className="px-4 pb-4 pt-3">
              <p className="font-semibold">{t('searchEmpty')}</p>
              <Link href="/prijava" className="btn btn-soft mt-2.5">
                {t('submitBeach')}
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

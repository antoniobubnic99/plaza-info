'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

interface GeoConsentDialogProps {
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * Kratak pristanak prije nego što uopće pozovemo Geolocation API. Preglednikov
 * dijalog dolazi tek nakon „Dozvoli" — dvostruko pitanje je namjerno: prvo naše
 * (zašto tražimo lokaciju i što s njom radimo), pa preglednikovo (stvarno dopuštenje).
 */
export default function GeoConsentDialog({ onAccept, onDecline }: GeoConsentDialogProps) {
  const t = useTranslations('Geo');

  // Escape = odustajanje; bez toga je dijalog zamka za tipkovnicu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDecline();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDecline]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="geo-consent-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-sea-950/40 p-4 sm:items-center"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h2 id="geo-consent-title" className="text-xl font-bold">
          {t('consentTitle')}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">{t('consentBody')}</p>
        <p className="mt-2 text-xs leading-relaxed text-muted">{t('consentStorage')}</p>
        <Link
          href="/privatnost"
          className="mt-2 inline-block text-xs font-medium text-sea-600 hover:underline"
        >
          {t('consentMore')}
        </Link>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            autoFocus
            onClick={onAccept}
            className="btn btn-primary flex-1"
          >
            {t('accept')}
          </button>
          <button
            type="button"
            onClick={onDecline}
            className="btn btn-soft flex-1"
          >
            {t('decline')}
          </button>
        </div>
      </div>
    </div>
  );
}

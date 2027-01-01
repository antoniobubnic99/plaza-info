'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CrowdLevel } from '@/lib/beaches';
import { CROWD_LEVELS, crowdColor } from '@/lib/beachFilters';
import { reportCrowd } from '@/lib/crowd';
import { refreshCrowd, useCrowdInfo } from '@/lib/crowdStore';
import { locateOnce, type GeoPoint } from '@/lib/geolocate';

type Status =
  | 'idle'
  | 'sending'
  | 'sent' // spremljeno bez potvrde → nudi se potvrda lokacije
  | 'locating'
  | 'confirmed'
  | 'tooFar'
  | 'geoFailed'
  | 'error'
  | 'limited';

/** Trenutna gužva na plaži + prijava jednim dodirom i neobavezna potvrda lokacije. */
export default function CrowdReport({ beachId }: { beachId: string }) {
  const t = useTranslations('Beach');
  const tCrowd = useTranslations('Crowd');
  const info = useCrowdInfo(beachId);
  const [mine, setMine] = useState<CrowdLevel | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const busy = status === 'sending' || status === 'locating';

  async function handleReport(level: CrowdLevel) {
    if (busy) return;
    setStatus('sending');
    const result = await reportCrowd(beachId, level);
    if (!result.ok) {
      setStatus(result.reason === 'limited' ? 'limited' : 'error');
      return;
    }
    setMine(level);
    setStatus('sent');
    refreshCrowd();
  }

  // Pristanak je sam klik: ispod gumba piše zašto tražimo lokaciju i da je ne spremamo,
  // a preglednik nakon toga traži svoje dopuštenje.
  async function handleConfirm() {
    if (busy || !mine) return;
    setStatus('locating');
    let position: GeoPoint;
    try {
      position = await locateOnce();
    } catch {
      setStatus('geoFailed');
      return;
    }
    const result = await reportCrowd(beachId, mine, position);
    if (!result.ok) {
      setStatus(result.reason === 'limited' ? 'limited' : 'error');
      return;
    }
    setStatus(result.onSite ? 'confirmed' : 'tooFar');
    refreshCrowd();
  }

  const message =
    status === 'sent'
      ? tCrowd('thanks')
      : status === 'locating'
        ? tCrowd('confirming')
        : status === 'idle' || status === 'sending'
          ? null
          : tCrowd(status);
  const isError = status === 'error' || status === 'limited';

  return (
    <section
      aria-labelledby="crowd-heading"
      className="mt-6 rounded-2xl bg-sea-50/60 p-4 ring-1 ring-sea-100"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="crowd-heading" className="text-sm font-semibold text-sea-950">
          {t('crowdHeading')}
        </h2>
        <span className="text-xs text-sea-800/60">{t('crowdNote')}</span>
      </div>

      {info ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sea-800/80">
          <span
            className="rounded-full px-2.5 py-0.5 text-sm font-semibold text-white"
            style={{ background: crowdColor(info.level) }}
          >
            {tCrowd(info.level)}
          </span>
          <span>
            {tCrowd('summary', { count: info.reporters })}
            {info.onSiteReporters > 0 &&
              `, ${tCrowd('onSite', { count: info.onSiteReporters })}`}
            {` · ${tCrowd('ago', { minutes: info.minutesAgo })}`}
          </span>
        </p>
      ) : (
        <p className="mt-2 text-xs font-medium text-sea-600">{tCrowd('beFirst')}</p>
      )}

      <div className="mt-3 flex gap-2">
        {CROWD_LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => handleReport(lvl)}
            disabled={busy}
            aria-pressed={mine === lvl}
            className="flex-1 rounded-full px-3 py-2 text-sm font-medium text-white transition disabled:opacity-60"
            style={{
              background: crowdColor(lvl),
              outline: mine === lvl ? '2px solid #0d2b4a' : 'none',
              outlineOffset: '1px',
            }}
          >
            {tCrowd(lvl)}
          </button>
        ))}
      </div>

      <p
        role="status"
        className={`text-xs ${message ? 'mt-2' : ''} ${isError ? 'font-medium text-crowd-packed' : 'text-sea-800/80'}`}
      >
        {message}
      </p>

      {status === 'sent' && (
        <div className="mt-2">
          <button
            type="button"
            onClick={handleConfirm}
            className="rounded-full bg-white px-4 py-2 text-sm font-medium text-sea-800 ring-1 ring-sea-200 transition hover:bg-sea-50"
          >
            {tCrowd('confirm')}
          </button>
          <p className="mt-1.5 text-xs text-sea-800/70">{tCrowd('confirmNote')}</p>
        </div>
      )}
    </section>
  );
}

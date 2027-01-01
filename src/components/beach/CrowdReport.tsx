'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CrowdLevel } from '@/lib/beaches';
import { CROWD_LEVELS } from '@/lib/beachFilters';
import { reportCrowd } from '@/lib/crowd';
import { refreshCrowd, useCrowdInfo } from '@/lib/crowdStore';
import { locateOnce, type GeoPoint } from '@/lib/geolocate';
import CrowdMeter from '@/components/ui/CrowdMeter';
import Icon from '@/components/ui/Icon';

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

const LEVEL_CLASS: Record<CrowdLevel, string> = {
  empty: 'bg-crowd-empty-tint text-crowd-empty',
  moderate: 'bg-crowd-moderate-tint text-crowd-moderate',
  packed: 'bg-crowd-packed-tint text-crowd-packed',
};

/** Prijava gužve jednim dodirom i neobavezna potvrda lokacije. */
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
    <section aria-labelledby="crowd-heading">
      <h2 id="crowd-heading" className="text-[21px] font-bold">
        {t('crowdAsk')}
      </h2>
      {/* Trenutno stanje i broj prijava stoje u pločici „Gužva" na vrhu kartice. */}
      <p className="mt-1 text-sm text-muted">{info ? t('crowdNote') : tCrowd('beFirst')}</p>

      <div className="mt-3 flex gap-2">
        {CROWD_LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => handleReport(lvl)}
            disabled={busy}
            aria-pressed={mine === lvl}
            className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-1.5 rounded-[14px] border-2 border-transparent font-semibold hover:border-current aria-pressed:border-current disabled:opacity-60 ${LEVEL_CLASS[lvl]}`}
          >
            <CrowdMeter level={lvl} />
            {tCrowd(lvl)}
          </button>
        ))}
      </div>

      <p
        role="status"
        className={`text-sm font-semibold ${message ? 'mt-2' : ''} ${isError ? 'text-crowd-packed' : ''}`}
      >
        {message}
      </p>

      {status === 'sent' && (
        <div className="mt-2">
          <button type="button" onClick={handleConfirm} className="btn btn-soft">
            <Icon name="near" />
            {tCrowd('confirm')}
          </button>
          <p className="mt-1.5 text-sm text-muted">{tCrowd('confirmNote')}</p>
        </div>
      )}
    </section>
  );
}

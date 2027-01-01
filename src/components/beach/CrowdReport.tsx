'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CrowdLevel } from '@/lib/beaches';
import { CROWD_LEVELS } from '@/lib/beachFilters';
import { reportCrowd } from '@/lib/crowd';
import { setLocalCrowdLevel, useCrowdLevels } from '@/lib/crowdStore';
import CrowdMeter from '@/components/ui/CrowdMeter';

const LEVEL_CLASS: Record<CrowdLevel, string> = {
  empty: 'bg-crowd-empty-tint text-crowd-empty',
  moderate: 'bg-crowd-moderate-tint text-crowd-moderate',
  packed: 'bg-crowd-packed-tint text-crowd-packed',
};

/** Prijava gužve u jednom dodiru (anonimno). */
export default function CrowdReport({ beachId }: { beachId: string }) {
  const t = useTranslations('Beach');
  const tCrowd = useTranslations('Crowd');
  const crowd = useCrowdLevels()[beachId] ?? null;
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');

  async function handleReport(level: CrowdLevel) {
    if (state === 'sending') return;
    setState('sending');
    const ok = await reportCrowd(beachId, level, null);
    // Optimistično u dijeljeni izvor → osvježi i marker na karti, ne samo karticu.
    if (ok) setLocalCrowdLevel(beachId, level);
    setState(ok ? 'done' : 'error');
  }

  return (
    <section aria-labelledby="crowd-heading">
      <h2 id="crowd-heading" className="text-[21px] font-bold">
        {t('crowdAsk')}
      </h2>
      <p className="mt-1 text-sm text-muted">{crowd ? t('crowdNote') : tCrowd('beFirst')}</p>
      <div className="mt-3 flex gap-2">
        {CROWD_LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => handleReport(lvl)}
            disabled={state === 'sending'}
            aria-pressed={crowd === lvl}
            className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-1.5 rounded-[14px] border-2 border-transparent font-semibold hover:border-current aria-pressed:border-current disabled:opacity-60 ${LEVEL_CLASS[lvl]}`}
          >
            <CrowdMeter level={lvl} />
            {tCrowd(lvl)}
          </button>
        ))}
      </div>
      <p role="status" className="mt-2 text-sm font-semibold empty:hidden">
        {state === 'done' ? tCrowd('thanks') : state === 'error' ? tCrowd('error') : ''}
      </p>
    </section>
  );
}

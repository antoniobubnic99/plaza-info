'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { intlLocale } from '@/i18n/locales';
import type { BeachReview } from '@/lib/queries';
import { submitReview } from '@/lib/reviews';
import { useAuthUser } from '@/lib/useAuthUser';
import AuthButton from '@/components/auth/AuthButton';
import Icon from '@/components/ui/Icon';

interface ReviewsSectionProps {
  beachId: string;
  initialReviews: BeachReview[];
  locale: string;
}

function Stars({ value }: { value: number }) {
  const full = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <span role="img" aria-label={`${full}/5`} className="flex">
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="star" size={18} className={n <= full ? 'text-star' : 'text-sea-200'} />
      ))}
    </span>
  );
}

export default function ReviewsSection({ beachId, initialReviews, locale }: ReviewsSectionProps) {
  const t = useTranslations('Reviews');
  const tAuth = useTranslations('Auth');
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error' | 'auth' | 'rate'>(
    'idle',
  );
  // Recenzija traži prijavu (stavka 2). `null` = još ne znamo → ne blokiraj gumb
  // prije prve provjere sesije, inače bi prijavljeni korisnik nakratko vidio
  // onemogućenu formu.
  const { signedIn } = useAuthUser();

  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString(intlLocale(locale));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (rating < 1 || state === 'sending' || signedIn === false) return;
    setState('sending');
    const result = await submitReview({ beachId, rating, body: body.trim() || undefined });
    if (result.ok) {
      setState('done');
      setRating(0);
      setBody('');
    } else {
      setState(
        result.reason === 'auth' ? 'auth' : result.reason === 'rate_limited' ? 'rate' : 'error',
      );
    }
  }

  return (
    <section aria-labelledby="reviews-heading" >
      <h2 id="reviews-heading" className="text-[21px] font-bold">
        {t('heading')}
      </h2>

      {initialReviews.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('empty')}</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {initialReviews.map((r) => (
            <li key={r.id} className="border-b border-sea-100 pb-4">
              <div className="flex items-center justify-between gap-2">
                <Stars value={r.rating} />
                <span className="text-xs text-muted">{fmt(r.createdAt)}</span>
              </div>
              {r.body && <p className="mt-1.5">{r.body}</p>}
            </li>
          ))}
        </ul>
      )}

      {/* Forma za novu recenziju */}
      <form onSubmit={handleSubmit} className="mt-6 rounded-2xl bg-sea-50 p-4">
        <p className="font-display text-lg font-bold">{t('addTitle')}</p>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <AuthButton />
          <span className="text-xs leading-tight text-muted">{tAuth('requiredNote')}</span>
        </div>

        <div className="-ml-2 mt-2 flex items-center" role="radiogroup" aria-label={t('ratingLabel')}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={String(n)}
              onClick={() => setRating(n)}
              onMouseEnter={() => setHover(n)}
              onMouseLeave={() => setHover(0)}
              className={`grid size-11 place-items-center ${
                (hover || rating) >= n ? 'text-star' : 'text-sea-200'
              }`}
            >
              <Icon name="star" size={30} />
            </button>
          ))}
        </div>

        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder={t('bodyPlaceholder')}
          className="mt-3 w-full resize-y rounded-xl border border-sea-200 bg-white px-3 py-2 text-base focus:border-sea-600"
        />

        <div className="mt-3 flex items-center gap-3">
          <button
            type="submit"
            disabled={rating < 1 || state === 'sending' || signedIn === false}
            className="btn btn-primary"
          >
            {state === 'sending' ? t('sending') : t('submit')}
          </button>
          {state === 'done' && (
            <span className="text-xs text-crowd-empty">{t('thanksPending')}</span>
          )}
          {signedIn === false && (
            <span className="text-xs text-muted">{tAuth('mustSignIn')}</span>
          )}
          {state === 'auth' && <span className="text-xs text-crowd-packed">{tAuth('mustSignIn')}</span>}
          {state === 'rate' && <span className="text-xs text-crowd-packed">{t('rateLimited')}</span>}
          {state === 'error' && <span className="text-xs text-crowd-packed">{t('error')}</span>}
        </div>

        <p className="mt-2 text-xs leading-tight text-muted">{t('moderationNote')}</p>
      </form>
    </section>
  );
}

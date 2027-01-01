'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { BeachPhoto } from '@/lib/queries';
import { submitPhoto, type SubmitPhotoResult } from '@/lib/photos';
import { ALLOWED_PHOTO_TYPES } from '@/lib/photoConfig';
import { useAuthUser } from '@/lib/useAuthUser';
import AuthButton from '@/components/auth/AuthButton';
import PhotoCredit from './PhotoCredit';
import PhotoLightbox from './PhotoLightbox';

interface PhotosSectionProps {
  beachId: string;
  beachName: string;
  initialPhotos: BeachPhoto[];
}

const ACCEPT = Object.keys(ALLOWED_PHOTO_TYPES).join(',');

export default function PhotosSection({ beachId, beachName, initialPhotos }: PhotosSectionProps) {
  const t = useTranslations('Photos');
  const tAuth = useTranslations('Auth');
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<'idle' | 'sending' | SubmitPhotoResult>('idle');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  // Fotka traži prijavu (stavka 3). `null` = sesija se još provjerava → ne
  // onemogućuj odabir datoteke prije nego što znamo.
  const { signedIn } = useAuthUser();

  async function handleFile(file: File | undefined) {
    if (!file || state === 'sending' || signedIn === false) return;
    setState('sending');
    const result = await submitPhoto(beachId, file);
    setState(result);
    if (inputRef.current) inputRef.current.value = ''; // dopusti ponovni odabir iste datoteke
  }

  const statusMessage =
    state === 'ok'
      ? t('thanksPending')
      : state === 'auth'
        ? tAuth('mustSignIn')
        : state === 'too_large'
          ? t('tooLarge')
          : state === 'unsupported'
            ? t('unsupported')
            : state === 'rate_limited'
              ? t('rateLimited')
              : state === 'error'
                ? t('error')
              : null;

  return (
    <section aria-labelledby="photos-heading" >
      <h2 id="photos-heading" className="text-[21px] font-bold">
        {t('heading')}
      </h2>

      {initialPhotos.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('empty')}</p>
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-2.5">
          {initialPhotos.map((p, i) => (
            <li key={p.id} className="overflow-hidden rounded-[14px] bg-sea-50">
              <button
                type="button"
                onClick={() => setLightboxIndex(i)}
                aria-label={t('openPhoto', { name: beachName })}
                className="block w-full cursor-zoom-in transition hover:opacity-90"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- korisnički Storage URL; bez next/image optimizacije da ne troši Vercel kvotu */}
                <img
                  src={p.url}
                  alt={t('photoAlt', { name: beachName })}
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

      {/* Upload */}
      <div className="mt-6 rounded-2xl bg-sea-50 p-4">
        <p className="font-display text-lg font-bold">{t('addTitle')}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <AuthButton />
          <span className="text-xs leading-tight text-muted">{tAuth('requiredNote')}</span>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          disabled={state === 'sending' || signedIn === false}
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="mt-2 block w-full text-sm text-sea-800 file:mr-3 file:cursor-pointer file:rounded-xl file:border-0 file:bg-sea-600 file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-white hover:file:bg-sea-800 disabled:opacity-50"
        />
        <div className="mt-3 min-h-5 text-xs">
          {state === 'sending' && <span className="text-muted">{t('sending')}</span>}
          {state === 'ok' && <span className="text-crowd-empty">{statusMessage}</span>}
          {(state === 'auth' ||
            state === 'too_large' ||
            state === 'unsupported' ||
            state === 'rate_limited' ||
            state === 'error') && <span className="text-crowd-packed">{statusMessage}</span>}
          {/* Kad se zna da nema prijave, reci to prije odabira datoteke — a ne tek
              nakon što korisnik odabere fotku i dobije odbijenicu. */}
          {state === 'idle' && signedIn === false && (
            <span className="text-muted">{tAuth('mustSignIn')}</span>
          )}
        </div>
        <p className="mt-1 text-xs leading-tight text-muted">{t('moderationNote')}</p>
      </div>

      {lightboxIndex !== null && (
        <PhotoLightbox
          photos={initialPhotos}
          index={lightboxIndex}
          beachName={beachName}
          onClose={() => setLightboxIndex(null)}
          onIndexChange={setLightboxIndex}
        />
      )}
    </section>
  );
}

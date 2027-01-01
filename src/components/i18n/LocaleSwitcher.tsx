'use client';

import { useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';

// Nazivi jezika pišu se na samom jeziku (endonimi), ne prevode se.
const LABELS: Record<Locale, string> = {
  hr: 'Hrvatski',
  en: 'English',
  de: 'Deutsch',
  it: 'Italiano',
  fr: 'Français',
};

/** Kompaktan izbornik jezika — s pet lokala niz poveznica više ne stane u zaglavlje. */
export default function LocaleSwitcher({ className }: { className?: string }) {
  const t = useTranslations('Nav');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  return (
    <label className={className}>
      <span className="sr-only">{t('language')}</span>
      <select
        value={locale}
        disabled={isPending}
        onChange={(e) => {
          const next = e.target.value as Locale;
          startTransition(() => {
            router.replace(
              // Zadrži upit (npr. ?plaza=slug) da korisnik ostane na istoj plaži.
              { pathname, query: Object.fromEntries(new URLSearchParams(window.location.search)) },
              { locale: next },
            );
          });
        }}
        className="h-11 rounded-xl bg-white px-1.5 text-[15px] font-semibold hover:bg-sea-50 disabled:opacity-60"
      >
        {routing.locales.map((l) => (
          <option key={l} value={l} lang={l}>
            {LABELS[l]}
          </option>
        ))}
      </select>
    </label>
  );
}

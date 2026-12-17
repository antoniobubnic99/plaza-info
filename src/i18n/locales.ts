import { routing, type Locale } from './routing';

/**
 * Lokali čije se detalj-stranice plaža prerenderiraju u buildu. Ostali (de/it/fr)
 * renderiraju se na prvi zahtjev i zatim keširaju (ISR, `dynamicParams = true`),
 * da build ne naraste s ~1700 na ~4200 stranica i ~5× više upita prema bazi.
 */
export const PRERENDERED_LOCALES: readonly Locale[] = ['hr', 'en'];

/** BCP 47 oznaka za `toLocaleDateString` i sl. */
const INTL_LOCALE: Record<Locale, string> = {
  hr: 'hr-HR',
  en: 'en-GB',
  de: 'de-DE',
  it: 'it-IT',
  fr: 'fr-FR',
};

/** Open Graph `og:locale` oznaka. */
const OG_LOCALE: Record<Locale, string> = {
  hr: 'hr_HR',
  en: 'en_US',
  de: 'de_DE',
  it: 'it_IT',
  fr: 'fr_FR',
};

function asLocale(locale: string): Locale {
  return (routing.locales as readonly string[]).includes(locale)
    ? (locale as Locale)
    : routing.defaultLocale;
}

export function intlLocale(locale: string): string {
  return INTL_LOCALE[asLocale(locale)];
}

export function ogLocale(locale: string): string {
  return OG_LOCALE[asLocale(locale)];
}

/**
 * Jezik sadržaja iz baze (nazivi, opisi plaža postoje samo na HR i EN).
 * Za sve strane jezike EN je bliži čitatelju od hrvatskog.
 */
export function contentLang(locale: string): 'hr' | 'en' {
  return locale === 'hr' ? 'hr' : 'en';
}

/** Tekst iz baze po jeziku: HR → HR; ostali → EN, pa HR ako EN nedostaje. */
export function pickContent<T>(locale: string, hr: T, en: T | null | undefined): T {
  if (contentLang(locale) === 'hr') return hr;
  return en ?? hr;
}

/** `alternates.languages` za metadata: svi lokali + x-default (HR). */
export function languageAlternates(path: string): Record<string, string> {
  const suffix = path === '/' ? '' : path;
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = `/${l}${suffix}`;
  languages['x-default'] = `/${routing.defaultLocale}${suffix}`;
  return languages;
}

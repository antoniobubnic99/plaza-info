import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import {
  contentLang,
  languageAlternates,
  ogLocale,
  PRERENDERED_LOCALES,
} from '@/i18n/locales';
import {
  getBeachBySlug,
  getBeachHeroPhoto,
  getBeachPhotos,
  getBeachPlaces,
  getBeachReviews,
  getBeachSeaQuality,
  getBeachSlugs,
} from '@/lib/queries';
import { beachName, type Beach } from '@/lib/beaches';
import BeachDetailPanel from '@/components/beach/BeachDetailPanel';
import LocaleSwitcher from '@/components/i18n/LocaleSwitcher';
import SiteFooter from '@/components/legal/SiteFooter';

// Podaci plaža se rijetko mijenjaju — ISR: regeneriraj najviše jednom na sat.
export const revalidate = 3600;
// Dozvoli render i za slugove izostavljene iz build-time skupa (ISR na zahtjev).
export const dynamicParams = true;

export async function generateStaticParams() {
  const slugs = await getBeachSlugs();
  // Samo HR i EN u buildu; DE/IT/FR se renderiraju na prvi zahtjev (ISR) — vidi PRERENDERED_LOCALES.
  return PRERENDERED_LOCALES.flatMap((locale) =>
    slugs.map((slug) => ({ locale, slug })),
  );
}

function placeOf(beach: Beach): string | null {
  return beach.municipality ?? beach.region ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const beach = await getBeachBySlug(slug);
  if (!beach) return {};

  const t = await getTranslations({ locale, namespace: 'Beach' });
  const name = beachName(beach, locale);
  // Ključ podloge ide u ICU `select` u poruci, da svaki jezik složi ispravan oblik
  // ("pješčana plaža", "Kiesstrand", "spiaggia di ciottoli"…), a ne "pijesak plaža".
  const surface = beach.surfaceType ?? 'other';
  const place = placeOf(beach);
  const description = place
    ? t('metaDescription', { name, surface, place })
    : t('metaDescriptionNoPlace', { name, surface });

  const path = `/plaza/${slug}`;
  const heroPhoto = await getBeachHeroPhoto(beach.id);
  // Storage URL je apsolutan (https) → koristimo ga izravno kao OG sliku, bez next/image.
  const ogImages = heroPhoto
    ? [{ url: heroPhoto.url, width: 1200, height: 630, alt: name }]
    : undefined;

  return {
    title: `${name} — PlažaInfo`,
    description,
    alternates: {
      canonical: `/${locale}${path}`,
      languages: languageAlternates(path),
    },
    openGraph: {
      title: `${name} — PlažaInfo`,
      description,
      type: 'article',
      locale: ogLocale(locale),
      ...(ogImages ? { images: ogImages } : {}),
    },
    ...(heroPhoto
      ? {
          twitter: {
            card: 'summary_large_image',
            title: `${name} — PlažaInfo`,
            description,
            images: [heroPhoto.url],
          },
        }
      : {}),
  };
}

export default async function BeachPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const beach = await getBeachBySlug(slug);
  if (!beach) notFound();

  // SSR podaci → predaju se kartici kao initial (bez client fetch flickera; ostaju u HTML-u za SEO).
  const [seaQuality, reviews, photos, places] = await Promise.all([
    getBeachSeaQuality(beach.id),
    getBeachReviews(beach.id),
    getBeachPhotos(beach.id),
    getBeachPlaces(beach.id),
  ]);

  const name = beachName(beach, locale);
  const place = placeOf(beach);
  const description =
    contentLang(locale) === 'en' ? beach.descriptionEn : beach.descriptionHr;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Beach',
    name,
    ...(description ? { description } : {}),
    ...(beach.ratingCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: beach.ratingAvg,
            reviewCount: beach.ratingCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    geo: {
      '@type': 'GeoCoordinates',
      latitude: beach.lat,
      longitude: beach.lng,
    },
    ...(place
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(beach.municipality ? { addressLocality: beach.municipality } : {}),
            ...(beach.region ? { addressRegion: beach.region } : {}),
            addressCountry: 'HR',
          },
        }
      : {}),
  };

  return (
    <main className="mx-auto min-h-dvh max-w-2xl pb-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <header className="flex items-center justify-between gap-2 px-5 py-2.5">
        <Link href="/" className="font-display text-[21px] font-extrabold tracking-tight">
          Plaža<span className="text-sea-600">Info</span>
        </Link>
        <LocaleSwitcher />
      </header>

      {/* Ista kartica kao u aplikaciji; h1, slika i sav sadržaj renderiraju se na serveru. */}
      <BeachDetailPanel
        beach={beach}
        locale={locale}
        variant="page"
        initialSeaQuality={seaQuality}
        initialPhotos={photos}
        initialReviews={reviews}
        initialPlaces={places}
      />

      <div className="px-5">
        <SiteFooter />
      </div>
    </main>
  );
}

import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

// next-intl plugin automatski pronalazi src/i18n/request.ts
const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  // Slike s korisničkih uploada (Supabase Storage) konfiguriraju se u Fazi 3.
  // PostHog proxy (/ingest -> EU): same-origin, pa CSP connect-src 'self' pokriva analitiku.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: '/ingest/static/:path*', destination: 'https://eu-assets.i.posthog.com/static/:path*' },
      { source: '/ingest/:path*', destination: 'https://eu.i.posthog.com/:path*' },
    ];
  },
};

export default withNextIntl(nextConfig);

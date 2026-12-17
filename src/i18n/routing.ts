import { defineRouting } from 'next-intl/routing';

// PlažaInfo: hrvatski (default) + engleski od prvog dana, a od Faze 6 i njemački,
// talijanski i francuski — najbrojniji strani gosti na Jadranu.
export const routing = defineRouting({
  locales: ['hr', 'en', 'de', 'it', 'fr'],
  defaultLocale: 'hr',
});

export type Locale = (typeof routing.locales)[number];

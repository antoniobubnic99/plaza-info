/**
 * Manja inačica fotografije za sličice. Wikimedijini URL-ovi nose širinu u putanji
 * („…/1024px-Ime.jpg"), pa se traži standardnih 250 px umjesto cijele slike.
 * Ostali izvori (vlastiti Storage) nemaju inačice → vraća se izvorni URL.
 */
export function thumbUrl(url: string): string {
  if (!url.startsWith('https://upload.wikimedia.org/') || !url.includes('/thumb/')) return url;
  return url.replace(/\/\d+px-([^/]+)$/, '/250px-$1');
}

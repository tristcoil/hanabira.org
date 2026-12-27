/**
 * One canonical spelling for a grammar-point URL slug.
 *
 * Grammar titles contain characters whose percent-encoding is optional - "[",
 * "]" and "," among them - so the same page has several equally valid URL
 * spellings. Three places used to disagree about which one to use:
 *
 *   sitemap.ts / encodeGrammarTitle  ->  encodeURIComponent: "%5Bdeonde%5D ... %2C"
 *   internal links / encodeTitle     ->  encodeURIComponent: "%5Bdeonde%5D ... %2C"
 *   <link rel="canonical">           ->  the raw request slug, which Next then
 *                                        re-encodes minimally: "[deonde] ... ,"
 *
 * The canonical tag was the odd one out: it disagreed with both the sitemap and
 * every internal link pointing at the page, so Search Console showed grammar
 * points indexed under two URLs.
 *
 * Normalizing through decode -> re-encode puts the canonical in the same
 * spelling the sitemap and the internal links already use. Keep it in step with
 * encodeGrammarTitle in app/sitemap.ts.
 *
 * Note this is NOT about two spellings self-canonicalizing differently: Next
 * normalizes the metadata href, so both spellings of a request already produced
 * one canonical string. The problem was which string that was.
 */
export function canonicalGrammarSlug(rawSlug: string): string {
  let decoded = rawSlug;
  try {
    decoded = decodeURIComponent(rawSlug);
  } catch {
    // Malformed percent-escape: fall back to the raw slug rather than throwing
    // during metadata generation.
  }
  return encodeURIComponent(decoded.replace(/\//g, "-"));
}

import DOMPurify from 'dompurify';

/**
 * Sanitize furigana/ruby HTML returned by the converter APIs (d-api furigana,
 * kuroshiro). The source text originates from YouTube subtitles or
 * user-uploaded .srt files and is echoed back inside the HTML, so only ruby
 * annotation markup is allowed - no attributes, no other tags.
 *
 * SSR-safe: DOMPurify needs a DOM; on the server we return '' - all callers
 * fetch this HTML client-side, so the server-rendered value is empty anyway.
 */
export function sanitizeFurigana(html: string | null | undefined): string {
  if (!html) return '';
  if (typeof window === 'undefined') return '';
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['ruby', 'rt', 'rp', 'rb'],
    ALLOWED_ATTR: [],
  });
}

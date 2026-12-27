/**
 * YouTube URL utility functions.
 *
 * Handles ALL known YouTube URL formats including those produced by the
 * YouTube mobile app (which append a `?si=` tracking parameter since 2023).
 *
 * Supported formats:
 *   - https://www.youtube.com/watch?v=VIDEO_ID
 *   - https://m.youtube.com/watch?v=VIDEO_ID
 *   - https://youtube.com/watch?v=VIDEO_ID
 *   - https://youtu.be/VIDEO_ID
 *   - https://youtu.be/VIDEO_ID?si=TRACKING_PARAM
 *   - https://youtu.be/VIDEO_ID?si=TRACKING_PARAM&t=120
 *   - https://www.youtube.com/embed/VIDEO_ID
 *   - https://www.youtube.com/shorts/VIDEO_ID
 *   - https://youtube.com/shorts/VIDEO_ID?si=TRACKING_PARAM
 *   - https://www.youtube.com/live/VIDEO_ID
 *   - https://youtube.com/live/VIDEO_ID?si=TRACKING_PARAM
 *   - https://music.youtube.com/watch?v=VIDEO_ID
 *   - https://www.youtube.com/v/VIDEO_ID
 *   - https://www.youtube-nocookie.com/embed/VIDEO_ID
 */

/**
 * Extracts the 11-character video ID from any YouTube URL format.
 * Returns `null` if the URL is not a valid YouTube URL or no video ID is found.
 */
export function extractYouTubeVideoId(url: string): string | null {
  if (!url) return null;

  // Trim whitespace
  const trimmed = url.trim();

  // Try URL-based extraction first (more reliable)
  try {
    // Add protocol if missing
    let normalized = trimmed;
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }

    const urlObj = new URL(normalized);
    const hostname = urlObj.hostname.replace(/^www\./, '');

    // youtu.be/VIDEO_ID
    if (hostname === 'youtu.be') {
      const id = urlObj.pathname.slice(1); // Remove leading "/"
      if (isValidVideoId(id)) return id;
      return null;
    }

    // youtube.com, m.youtube.com, music.youtube.com, youtube-nocookie.com
    if (
      hostname === 'youtube.com' ||
      hostname === 'm.youtube.com' ||
      hostname === 'music.youtube.com' ||
      hostname === 'youtube-nocookie.com'
    ) {
      // /watch?v=VIDEO_ID
      const vParam = urlObj.searchParams.get('v');
      if (vParam && isValidVideoId(vParam)) return vParam;

      // /embed/VIDEO_ID, /v/VIDEO_ID, /shorts/VIDEO_ID, /live/VIDEO_ID
      const pathSegments = urlObj.pathname.split('/').filter(Boolean);
      if (pathSegments.length >= 2) {
        const prefix = pathSegments[0];
        const id = pathSegments[1];
        if (
          ['embed', 'v', 'shorts', 'live', 'e'].includes(prefix) &&
          isValidVideoId(id)
        ) {
          return id;
        }
      }
    }
  } catch {
    // URL parsing failed; fall through to regex
  }

  // Regex fallback for edge cases
  const patterns = [
    // ?v=VIDEO_ID or &v=VIDEO_ID
    /[?&]v=([0-9A-Za-z_-]{11})(?:[&?#]|$)/,
    // youtu.be/VIDEO_ID
    /youtu\.be\/([0-9A-Za-z_-]{11})(?:[?&#]|$)/,
    // /embed/VIDEO_ID, /v/VIDEO_ID, /shorts/VIDEO_ID, /live/VIDEO_ID, /e/VIDEO_ID
    /\/(?:embed|v|shorts|live|e)\/([0-9A-Za-z_-]{11})(?:[?&#]|$)/,
  ];

  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }

  return null;
}

/**
 * Validates whether a string is a properly formatted 11-character YouTube video ID.
 */
export function isValidVideoId(id: string): boolean {
  return /^[0-9A-Za-z_-]{11}$/.test(id);
}

/**
 * Checks if a string looks like a YouTube URL.
 * Supports all known YouTube domains including mobile, music, shorts, etc.
 */
export function isYouTubeUrl(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  const regex =
    /^(https?:\/\/)?((www|m)\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com|music\.youtube\.com)\/.+$/i;
  return regex.test(trimmed);
}

/**
 * Normalizes any YouTube URL into the canonical format:
 *   https://www.youtube.com/watch?v=VIDEO_ID
 *
 * This is useful for:
 *   - Consistent localStorage cache keys
 *   - Reliable backend API calls
 *   - Preventing duplicate entries for the same video
 *
 * Returns the original URL if normalization fails.
 */
export function normalizeYouTubeUrl(url: string): string {
  const videoId = extractYouTubeVideoId(url);
  if (!videoId) return url;
  return `https://www.youtube.com/watch?v=${videoId}`;
}


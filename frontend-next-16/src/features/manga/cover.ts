// Shelf metadata for the manga library: a tiny cover thumbnail and a human
// title, derived entirely on the device. The point of both is that the library
// can show a volume without holding a single full-size page - see
// docs/MANGA_LIBRARY_PLAN.md §1 for why the bytes never leave the user's disk.

/** Cover width in CSS pixels; height follows the page's aspect ratio. */
const COVER_WIDTH = 320;
const COVER_QUALITY = 0.7;

/**
 * Downscale a page image to a WebP data URL (roughly 30-50 KB) for the shelf.
 * Returns undefined if the browser cannot render it - the shelf just falls
 * back to a placeholder glyph.
 */
export async function makeCover(objectUrl: string): Promise<string | undefined> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("cover: image failed to decode"));
      el.src = objectUrl;
    });
    if (!img.naturalWidth || !img.naturalHeight) return undefined;

    const scale = Math.min(1, COVER_WIDTH / img.naturalWidth);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Safari < 16 ignores the webp request and silently returns PNG, which is
    // several times heavier - fall back to JPEG when that happens.
    const webp = canvas.toDataURL("image/webp", COVER_QUALITY);
    if (webp.startsWith("data:image/webp")) return webp;
    return canvas.toDataURL("image/jpeg", COVER_QUALITY);
  } catch {
    return undefined;
  }
}

function stem(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}

/**
 * A title a person would recognise on a shelf. Explicit names win (the archive
 * the volume came out of, or the .mokuro file), otherwise the shared prefix of
 * the page names - "yotsuba_v03_001.jpg"… collapses to "yotsuba_v03".
 */
export function deriveVolumeTitle(opts: {
  archiveName?: string;
  mokuroName?: string;
  imageNames: string[];
}): string {
  const explicit = opts.archiveName ?? opts.mokuroName;
  if (explicit) return tidy(stem(explicit));

  const stems = opts.imageNames.map(stem);
  if (!stems.length) return "Untitled volume";
  if (stems.length === 1) return tidy(stems[0]);

  let prefix = stems[0];
  for (const s of stems.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < s.length && prefix[i] === s[i]) i++;
    prefix = prefix.slice(0, i);
    if (!prefix) break;
  }
  const cleaned = tidy(prefix);
  return cleaned.length >= 3 ? cleaned : tidy(stems[0]);
}

/** Trim the page-number tail and separator noise a shared prefix leaves behind. */
function tidy(raw: string): string {
  const trimmed = raw.replace(/[\s_.\-]*\d*$/, "").replace(/[\s_.\-]+$/, "").trim();
  return trimmed || raw.trim() || "Untitled volume";
}

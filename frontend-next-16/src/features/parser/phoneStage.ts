// Caption sizing (phone stage, desktop stack), shared by the player and its
// loading skeleton so the skeleton has the player's exact shape (nothing
// moves when one replaces the other).

/** The player's subtitle size when the learner has not chosen one ("M"). */
export const DEFAULT_SUBTITLE_SCALE = 1.2;

function savedSubtitleScale(): number {
  try {
    const v = parseFloat(localStorage.getItem("subtitleFontScale") || "");
    return isNaN(v) ? DEFAULT_SUBTITLE_SCALE : Math.max(0.6, Math.min(1.6, v));
  } catch {
    return DEFAULT_SUBTITLE_SCALE;
  }
}

/** Font size (px) of the English line at a subtitle scale. */
export function phoneEnPx(scale: number): number {
  return scale <= 0.8 ? 12 : scale <= 1.2 ? 14 : scale <= 1.6 ? 16 : 20;
}

/**
 * Height (rem) of the caption stage under the phone video: `rows` rows of the
 * line (2.3rem each at scale 1 - glyphs + the reading band measure 2.24) plus
 * two rows of English at leading-snug when the English line is shown. Tight
 * on purpose: every rem here is a rem of transcript a phone does not show.
 */
export function phoneStageRem(scale: number, rows: number, enShown: boolean): number {
  return 0.25 + 2.3 * scale * rows + (enShown ? (2 * phoneEnPx(scale) * 1.375) / 16 : 0);
}

/** The learner's saved caption settings, for the skeleton (defaults on the server). */
export function savedPhoneStageRem(): number {
  const scale = savedSubtitleScale();
  let enShown = true;
  try {
    const en = localStorage.getItem("phoneEnMode");
    enShown = en ? en !== "hidden" : localStorage.getItem("phoneShowEnglish") !== "false";
  } catch { /* storage blocked - defaults */ }
  return phoneStageRem(scale, 2, enShown);
}

/** Does this URL open the parser straight on a video? (query string of /text-parser) */
export function isVideoDeepLink(search: string): boolean {
  const q = new URLSearchParams(search);
  return q.get("type") === "youtube" && !!q.get("url");
}

/** Font size (px) of the English line under the desktop caption. */
export function deskEnPx(scale: number): number {
  return scale <= 0.8 ? 14 : scale <= 1.2 ? 16 : scale <= 1.4 ? 18 : 20;
}

/** Height (rem) of the desktop line box: `jpRows` rows of the line. */
export function deskLineRem(scale: number, jpRows: number): number {
  return 0.75 + 2.6 * scale * jpRows;
}

/** Height (rem) of the desktop caption stack: line, English, line-tools row. */
export function deskCaptionRem(scale: number, jpRows: number, enRows: number, enShown: boolean): number {
  return deskLineRem(scale, jpRows) + (enShown ? 0.25 + (enRows * 1.375 * deskEnPx(scale)) / 16 : 0) + 2.25;
}

/**
 * CSS max-width of the desktop video for a caption stack of `captionRem`. The
 * video is sized by the screen's height as well as its width, so the line
 * under it stays above the fold: 260px of page chrome, seek bar and controls
 * plus the caption stack are held back.
 */
export function desktopVideoMaxWidth(size: "small" | "medium" | "large", captionRem: number): string {
  if (size === "small") return "480px";
  const reservePx = Math.round(260 + captionRem * 16);
  return `min(${size === "large" ? 1280 : 854}px, max(420px, calc((100dvh - ${reservePx}px) * 16 / 9)))`;
}

/** Caption rows most videos end up needing on a desktop-width line. */
export const DEFAULT_CAPTION_ROWS = { jp: 2, en: 2 };

/**
 * The rows the last video's caption needed - the best guess until this one's
 * cues load (most videos need the same). First visit: the common case.
 */
export function savedCaptionRows(): { jp: number; en: number } {
  try {
    const raw = localStorage.getItem("ytCaptionRows");
    if (!raw) return DEFAULT_CAPTION_ROWS;
    const [jp, en] = raw.split(",").map(Number);
    return { jp: jp === 1 ? 1 : 2, en: en === 1 || en === 3 ? en : 2 };
  } catch {
    return DEFAULT_CAPTION_ROWS;
  }
}

/** Desktop video width for the learner's saved settings, for the skeleton. */
export function savedDesktopVideoMaxWidth(): string {
  const scale = savedSubtitleScale();
  let enShown = true;
  let size: "small" | "medium" | "large" = "medium";
  try {
    enShown = localStorage.getItem("ytEnMode") !== "hidden";
    const sz = localStorage.getItem("ytVideoSize");
    if (sz === "small" || sz === "large") size = sz;
  } catch { /* storage blocked - defaults */ }
  const rows = savedCaptionRows();
  return desktopVideoMaxWidth(size, deskCaptionRem(scale, rows.jp, rows.en, enShown));
}

/**
 * The dashboard's design-system recipes (CLAUDE.md) as class strings, so the
 * four tabs read as one surface. Light: grays, indigo accent, pastel *-50
 * tints. Dark: Nord values only. Buttons are 40px tall (h-10): the dashboard
 * is mobile-first and every control is a touch target.
 */

/** Visible keyboard focus for every control. */
export const focusRing =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] dark:focus-visible:ring-offset-[#3b4252]";

/** A section card. */
export const card = "bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden dark:border dark:border-[#4c566a]";

/** Card header: title left, one optional action right. */
export const sectionHeader =
  "px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center gap-3";

/** The same header for a card whose rows start right below it (Today, Understanding). */
export const sectionHeaderCompact =
  "px-4 py-2 sm:px-6 min-h-14 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center gap-3";

/** Section title (h2) inside a card header, usually with a leading w-5 h-5 icon. */
export const sectionTitle = "text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center gap-2";

export const cardBody = "px-4 py-5 sm:p-6";

/** The one filled action of a screen. */
export const primaryBtn = `inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-md text-sm font-medium shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors disabled:bg-gray-100 dark:disabled:bg-[#434c5e] disabled:text-gray-400 dark:disabled:text-[#81a1c1] disabled:shadow-none disabled:cursor-not-allowed ${focusRing}`;

export const secondaryBtn = `inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-md border border-gray-300 dark:border-[#4c566a] text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors disabled:bg-gray-100 dark:disabled:bg-[#434c5e] disabled:text-gray-400 dark:disabled:text-[#81a1c1] disabled:cursor-not-allowed ${focusRing}`;


/** A text link or link-styled button; "View all"-style links end with " →". */
export const textLink = `text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors rounded ${focusRing}`;

/** Icon-only button (always give it an aria-label). */
export const iconBtn = `inline-flex items-center justify-center h-10 w-10 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors ${focusRing}`;

/** Badge / chip; add one `tint`. */
export const chip = "inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium";

/** Semantic pastel tints (background + text). */
export const tint = {
  info: "bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]",
  success: "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]",
  warning: "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-800 dark:text-[#ebcb8b]",
  danger: "bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]",
  neutral: "bg-gray-100 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9]",
} as const;

/** Selected row or tab: a tint, never a filled pill. */
export const selected = "bg-indigo-50 text-indigo-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]";

export const input =
  "block w-full h-10 rounded-md px-3 border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-sm text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]";

/** Inset area inside a card (hero panels, nested lists, empty states). */
export const inset = "bg-gray-50 dark:bg-[#2e3440] rounded-lg";

/** Neutral icon tile at the start of a row. */
export const iconTile = "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-50 dark:bg-[#2e3440]";

export const muted = "text-gray-500 dark:text-[#81a1c1]";
export const secondaryText = "text-gray-700 dark:text-[#d8dee9]";
export const primaryText = "text-gray-900 dark:text-[#eceff4]";

/** Static loading placeholder (no pulse). */
export const skeleton = "rounded bg-gray-100 dark:bg-[#434c5e]";

/**
 * Put on every element whose id is a dashboard hash (#billing, #vacation…),
 * so useHashTarget scrolls it out from under the fixed top bar.
 */
export const hashTarget = "scroll-mt-20";

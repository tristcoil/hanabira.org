/**
 * Color scheme definitions for Japanese MeCab word coloring.
 * Each scheme maps word status (known / unknown / seen-default) to Tailwind classes.
 */

import type { JpColorScheme } from './types';

interface StatusColors {
  known: string;
  unknown: string;
  default: string; // seen / learning / any other status
  marked: string; // explicitly marked as unknown by the user - visibly flagged
  /** A word the learner has no record of (not grammar glue). Only the
      "New words" scheme styles it; the others color what you know. */
  fresh?: string;
}

const schemes: Record<JpColorScheme, StatusColors> = {
  // The default: light up what there is to learn, not what you know. At
  // 60-90% coverage the known-word schemes box most of the line and leave
  // the one new word as the only plain one.
  focus: {
    known:   '',
    unknown: '',
    default: 'border-b border-dotted border-gray-400 dark:border-[#81a1c1]',
    marked:  'border-b-2 border-amber-400 dark:border-[#ebcb8b] bg-amber-50 dark:bg-[#ebcb8b]/15',
    // 1px and softened: a beginner's line is mostly new words, and a 2px
    // saturated rule under each read as a row of hyperlinks.
    fresh:   'border-b border-indigo-400/80 dark:border-[#88c0d0]/70',
  },
  none: {
    known: '',
    unknown: '',
    default: '',
    marked: '',
  },
  default: {
    known:   'bg-transparent border border-gray-300 dark:border-nord3 hover:border-gray-500 dark:hover:border-nord4 text-gray-800 dark:text-nord6',
    unknown: 'text-gray-800 dark:text-nord6',
    default: 'bg-blue-200 dark:bg-blue-900 hover:bg-blue-300 dark:hover:bg-blue-800 text-gray-800 dark:text-nord6',
    marked:  'bg-amber-200 dark:bg-amber-900 hover:bg-amber-300 dark:hover:bg-amber-800 text-gray-800 dark:text-nord6',
  },
  pastel: {
    known:   'bg-emerald-100 dark:bg-emerald-400/20 border border-emerald-200 dark:border-emerald-500/40 hover:bg-emerald-200 dark:hover:bg-emerald-400/30 text-emerald-900 dark:text-emerald-200',
    unknown: 'text-gray-800 dark:text-nord6',
    default: 'bg-violet-100 dark:bg-violet-400/20 border border-violet-200 dark:border-violet-500/40 hover:bg-violet-200 dark:hover:bg-violet-400/30 text-violet-900 dark:text-violet-200',
    marked:  'bg-amber-100 dark:bg-amber-400/20 border border-amber-200 dark:border-amber-500/40 hover:bg-amber-200 dark:hover:bg-amber-400/30 text-amber-900 dark:text-amber-200',
  },
  nord: {
    known:   'bg-[#a3be8c]/20 dark:bg-[#a3be8c]/20 border border-[#a3be8c]/40 dark:border-[#a3be8c]/40 hover:bg-[#a3be8c]/30 dark:hover:bg-[#a3be8c]/30 text-gray-800 dark:text-nord6',
    unknown: 'text-gray-800 dark:text-nord6',
    default: 'bg-[#5e81ac]/20 dark:bg-[#5e81ac]/20 border border-[#5e81ac]/40 dark:border-[#5e81ac]/40 hover:bg-[#5e81ac]/30 dark:hover:bg-[#5e81ac]/30 text-gray-800 dark:text-nord6',
    marked:  'bg-[#ebcb8b]/25 dark:bg-[#ebcb8b]/20 border border-[#ebcb8b]/50 dark:border-[#ebcb8b]/40 hover:bg-[#ebcb8b]/35 dark:hover:bg-[#ebcb8b]/30 text-gray-800 dark:text-nord6',
  },
  'high-contrast': {
    known:   'bg-green-300 dark:bg-green-700 hover:bg-green-400 dark:hover:bg-green-600 text-green-950 dark:text-green-100 border border-green-500',
    unknown: 'text-gray-800 dark:text-nord6',
    default: 'bg-yellow-300 dark:bg-yellow-700 hover:bg-yellow-400 dark:hover:bg-yellow-600 text-yellow-950 dark:text-yellow-100 border border-yellow-500',
    marked:  'bg-orange-300 dark:bg-orange-700 hover:bg-orange-400 dark:hover:bg-orange-600 text-orange-950 dark:text-orange-100 border border-orange-500',
  },
  monochrome: {
    known:   'bg-transparent border border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500 text-gray-500 dark:text-gray-400',
    unknown: 'text-gray-800 dark:text-nord6',
    default: 'bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 border border-gray-300 dark:border-gray-600',
    marked:  'bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-900 dark:text-gray-100 border border-gray-400 dark:border-gray-500 underline decoration-dotted underline-offset-4',
  },
  underline: {
    known:   'border-b-2 border-emerald-400 dark:border-emerald-500 text-gray-800 dark:text-nord6',
    unknown: 'text-gray-800 dark:text-nord6',
    default: 'border-b-2 border-blue-400 dark:border-blue-400 text-gray-800 dark:text-nord6',
    marked:  'border-b-2 border-amber-400 dark:border-amber-400 bg-amber-50 dark:bg-amber-400/10 text-gray-800 dark:text-nord6',
  },
};

/** Get the Tailwind classes for a given word status and color scheme. */
export function getJpWordColor(status: string, scheme: JpColorScheme): string {
  const colors = schemes[scheme] || schemes.default;
  if (status === 'known') return colors.known;
  if (status === 'seen') return colors.default;
  return ''; // unknown or unset - no highlight
}

/** A subtitle word's status, resolved the same way by every engine
    (see features/parser/wordKnowledge.ts): "learning" = in your deck or
    marked "I'm learning this"; "new" = no record and not grammar glue. */
export type LineStatus = 'known' | 'learning' | 'seen' | 'new' | '';

export function getLineHighlight(status: LineStatus, scheme: JpColorScheme): string {
  const colors = schemes[scheme] || schemes.focus;
  if (status === 'known') return colors.known;
  if (status === 'seen') return colors.default;
  if (status === 'learning') return colors.marked;
  if (status === 'new') return colors.fresh ?? '';
  return '';
}


/** Display labels for each color scheme. */
export const jpColorSchemeLabels: Record<JpColorScheme, string> = {
  focus: 'New words',
  none: 'Off',
  default: 'Boxes',
  pastel: 'Pastel',
  nord: 'Nord',
  'high-contrast': 'High Contrast',
  monochrome: 'Monochrome',
  underline: 'Underline',
};

export const jpColorSchemeOptions: JpColorScheme[] = ['focus', 'underline', 'default', 'pastel', 'nord', 'high-contrast', 'monochrome', 'none'];
/** The known-word styles (everything but "New words" and "Off"). */
export const knownWordSchemes: JpColorScheme[] = ['underline', 'default', 'pastel', 'nord', 'high-contrast', 'monochrome'];

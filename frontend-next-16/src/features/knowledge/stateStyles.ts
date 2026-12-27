/**
 * One color language for lexeme knowledge states (blueprint §8.1).
 *
 * Every surface that colors words by knowledge state (parser, epub reader,
 * quiz review lists, knowledge map, dossier) must use this mapping.
 * Light classes are the design-system pastel tints; dark classes are Nord.
 */
import type { LexState } from "@/features/knowledge/lexemeStates";

export interface LexStateMeta {
  label: string;
  /** Badge/chip classes: background + text. */
  chip: string;
  /** Text-only accent for inline use. */
  text: string;
  /** Small status-dot background. */
  dot: string;
}

export const LEX_STATE_META: Record<LexState, LexStateMeta> = {
  0: {
    label: "Unknown",
    chip: "bg-gray-50 dark:bg-[#2e3440] text-gray-500 dark:text-[#81a1c1]",
    text: "text-gray-500 dark:text-[#81a1c1]",
    dot: "bg-gray-300 dark:bg-[#4c566a]",
  },
  1: {
    label: "Seen",
    chip: "bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]",
    text: "text-blue-700 dark:text-[#88c0d0]",
    dot: "bg-blue-400 dark:bg-[#5e81ac]",
  },
  2: {
    label: "Familiar",
    chip: "bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]",
    text: "text-purple-700 dark:text-[#b48ead]",
    dot: "bg-purple-400 dark:bg-[#b48ead]",
  },
  3: {
    label: "Learning",
    chip: "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]",
    text: "text-yellow-700 dark:text-[#ebcb8b]",
    dot: "bg-yellow-400 dark:bg-[#ebcb8b]",
  },
  4: {
    label: "Known",
    chip: "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]",
    text: "text-green-700 dark:text-[#a3be8c]",
    dot: "bg-green-400 dark:bg-[#a3be8c]/70",
  },
  5: {
    label: "Mastered",
    chip: "bg-green-50 dark:bg-[#a3be8c]/30 text-green-800 dark:text-[#a3be8c] font-semibold",
    text: "text-green-800 dark:text-[#a3be8c] font-semibold",
    dot: "bg-green-600 dark:bg-[#a3be8c]",
  },
};

/** Leech accent (orthogonal flag) - red per the design-system danger tint. */
export const LEECH_TEXT = "text-red-600 dark:text-[#bf616a]";
export const LEECH_CHIP =
  "bg-red-50 text-red-600 dark:bg-[#bf616a]/20 dark:text-[#bf616a]";

/**
 * The four tiers the known-words union speaks (new / seen / learning /
 * known) - what dots, captions and lookup chips show. Built on the 6-state
 * palette so a word reads the same colour on every surface: seen = state 1,
 * learning = state 3, known = state 4.
 */
export type WordTier = "new" | "seen" | "learning" | "known";

/** The 6-state level each tier stands for when no finer state is known. */
export const TIER_STATE: Record<WordTier, LexState> = { new: 0, seen: 1, learning: 3, known: 4 };

export const TIER_META: Record<WordTier, LexStateMeta> = {
  new: { ...LEX_STATE_META[0], label: "New" },
  seen: LEX_STATE_META[1],
  learning: LEX_STATE_META[3],
  known: LEX_STATE_META[4],
};

/** The tier a 6-state level falls in (Familiar counts as seen, Mastered as known). */
export function tierOfState(s: LexState): WordTier {
  if (s >= 4) return "known";
  if (s === 3) return "learning";
  if (s >= 1) return "seen";
  return "new";
}

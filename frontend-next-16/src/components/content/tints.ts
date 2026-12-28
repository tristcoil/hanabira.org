// Level color system for the /content tree - one tint per JLPT level,
// used identically on hub rows, selection cards and lesson page headers.
// Light = pastel *-50 tints, dark = Nord colors at /30 opacity (per CLAUDE.md).

import type { LevelTint } from "@/data/courseCatalog";

export const TINT_BADGE: Record<LevelTint, string> = {
  green: "bg-green-50 text-green-700 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]",
  blue: "bg-blue-50 text-blue-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]",
  purple: "bg-purple-50 text-purple-700 dark:bg-[#b48ead]/30 dark:text-[#b48ead]",
  orange: "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]",
  red: "bg-red-50 text-red-600 dark:bg-[#bf616a]/20 dark:text-[#bf616a]",
  yellow: "bg-yellow-50 text-yellow-700 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]",
};

export const TINT_PROGRESS: Record<LevelTint, string> = {
  green: "bg-green-400 dark:bg-[#a3be8c]",
  blue: "bg-blue-400 dark:bg-[#5e81ac]",
  purple: "bg-purple-400 dark:bg-[#b48ead]",
  orange: "bg-orange-400 dark:bg-[#d08770]",
  red: "bg-red-400 dark:bg-[#bf616a]",
  yellow: "bg-yellow-400 dark:bg-[#ebcb8b]",
};

/** Big decorative glyph on covers, per content group. */
export const GROUP_GLYPH: Record<string, string> = {
  Grammar: "文法",
  Vocabulary: "語彙",
  Kanji: "漢字",
};

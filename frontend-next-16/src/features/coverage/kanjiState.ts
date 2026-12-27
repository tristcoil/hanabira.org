/**
 * One kanji state vocabulary (Knowledge Everywhere P7).
 *
 * Every surface that shows where the learner stands on a kanji (index tiles,
 * status chips, corner dots, the kanji page pill) reads it through
 * kanjiStatusOf / kanjiStateLabel and paints it from KANJI_STATE_META, so
 * the eight inline green/yellow branches converge on one rule. Colours are
 * the word palette's (LEX_STATE_META): known = green, learning = yellow,
 * queued = the info tint; due and leech are rings, never fills.
 */
import type { KnownKanji } from "./knownKanji";
import { kanjiStage } from "./knownKanji";
import { LEX_STATE_META } from "@/features/knowledge/stateStyles";

export type KanjiStatus = "known" | "learning" | "queued";

export interface KanjiStateMeta {
  label: string;
  /** Dense grid tile (index, pickers): background + hover, no text colour. */
  tile: string;
  /** Bordered glyph chip (KanjiStatusRow). */
  chip: string;
  /** Small status dot background. */
  dot: string;
  /** Text-only accent. */
  text: string;
}

export const KANJI_STATE_META: Record<KanjiStatus, KanjiStateMeta> = {
  known: {
    label: "Known",
    tile: "bg-green-50 dark:bg-[#a3be8c]/15 hover:bg-green-100 dark:hover:bg-[#a3be8c]/25",
    chip: "bg-green-50 border-green-200 text-green-800 hover:bg-green-100 dark:bg-[#a3be8c]/20 dark:border-[#a3be8c]/40 dark:text-[#a3be8c] dark:hover:bg-[#a3be8c]/30",
    dot: LEX_STATE_META[4].dot,
    text: LEX_STATE_META[4].text,
  },
  learning: {
    label: "Learning",
    tile: "bg-yellow-50 dark:bg-[#ebcb8b]/10 hover:bg-yellow-100 dark:hover:bg-[#ebcb8b]/20",
    chip: "bg-yellow-50 border-yellow-200 text-yellow-800 hover:bg-yellow-100 dark:bg-[#ebcb8b]/15 dark:border-[#ebcb8b]/40 dark:text-[#ebcb8b] dark:hover:bg-[#ebcb8b]/25",
    dot: LEX_STATE_META[3].dot,
    text: LEX_STATE_META[3].text,
  },
  queued: {
    label: "Up next",
    tile: "bg-indigo-50/60 dark:bg-[#5e81ac]/15 hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/25",
    chip: "bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100 dark:bg-[#5e81ac]/20 dark:border-[#5e81ac]/40 dark:text-[#88c0d0] dark:hover:bg-[#5e81ac]/30",
    dot: "bg-indigo-300 dark:bg-[#5e81ac]",
    text: "text-indigo-700 dark:text-[#88c0d0]",
  },
};

/** Neutral (no state) classes, matching the tiers above. */
export const KANJI_NEUTRAL = {
  tile: "hover:bg-gray-50 dark:hover:bg-[#434c5e]",
  chip: "bg-gray-50 border-gray-200 text-gray-700 hover:border-blue-400 hover:bg-blue-50 dark:bg-[#2e3440] dark:border-[#4c566a] dark:text-[#d8dee9] dark:hover:border-[#5e81ac] dark:hover:bg-[#3b4252]",
};

/** Orthogonal flags as rings (same accents as WordStateDot). */
export const KANJI_DUE_RING = "ring-1 ring-indigo-400 dark:ring-[#88c0d0]";
export const KANJI_LEECH_RING = "ring-1 ring-red-400 dark:ring-[#bf616a]";

/** Where the learner stands on a kanji; null = not started, or no plane. */
export function kanjiStatusOf(kk: KnownKanji | null, c: string): KanjiStatus | null {
  if (!kk) return null;
  if (kk.known.has(c)) return "known";
  if (kk.learning.has(c)) return "learning";
  if (kk.queued.has(c)) return "queued";
  return null;
}

/** Human-readable SRS stage name for a raw 1-9 stage number. */
export function stageName(stage: number): string {
  if (stage >= 9) return "Burned";
  if (stage >= 8) return "Enlightened";
  if (stage >= 7) return "Master";
  if (stage >= 5) return "Guru";
  return "Apprentice";
}

/**
 * "Known · Guru", "Learning · Apprentice", "Up next" - the stage is the
 * kanji flashcards'. null when the kanji has no state.
 */
export function kanjiStateLabel(kk: KnownKanji | null, c: string): string | null {
  const status = kanjiStatusOf(kk, c);
  if (!status) return null;
  const stage = kanjiStage(kk, c);
  if (status === "known") return stage >= 5 ? `Known · ${stageName(stage)}` : "Known";
  if (status === "learning") return stage >= 1 ? `Learning · ${stageName(stage)}` : "Learning";
  return KANJI_STATE_META.queued.label;
}

/** The due / leech / weak flags for a kanji (all false without a plane). */
export function kanjiFlagsOf(kk: KnownKanji | null, c: string): { due: boolean; leech: boolean; weak: boolean } {
  return {
    due: !!kk?.due?.has(c),
    leech: !!kk?.leech?.has(c),
    weak: !!kk?.weak?.has(c),
  };
}

/** The ring a flagged kanji carries (leech beats due), or "". */
export function kanjiRingOf(kk: KnownKanji | null, c: string): string {
  const f = kanjiFlagsOf(kk, c);
  if (f.leech) return KANJI_LEECH_RING;
  if (f.due) return KANJI_DUE_RING;
  return "";
}

/** Tooltip text: state label plus flags, e.g. "Learning · Apprentice, due". */
export function kanjiStateTitle(kk: KnownKanji | null, c: string): string | null {
  const label = kanjiStateLabel(kk, c);
  const f = kanjiFlagsOf(kk, c);
  const flags = [f.due ? "due" : "", f.leech ? "leech" : "", f.weak ? "weak" : ""].filter(Boolean);
  if (!label && flags.length === 0) return null;
  return [label ?? "", flags.join(", ")].filter(Boolean).join(", ");
}

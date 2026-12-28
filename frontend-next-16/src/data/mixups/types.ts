// Mix-ups (紛らわしい) - the things Japanese learners reliably confuse.
// Authored registries per family live next to this file; everything that can
// be looked up (readings, glosses, audio, levels, stroke diffs) is filled in by
// scripts/confusables/build-mixups.mts into generated.json, never hand-typed.
// See docs/CONFUSABLES_PLAN.md.

export type MixupFamily = "kanji" | "homophone" | "dojikun" | "dokei" | "minimal" | "tadoushi";

export type MixupLevel = "N5" | "N4" | "N3" | "N2" | "N1";

/** A sentence in which only this member fits. `jp` is bracket ruby: "箸[はし]で食[た]べます". */
export interface MixupSentence {
  jp: string;
  en: string;
  /** The member's form in this sentence when inflected ("起こりました"); defaults to the member text */
  surface?: string;
}

export interface MixupMember {
  /** The glyph or written form shown side by side: "未", "暑い". 同形異音 members share it. */
  text: string;
  /** Kana reading - required for word families (verified against Kanjium/corpus at build) */
  reading?: string;
  /** Short English meaning shown under the glyph */
  meaning: string;
  /** One-line memory hook for this member: "short top stroke - not grown yet" */
  hook: string;
  /** Corpus words (written form only) - kana, gloss and audio come from the corpus */
  examples: string[];
  /** Context sentences - required for word families; every reading is machine-verified */
  sentences?: MixupSentence[];
}

export interface MixupGroup {
  /** URL slug, familiar readings joined: "mi-matsu" */
  slug: string;
  family: MixupFamily;
  /** 2..4 members - more is a wall, not a contrast */
  members: MixupMember[];
  /** THE one sentence to remember - a visible, checkable difference */
  tell: string;
  /** Optional longer explanation, collapsed by default */
  note?: string;
  /** Hand override of the computed stroke diff (member text → stroke indices) */
  diff?: Record<string, number[]>;
  /**
   * Groups of 3+ with a hand-set diff: which members each member's telling
   * strokes rule out (白's tick tells it from 日 and 目, not from 自). A pair
   * needs no entry; without one, that member gets no tap-the-stroke question.
   */
  tellVs?: Record<string, string[]>;
  /**
   * Word families only: every sentence was checked by hand to admit exactly
   * one member ("could the other word also fit here?"). The build refuses
   * word groups without it.
   */
  unambiguousReviewed?: boolean;
}

/** A self-hosted photo of what a member means (Unsplash License, credited). */
export interface MixupImage {
  src: string;
  alt: string;
  credit: string;
  creditUrl: string;
}

/** Corpus facts for one example word (generated). */
export interface MixupWord {
  word: string;
  kana: string;
  english: string;
  audio?: string;
  level: MixupLevel;
}

/** Everything generated.json holds, keyed for O(1) lookups. */
export interface MixupGenerated {
  /** slug → level at which the second member is met ("when the trap opens") */
  levels: Record<string, MixupLevel>;
  /** example word → corpus facts */
  words: Record<string, MixupWord>;
  /** kanji → on/kun readings (kanjidic, kana) */
  readings: Record<string, { on: string[]; kun: string[] }>;
  /** slug → member text → differing stroke indices (KanjiVG order) */
  diff: Record<string, Record<string, number[]>>;
  /** slug → member text → the members its `diff` strokes rule out (tap-the-stroke prompts) */
  strokeVs: Record<string, Record<string, string[]>>;
  /** "text|reading" → Kanjium accent string ("2", "0,2") - never typed by hand */
  pitch: Record<string, string>;
  /** slug → true when the members' pitch patterns share no value (word families) */
  pitchDisambiguates: Record<string, boolean>;
  /** plain sentence → sentence clip (AI-generated, public/audio/mixups) */
  audio: Record<string, string>;
  /** "text|reading" → isolated word clip (耳 listening pairs; length contrast verified) */
  wordAudio: Record<string, string>;
  /** "text|reading" → word(+が) clip whose pitch shape passed the F0 gate (pitch_gate.py) */
  pitchAudio: Record<string, string>;
}

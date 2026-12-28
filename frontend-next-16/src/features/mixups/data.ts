// Mix-ups registry joined with its generated facts (levels, corpus words,
// readings, stroke diffs). One import point for pages, the drill and hooks.

import { KANJI_MIXUPS } from "@/data/mixups/kanji";
import { SOUND_MIXUPS } from "@/data/mixups/sound";
import generatedJson from "@/data/mixups/generated.json";
import { MIXUP_IMAGES } from "@/data/mixups/images";
import type { MixupFamily, MixupGenerated, MixupGroup, MixupImage, MixupLevel, MixupWord } from "@/data/mixups/types";

export { MIXUP_LEVELS, MIXUP_LEVEL_KEY, isToldApart, mixupKey } from "./mastery";

export const GENERATED = generatedJson as MixupGenerated;

export const MIXUP_GROUPS: MixupGroup[] = [...KANJI_MIXUPS, ...SOUND_MIXUPS];

export const FAMILY_META: Record<MixupFamily, { glyph: string; label: string; short: string }> = {
  kanji: { glyph: "形", label: "Look-alike kanji", short: "Look alike" },
  homophone: { glyph: "音", label: "Same sound, different word", short: "Sound alike" },
  dojikun: { glyph: "訓", label: "One word, several kanji", short: "Which kanji" },
  dokei: { glyph: "読", label: "One spelling, several readings", short: "Which reading" },
  minimal: { glyph: "耳", label: "Sounds the ear merges", short: "Ear" },
  tadoushi: { glyph: "自", label: "Transitive or intransitive", short: "が or を" },
};

/** Families that currently have content, in display order. */
export const ACTIVE_FAMILIES: MixupFamily[] = (["kanji", "homophone", "dojikun", "dokei", "minimal", "tadoushi"] as MixupFamily[]).filter((f) =>
  MIXUP_GROUPS.some((g) => g.family === f)
);

const bySlug = new Map(MIXUP_GROUPS.map((g) => [g.slug, g]));

export const groupBySlug = (slug: string): MixupGroup | undefined => bySlug.get(slug);

export const levelOf = (group: MixupGroup): MixupLevel => GENERATED.levels[group.slug] ?? "N1";

/** Groups whose trap opens at exactly this level, in authored order. */
export const groupsAtLevel = (level: MixupLevel): MixupGroup[] =>
  MIXUP_GROUPS.filter((g) => levelOf(g) === level);

export const wordFacts = (word: string): MixupWord | undefined => GENERATED.words[word];

export const readingsOf = (kanji: string) => GENERATED.readings[kanji] ?? { on: [], kun: [] };


/** How one member is named in prose: "未", "暑い", or "人気 (ひとけ)" when members share a spelling. */
export const memberLabel = (group: MixupGroup, m: MixupGroup["members"][number]) =>
  group.family === "dokei" ? `${m.text} (${m.reading})` : m.text;

/** "未 vs 末", "暑い vs 熱い vs 厚い", "人気: にんき vs ひとけ" */
export const pairTitle = (group: MixupGroup) =>
  group.family === "dokei"
    ? `${group.members[0].text}: ${group.members.map((m) => m.reading).join(" vs ")}`
    : group.members.map((m) => m.text).join(" vs ");

/** Compact list-row form: "未 末", "暑い 熱い 厚い", "人気 にんき/ひとけ" */
export const groupGlyphs = (group: MixupGroup) =>
  group.family === "dokei"
    ? `${group.members[0].text} ${group.members.map((m) => m.reading).join("/")}`
    : group.members.map((m) => m.text).join(" ");

/** A verified clip of the word itself: 耳 word clips, or 音 pitch clips that passed the F0 gate. */
export const wordClipOf = (m: MixupGroup["members"][number]) => {
  const key = `${m.text}|${m.reading}`;
  return GENERATED.wordAudio[key] ?? GENERATED.pitchAudio[key];
};

/** Kanjium accent string for a word member, if known. */
export const pitchOf = (m: MixupGroup["members"][number]) =>
  m.reading ? GENERATED.pitch[`${m.text}|${m.reading}`] : undefined;

/** The photo of what a member means, where one exists (concrete word-family members). */
export const imageOf = (group: MixupGroup, m: MixupGroup["members"][number]): MixupImage | undefined =>
  MIXUP_IMAGES[group.slug]?.[m.text];

/** Every group that contains this text as a member (kanji detail chips, quiz feedback). */
export const groupsContaining = (text: string): MixupGroup[] =>
  MIXUP_GROUPS.filter((g) => g.members.some((m) => m.text === text));

/** Deterministic "pair of the day" for a level, stable within a UTC day. */
export function pairOfTheDay(level: MixupLevel, now = new Date(), family?: MixupFamily): MixupGroup | undefined {
  const pool = groupsAtLevel(level).filter((g) => !family || g.family === family);
  if (!pool.length) return undefined;
  const day = Math.floor(now.getTime() / 86_400_000);
  return pool[day % pool.length];
}

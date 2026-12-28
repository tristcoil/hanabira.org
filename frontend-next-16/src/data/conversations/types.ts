// Conversation Practice data model.
//
// Japanese lines are authored in compact furigana bracket notation:
//   "特急券[とっきゅうけん]が必要[ひつよう]です"
// Each [reading] annotates the run of kanji immediately before it. Use
// stripFurigana() for plain text (audio, clipboard) and furiganaToRuby()
// for <ruby> HTML. Lines without kanji need no brackets.

import type { StudyLang } from "@/lib/studyLang";

export type RegisterLevel = "survival" | "natural";

export const REGISTER_META: Record<
  RegisterLevel,
  { label: string; jlpt: string; blurb: string }
> = {
  survival: {
    label: "Survival",
    jlpt: "N5–N4",
    blurb: "Short polite sentences. Staff slow down for you.",
  },
  natural: {
    label: "Natural",
    jlpt: "N3+",
    blurb: "Real-speed Japanese with the keigo staff actually use.",
  },
};

export interface CultureCard {
  title: string;
  body: string;
}

export interface Character {
  id: string;
  nameJp: string;
  nameEn: string;
  emoji: string;
  isLearner?: boolean;
  /** The edge-tts voice that speaks this character's lines */
  voice?: string;
}

export interface RepairPhrase {
  jp: string; // bracket notation
  romaji: string;
  en: string;
  whenToUse: string;
}

export interface VocabRef {
  word: string;
  /** kana */
  reading: string;
  gloss: string;
}

export type EndingType = "smooth" | "scenic" | "disaster" | "secret";

export interface Ending {
  id: string;
  type: EndingType;
  emoji: string;
  title: string;
  description: string;
}

export type ChoiceTone = "polite" | "casual" | "repair" | "confident" | "panic";

export interface ChoiceOption {
  jp: string; // bracket notation
  romaji: string;
  en: string;
  tone?: ChoiceTone;
  feedback?: string; // shown after picking: the social result of this choice
  next: string;
}

export type ConvNode =
  | {
      kind: "line";
      id: string;
      speaker: string; // Character id
      jp: string; // bracket notation
      romaji: string;
      en: string;
      note?: string; // short grammar/usage note
      isTwist?: boolean;
      contextCard?: CultureCard;
      next: string;
    }
  | {
      kind: "narration";
      id: string;
      en: string;
      isTwist?: boolean;
      contextCard?: CultureCard;
      next: string;
    }
  | {
      kind: "choice";
      id: string;
      speaker: string; // Character id of the learner
      options: ChoiceOption[];
    }
  | { kind: "ending"; id: string; endingId: string };

export interface ConversationGraph {
  start: string;
  nodes: ConvNode[];
}

export interface ConversationScenario {
  slug: string;
  title: string;
  titleJp: string;
  setting: string;
  heroEmoji: string;
  tags: string[];
  jlptBand: string;
  estMinutes: number;
  description: string; // EN, SEO-facing
  briefing: CultureCard;
  characters: Character[];
  variants: Record<RegisterLevel, ConversationGraph>;
  survivalToolkit: RepairPhrase[];
  keyVocab: VocabRef[];
  grammarLinks: GrammarLink[];
  endings: Ending[];
  // If the learner picks a "repair"-tone option at every choice and reaches
  // `upgradedFrom`, the debrief awards the secret ending instead.
  secretEnding?: { endingId: string; upgradedFrom: string };
}

/** A scenario's link to a grammar point. `title` names the point in the
 *  grammar corpus (its status dot reads it); links without one keep a
 *  generic href and their title, if any, is read back from the href. */
export interface GrammarLink {
  label: string;
  href: string;
  title?: string;
}

/** The Japanese grammar point page for a corpus title (same encoding as the
 *  graded readings' grammar links: "/" becomes "-"). */
export const jaGrammarPointHref = (title: string): string =>
  `/japanese/grammarpoint/${encodeURIComponent(title.replace(/\//g, "-"))}`;

/** A Japanese grammar link to the point `title` in the JLPT grammar corpus
 *  (checked by scripts/conversations/validate-graphs.ts). */
export const grammar = (title: string, label: string): GrammarLink => ({
  label,
  href: jaGrammarPointHref(title),
  title,
});

/** Grammar point pages whose last path segment is the encoded title. */
const GRAMMAR_POINT_PATHS = [/^\/japanese\/grammarpoint\/([^/?#]+)$/];

/** The grammar point a link names: its title, else the one in its href
 *  (null for generic links such as the grammar list). */
export function grammarLinkTitle(link: GrammarLink): string | null {
  if (link.title) return link.title;
  for (const re of GRAMMAR_POINT_PATHS) {
    const m = re.exec(link.href);
    if (!m) continue;
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return null;
    }
  }
  return null;
}

const KANJI_RUN = /([㐀-鿿々〇々]+)\[([^\]]+)\]/g;

export function stripFurigana(text: string): string {
  return text.replace(KANJI_RUN, "$1");
}

export function furiganaToRuby(text: string): string {
  return text.replace(
    KANJI_RUN,
    "<ruby>$1<rp>(</rp><rt>$2</rt><rp>)</rp></ruby>"
  );
}

export interface ConvLangConfig {
  /** folder under public/audio for line and toolkit clips */
  audioDir: "japanese";
  /** the language, in prose */
  name: string;
  /** the reading layer above the text, toggled; null = none */
  ruby: { glyph: string; label: string } | null;
  romanization: string;
  /** f-api store-vocabulary-data `lang` */
  mineLang: "jp";
  /** knowledge-encounter `lang` (features/knowledge/encounterSync.ts) */
  encounterLang: "jp";
  registers: Record<RegisterLevel, { label: string; jlpt: string; blurb: string }>;
  basePath: string;
}

export const CONV_LANGS: Record<StudyLang, ConvLangConfig> = {
  ja: {
    audioDir: "japanese",
    name: "Japanese",
    ruby: { glyph: "ふ", label: "Furigana" },
    romanization: "Romaji",
    mineLang: "jp",
    encounterLang: "jp",
    registers: REGISTER_META,
    basePath: "/japanese/conversations",
  },
};

export const convLang = (_scenario?: unknown): StudyLang => "ja";

export function audioPath(slug: string, register: RegisterLevel | "toolkit", nodeId: string, lang: StudyLang = "ja"): string {
  return `/audio/${CONV_LANGS[lang].audioDir}/conversations/${slug}/${register}/${nodeId}.mp3`;
}

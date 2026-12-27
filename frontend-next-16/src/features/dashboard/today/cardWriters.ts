/**
 * Real flashcards for the words that keep coming up in a learner's own
 * media (Today's "Add 5 to my reviews"). Each word is looked up in its
 * language's dictionary first, so a card always carries a reading and a
 * meaning:
 *   ja: JMdict through lookupVocabulary, then POST text-parser-words
 * They land as sentence-mining cards in one "media-words" deck, which
 * the review queue serves first among new cards. The card's word is always
 * the word the learner met (never the dictionary's spelling, e.g. 矢っ張り
 * for やっぱり), so the media-words list stops offering it.
 *
 * A word can fail on its own (no dictionary entry, a failed request); the
 * result names each word's outcome so the button can report partial success.
 */

import { lookupVocabulary, type VocabLookupResult } from "@/features/parser/vocabLookup";
import { assertNever, type StudyLang } from "@/lib/studyLang";
import { makeAuthenticatedRequest } from "@/utils/api";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";

export const MEDIA_WORDS_DECK = "media-words";
const DECK = { p_tag: "sentence_mining", s_tag: MEDIA_WORDS_DECK } as const;

const TEXT_PARSER_WORDS = "/f-api/v1/text-parser-words";

export interface MediaWord {
  word: string;
  /** Times the learner met it in their media (goes into the card's notes). */
  encounters: number;
}

export interface AddWordsResult {
  /** A card exists now (new, or the deck already had it). */
  added: string[];
  /** The dictionary has no usable entry, so no card was written. */
  noEntry: string[];
  /** A lookup or the write failed; trying again may work. */
  failed: string[];
}

export interface CardWriterDeps {
  /** Authenticated f-api POST with the session's token. */
  post: (url: string, body: Record<string, unknown>) => Promise<unknown>;
  lookupJapanese: (word: string) => Promise<VocabLookupResult>;
  /** Tells every knowledge cache a card was written (notifyWordStatusWritten). */
  notify?: () => void;
}

export function cardWriterDeps(idToken: string): CardWriterDeps {
  return {
    post: (url, body) => makeAuthenticatedRequest("POST", url, idToken, body),
    lookupJapanese: (word) => lookupVocabulary(word),
    notify: notifyWordStatusWritten,
  };
}

type Lookup = { card: Record<string, unknown>; url: string } | "noEntry" | "failed";

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];

const notes = (w: MediaWord) => `Came up ${w.encounters} times in what you watch and read`;

async function japaneseCard(w: MediaWord, deps: CardWriterDeps): Promise<Lookup> {
  const result = await deps.lookupJapanese(w.word).catch(() => null);
  if (!result || result.failed) return "failed";
  if (result.notFound || !result.ok) return "noEntry";
  const entry = Array.isArray(result.data) ? result.data[0] : result.data;
  if (!entry || typeof entry !== "object") return "failed";
  const senses = strings((entry as { englishTranslations?: unknown }).englishTranslations);
  if (senses.length === 0) return "noEntry";
  const kana = (entry as { hiragana?: unknown }).hiragana;
  return {
    url: TEXT_PARSER_WORDS,
    card: {
      collectionName: "vocabulary",
      ...DECK,
      lang: "jp",
      vocabulary_original: w.word,
      vocabulary_simplified: typeof kana === "string" && kana !== w.word ? kana : "",
      vocabulary_english: senses.slice(0, 4).join("; "),
      vocabulary_audio: `/d-api/v1/audio/v_${encodeURIComponent(w.word)}.mp3`,
      notes: notes(w),
      sentences: [],
    },
  };
}

function lookups(lang: StudyLang, words: MediaWord[], deps: CardWriterDeps): Promise<Lookup[]> {
  switch (lang) {
    case "ja":
      return Promise.all(words.map((w) => japaneseCard(w, deps)));
    default:
      return assertNever(lang);
  }
}

/** Looks each word up and writes a card for every word that has an entry. Never rejects. */
export async function addMediaWordsToReviews(
  lang: StudyLang,
  words: MediaWord[],
  deps: CardWriterDeps,
): Promise<AddWordsResult> {
  const result: AddWordsResult = { added: [], noEntry: [], failed: [] };
  if (words.length === 0) return result;
  let found: Lookup[];
  try {
    found = await lookups(lang, words, deps);
  } catch {
    found = words.map(() => "failed");
  }
  const outcomes = await Promise.all(
    found.map(async (lookup): Promise<keyof AddWordsResult> => {
      if (lookup === "noEntry" || lookup === "failed") return lookup;
      try {
        await deps.post(lookup.url, lookup.card);
        return "added";
      } catch {
        return "failed";
      }
    }),
  );
  outcomes.forEach((outcome, i) => result[outcome].push(words[i].word));
  // New cards change what the learner is learning: every knowledge cache
  // (Words tab, reader tints, coverage) hears it, here and in other tabs.
  if (result.added.length > 0) (deps.notify ?? notifyWordStatusWritten)();
  return result;
}

/** "結局", "結局 and やっぱり", "結局, やっぱり and 雰囲気". */
export function joinWords(words: string[]): string {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

const wordCount = (n: number) => `${n} ${n === 1 ? "word" : "words"}`;

export interface AddResultMessage {
  type: "success" | "info" | "error";
  message: string;
  description: string;
}

/** The toast for an add: every outcome named, partial success included. */
export function describeAddResult(result: AddWordsResult): AddResultMessage {
  const total = result.added.length + result.noEntry.length + result.failed.length;
  const parts: string[] = [];
  if (result.noEntry.length) {
    const one = result.noEntry.length === 1;
    parts.push(`No dictionary entry for ${joinWords(result.noEntry)}, so ${one ? "it won't" : "they won't"} be suggested again.`);
  }
  if (result.failed.length) {
    parts.push(`${joinWords(result.failed)} couldn't be saved - please try again.`);
  }
  if (result.added.length === total && total > 0) {
    return {
      type: "success",
      message: `Added ${wordCount(total)} to your reviews`,
      description: "They join your next review session as new cards.",
    };
  }
  if (result.added.length > 0) {
    return { type: "info", message: `Added ${result.added.length} of ${wordCount(total)} to your reviews`, description: parts.join(" ") };
  }
  if (result.failed.length === 0) {
    return { type: "info", message: "No cards added", description: parts.join(" ") };
  }
  return { type: "error", message: "Couldn't add these words", description: parts.join(" ") };
}

/**
 * The mining door (docs/KNOWLEDGE_EVERYWHERE_PLAN.md, P0 / WRITE-1).
 *
 * Every surface that saves words or sentences as mined flashcards calls
 * mineWords, so they all land in the same deck (p_tag "sentence_mining"),
 * with the same language tag and card kind, and every knowledge cache hears
 * about it (notifyWordStatusWritten). Keys are dictionary forms. A
 * whole-line card is cardKind "sentence" - never a placeholder
 * word - so knowledge readers do not count it as a word.
 *
 * Signed out (no idToken): nothing is posted and the result says
 * { login: true }, so the caller shows its existing login prompt.
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import type { KnownWords } from "@/features/coverage/knownWords";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import type { StudyLang } from "@/lib/studyLang";

export interface MineItem {
  word: string;
  reading?: string;
  meaning?: string;
  /** The sentence the word was met in - it becomes the card's context. */
  sentence?: string;
  sentenceTranslation?: string;
  /** "sentence" = the whole line is the card. Default "word". */
  cardKind?: "word" | "sentence";
  // Optional passthrough fields, stored on the card when the caller has them
  // (an omitted field never blanks what an existing card already holds).
  /** Romanisation of the context sentence. */
  sentenceRomaji?: string;
  /** Audio clip of the context sentence. */
  sentenceAudio?: string;
  /** The word's own audio clip. */
  vocabularyAudio?: string;
  /** A short note shown on the card (games attach a cultural note). */
  notes?: string;
}

export interface MineOptions {
  lang: StudyLang;
  /** The mining source tag (s_tag), e.g. "conversation", "manga". */
  sTag: string;
  idToken: string;
  /** Skip words the learner already tracks (learning or known). */
  skipTracked?: KnownWords | null;
}

export interface MineResult {
  saved: string[];
  /** Skipped because they are already learning or known. */
  tracked: string[];
  failed: string[];
  /** True when signed out - nothing was posted. */
  login: boolean;
}

/** How sentenceMining stores the language. */
const MINING_LANG: Record<StudyLang, "jp"> = { ja: "jp", };

/** store-vocabulary-batch takes Japanese word cards. */
const BATCH_LANGS: Record<StudyLang, boolean> = { ja: true, };
/** Words per store-vocabulary-batch request (the server takes at most 300). */
export const BATCH_CHUNK = 250;

/** The optional card-level fields the caller gave (empty ones are left out). */
function cardExtras(item: MineItem): Record<string, string> {
  const extras: Record<string, string> = {};
  if (item.vocabularyAudio) extras.vocabulary_audio = item.vocabularyAudio;
  if (item.notes) extras.notes = item.notes;
  return extras;
}

/**
 * The batch requests for `items`, or null when they need the per-card path.
 * The batch endpoint stores word, reading and meaning, plus one note for the
 * whole request - so it serves plain word cards that share their note
 * (an "Add the N new" deck keeps its note), chunked under the server cap.
 */
export function planBatches(items: MineItem[], lang: StudyLang): { notes: string; chunks: MineItem[][] } | null {
  if (items.length < 2 || !BATCH_LANGS[lang]) return null;
  const notes = items[0].notes ?? "";
  const plain = items.every((i) => {
    const extras = Object.keys(cardExtras(i)).filter((k) => k !== "notes");
    return !i.sentence && (i.cardKind ?? "word") === "word" && extras.length === 0 && (i.notes ?? "") === notes;
  });
  if (!plain) return null;
  const chunks: MineItem[][] = [];
  for (let i = 0; i < items.length; i += BATCH_CHUNK) chunks.push(items.slice(i, i + BATCH_CHUNK));
  return { notes, chunks };
}

export function cardPayload(item: MineItem, opts: MineOptions) {
  return {
    vocabulary_original: item.word,
    vocabulary_simplified: item.reading ?? "",
    vocabulary_english: item.meaning ?? "",
    lang: MINING_LANG[opts.lang],
    p_tag: "sentence_mining",
    s_tag: opts.sTag,
    card_kind: item.cardKind ?? "word",
    sentences: item.sentence
      ? [
          {
            key: `${item.word}_${opts.sTag}`,
            sentence_original: item.sentence,
            sentence_simplified: "",
            sentence_english: item.sentenceTranslation ?? "",
            sentence_romaji: item.sentenceRomaji ?? "",
            sentence_audio: item.sentenceAudio ?? "",
          },
        ]
      : [],
    ...cardExtras(item),
  };
}

export async function mineWords(items: MineItem[], opts: MineOptions): Promise<MineResult> {
  const result: MineResult = { saved: [], tracked: [], failed: [], login: false };
  if (!opts.idToken) {
    result.login = true;
    return result;
  }
  const seen = new Set<string>();
  const todo: MineItem[] = [];
  for (const item of items) {
    const word = item.word?.trim();
    if (!word || seen.has(word)) continue;
    seen.add(word);
    const kw = opts.skipTracked;
    if (kw && (item.cardKind ?? "word") === "word" && (kw.known.has(word) || kw.learning.has(word))) {
      result.tracked.push(word);
      continue;
    }
    todo.push({ ...item, word });
  }

  try {
    const batches = planBatches(todo, opts.lang);
    if (batches) {
      for (const chunk of batches.chunks) {
        try {
          await makeAuthenticatedRequest("POST", "/f-api/v1/store-vocabulary-batch", opts.idToken, {
            lang: MINING_LANG[opts.lang],
            p_tag: "sentence_mining",
            s_tag: opts.sTag,
            ...(batches.notes ? { notes: batches.notes } : {}),
            words: chunk.map((i) => ({
              vocabulary_original: i.word,
              vocabulary_english: i.meaning ?? "",
              vocabulary_simplified: i.reading ?? "",
            })),
          });
          result.saved.push(...chunk.map((i) => i.word));
        } catch {
          result.failed.push(...chunk.map((i) => i.word));
        }
      }
      return result;
    }
    for (const item of todo) {
      try {
        await makeAuthenticatedRequest(
          "POST",
          "/f-api/v1/store-vocabulary-data",
          opts.idToken,
          cardPayload(item, opts)
        );
        result.saved.push(item.word);
      } catch {
        result.failed.push(item.word);
      }
    }
    return result;
  } finally {
    if (result.saved.length > 0) notifyWordStatusWritten();
  }
}

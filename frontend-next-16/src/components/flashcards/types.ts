/**
 * Shared types for the unified SRS flashcard review system.
 *
 * One deck descriptor drives fetching, saving, and rendering for all four
 * deck flavors (kanji / vocab / grammar / sentence-mining) plus the
 * cross-deck "due review" queue.
 */

export type DeckType = "kanji" | "vocab" | "grammar" | "mining";

export type Rating = "easy" | "medium" | "hard";

export type StudyMode = "recall" | "type" | "browse";

/** The side a never-rated card opens on in Recall mode. */
export type NewCardSide = "answer" | "question";

export interface DeckDescriptor {
  deckType: DeckType;
  userId: string;
  /** Mongo collection name: kanji | words | grammars | vocabulary (mining) */
  collectionName: string;
  p_tag: string;
  s_tag: string;
  /** Language filter for sentence-mining decks ("jp") */
  lang?: string;
}

export interface KanjiCardData {
  _id?: string;
  kanji: string;
  reading: string;
  k_audio: string;
  exampleWord: string;
  exampleReading: string;
  translation: string;
  audio: string;
  difficulty?: string;
  /** The curriculum content, joined from the static deck
   *  (prod/backend/express/scripts/build_kanji_decks.py) */
  meanings?: string[];
  mnemonic_meaning?: string;
  mnemonic_reading?: string;
  parts?: { c: string; n: string }[];
  /** the saved word that queued this kanji (f-api modules/kanji_queue.py) */
  queued_word?: string;
}

export interface SentenceData {
  sentence_original: string;
  sentence_simplified?: string;
  sentence_romaji: string;
  sentence_english: string;
  sentence_audio: string;
  sentence_picture?: string;
  source_url?: string;
  source_title?: string;
}

export interface VocabCardData {
  id?: string; // mining records carry their own id (used for PATCH)
  vocabulary_original: string;
  vocabulary_simplified: string;
  vocabulary_english: string;
  vocabulary_audio: string;
  word_type: string;
  sentences: SentenceData[];
  difficulty?: string;
}

export interface GrammarExample {
  /** The example sentence. */
  jp: string;
  romaji: string;
  en: string;
  grammar_audio: string;
}

export interface GrammarCardData {
  title: string;
  short_explanation: string;
  long_explanation: string;
  formation: string;
  examples: GrammarExample[];
  difficulty?: string;
}

export type AnyCardData = KanjiCardData | VocabCardData | GrammarCardData;

export const STUDY_MODE_STORAGE_KEY = "hanabira.flashcards.studyMode";
export const AUTO_AUDIO_STORAGE_KEY = "hanabira.flashcards.autoAudio";
export const NEW_CARD_SIDE_STORAGE_KEY = "hanabira.flashcards.newCardSide";

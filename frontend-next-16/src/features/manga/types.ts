// Shared shapes for the manga reader. Kept free of React so the pure modules
// (reading order, word matching, mokuro import/export) can be unit-tested.

import type { StoredOcrBlock } from "./db";

/** One page image of the open volume, decoded from the reader's own files. */
export interface PageEntry {
  file: File;
  objectUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}

/**
 * One OCR text block in natural-image pixels. `confidence` survives only for
 * storage compatibility: mokuro does not report one, so every block carries
 * 95 and nothing in the UI reads it.
 */
export type OcrBlock = StoredOcrBlock;

/** OCR blocks per page index of the open volume. */
export type OcrCache = Record<number, OcrBlock[]>;

/** One ichiran token, as the bubble card shows it. */
export interface SegToken {
  text: string;
  reading: string;
  romaji: string;
  meanings: string[];
  pos: string[];
  /** Dictionary form - from ichiran's conjugation info when conjugated, else
   *  the surface. The lexeme key for knowledge states and flashcards. */
  dictionary: string;
  /** Reading of the dictionary form (まもる for 守ら), for the card. */
  dictionaryReading: string;
}

export type FitMode = "page" | "width" | "height" | "original";
export type SpreadMode = "single" | "double" | "auto";
export type BoxMode = "hover" | "always" | "never";
export type FuriganaSetting = "smart" | "all" | "off";
export type HighlightTheme = "yellow" | "blue" | "green" | "pink" | "red";
/** JLPT level a visitor says they read at (5 = N5 … 1 = N1), 0 = not set. */
export type AssumedLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface ReaderSettings {
  rtl: boolean;
  fit: FitMode;
  spread: SpreadMode;
  /** A standalone cover: spreads pair 1-2, 3-4 … instead of 0-1. */
  coverAlone: boolean;
  boxes: BoxMode;
  highlight: HighlightTheme;
  /** Native tooltip with the bubble text; fights popup dictionaries, so off by default. */
  hoverText: boolean;
  iPlusOne: boolean;
  furigana: FuriganaSetting;
  autoOcr: boolean;
  /** Keep the shelf (records and page text, never images) in step across devices. */
  sync: boolean;
  level: AssumedLevel;
  /**
   * Talk to Anki through AnkiConnect (127.0.0.1). Off until asked for: a site
   * reaching into localhost makes current Chrome ask for permission, which
   * nobody without Anki should ever see.
   */
  anki: boolean;
}

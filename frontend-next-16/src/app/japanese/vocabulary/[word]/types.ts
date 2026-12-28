// Shared type definitions for vocabulary pages

export interface KanjiData {
  character: string;
  meanings: string[];
  onReadings: string[];
  kunReadings: string[];
  strokeCount: string;
  jlptLevel: string;
  grade: string;
}

export interface Sentence {
  japanese: string;
  romaji: string;
  english: string;
}

export interface SynonymChild {
  word: string;
  meaning: string;
  readings?: string[];
  usage?: string;
  example?: string;
  children?: SynonymChild[];
}

export interface SynonymData {
  word: string;
  meaning: string;
  readings?: string[];
  usage?: string;
  example?: string;
  children?: SynonymChild[];
}

// Tree-based structure used by LLM responses
export interface TreeNode {
  word: string;
  meaning: string;
  readings?: string[];
  usage?: string;
  example?: string;
  children?: TreeNode[];
}

// Aliases for clarity
export type AntonymData = TreeNode;

// Conjugation data can be either TreeNode format or detailed format
export interface ConjugationForm {
  form: string;
  japanese: string;
  reading: string;
  example_sentence: string;
  example_reading: string;
  example_translation: string;
}

export interface DetailedConjugationData {
  verb: string;
  verb_class: string;
  meaning: string;
  conjugations: {
    polite: ConjugationForm[];
    plain: ConjugationForm[];
    te_form: ConjugationForm[];
    conditional: ConjugationForm[];
    volitional: ConjugationForm[];
    potential: ConjugationForm[];
    passive: ConjugationForm[];
    causative: ConjugationForm[];
  };
}

// ConjugationData can be either format - use union type
export type ConjugationData = TreeNode | DetailedConjugationData;

export interface CollocationItem {
  collocation: string;
  reading: string;
  meaning: string;
  example: string;
  example_reading: string;
  example_translation: string;
}

export interface CollocationData {
  word: string;
  collocations?: CollocationItem[];
  // TreeNode format fields
  meaning?: string;
  readings?: string[];
  usage?: string;
  example?: string;
  children?: TreeNode[];
}

export interface VocabularyData {
  word: string;
  reading: string;
  english: string;
  wordType: string;
  jlptLevel: string;
  subTag: string;
  audioUrl: string;
  jmdict?: {
    original: string;
    hiragana: string;
    englishTranslations: string[];
    exactMatch: boolean;
  };
  kanji?: KanjiData[];
  sentences: Sentence[];
  synonyms?: SynonymData;
  antonyms?: AntonymData;
  conjugation?: ConjugationData;
  collocations?: CollocationData;
  _meta: {
    lastUpdated: string;
    hasLLMData: boolean;
    version: string;
    /** Date the entry was hand-reviewed (relations, meanings, sentences). */
    reviewed?: string;
  };
}

import type { StudyLang } from '@/lib/studyLang';

export interface Word {
  original: string;
  dictionary: string;
  furigana: string;
  status: string;
}

export type Sentence = Word[];

export interface WordDetails {
  original: string;
  dictionary: string;
  furigana: string;
  status: string;
}

export type ViewMode = 'text' | 'video';
export type WordDetailsDisplay = 'modal' | 'sidebar';
export type FontSize = 'small' | 'medium' | 'large' | 'xlarge';
export type InputMode = 'book' | 'lyrics' | 'youtube';
/** The study language the parser is working in. */
export type TargetLanguage = StudyLang;
/** A subtitle / transcript language: a study language or English. */
export type SubLang = StudyLang | 'en';
export type JpColorScheme = 'focus' | 'none' | 'default' | 'pastel' | 'nord' | 'high-contrast' | 'monochrome' | 'underline';

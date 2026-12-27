/**
 * Reading + short gloss for a batch of plan words, per language. Never throws:
 * a word without a gloss still renders, and still exports.
 */
import { assertNever, type StudyLang } from "@/lib/studyLang";

export interface WordGloss {
  /** Kana. */
  reading?: string;
  gloss?: string;
}

const LOOKUP_CONCURRENCY = 6;

async function japaneseGloss(word: string): Promise<WordGloss> {
  try {
    const res = await fetch(`/d-api/v1/simple-vocabulary/${encodeURIComponent(word)}`);
    if (!res.ok) return {};
    const json = await res.json();
    // {original, hiragana, englishTranslations: [...]} - the first two senses
    // read as a gloss; more is a dictionary entry.
    const entry = Array.isArray(json) ? json[0] : json;
    const senses: unknown = entry?.englishTranslations;
    return {
      reading: entry?.hiragana && entry.hiragana !== word ? entry.hiragana : undefined,
      gloss: Array.isArray(senses) && senses.length ? senses.slice(0, 2).join("; ") : undefined,
    };
  } catch {
    return {};
  }
}

async function japaneseGlosses(words: string[]): Promise<Record<string, WordGloss>> {
  const out: Record<string, WordGloss> = {};
  let next = 0;
  const worker = async () => {
    while (next < words.length) {
      const word = words[next++];
      out[word] = await japaneseGloss(word);
    }
  };
  await Promise.all(Array.from({ length: LOOKUP_CONCURRENCY }, worker));
  return out;
}

export function lookupGlosses(words: string[], lang: StudyLang): Promise<Record<string, WordGloss>> {
  if (words.length === 0) return Promise.resolve({});
  switch (lang) {
    case "ja":
      return japaneseGlosses(words);
    default:
      return assertNever(lang);
  }
}

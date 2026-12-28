/**
 * Dialogue -> [word, count], keyed exactly like the server's video word lists
 * (prod/backend/flask/modules/video_word_lists.py), so a season measured in
 * the browser, a video measured on the server and the frequency ranks behind
 * the difficulty score all count the same lemma (docs/WATCH_READINESS.md).
 *
 * Japanese reuses the coverage engine's tokenizer, which already matches
 * the server.
 */
import {
  tokenizeSubtitleText,
  type VideoWordFreq,
} from "@/features/coverage/videoCoverage";
import type { KnownWords } from "@/features/coverage/knownWords";
import { assertNever, type StudyLang } from "@/lib/studyLang";

/** One episode's dialogue -> its frequency list. */
export function tokenizeDialogue(lines: string[], lang: StudyLang): Promise<VideoWordFreq> {
  const text = lines.join("\n");
  switch (lang) {
    case "ja":
      return tokenizeSubtitleText(text);
    default:
      return assertNever(lang);
  }
}

/** The known set a season is measured against (Japanese needs no widening). */
export function knownWordsFor(kw: KnownWords, _lang: StudyLang): KnownWords {
  return kw;
}

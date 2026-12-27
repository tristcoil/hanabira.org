// Bridge to the hanabira platform (f-api): the story's words can be sent to
// the reader's SRS flashcards as a "kirie" mining deck, each with the story
// line it appeared in as the example sentence. The save goes through the one
// mining door (mineWords); words already learning or known are skipped.

import type { KnownWords } from "@/features/coverage/knownWords";
import { mineWords, type MineResult } from "@/features/knowledge/mineWords";
import { CARDS, plain, STORY_WORDS } from "./story";

export function mineStoryWords(idToken: string, words: readonly (typeof STORY_WORDS)[number][], skipTracked: KnownWords | null): Promise<MineResult> {
  return mineWords(
    words.map((w) => {
      const card = CARDS[w.card];
      return { word: w.ja, reading: w.kana, meaning: w.en, sentence: plain(card.ja), sentenceTranslation: card.en };
    }),
    { lang: "ja", sTag: "kirie", idToken, skipTracked },
  );
}

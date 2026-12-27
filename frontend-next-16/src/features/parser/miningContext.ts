/** Context supplied by a reader or a timed subtitle. */
export interface MiningLineInfo {
  source: "video" | "text";
  offset?: number;
  duration?: number;
  en?: string;
  deck?: string;
  /** Keep a curated line intact so its translation and audio still match. */
  keepWholeLine?: boolean;
  audioUrl?: string;
  sourceUrl?: string;
  sourceTitle?: string;
}

const norm = (s: string) => s.replace(/<[^>]*>/g, "").replace(/\s+/g, "").replace(/[。．.！？!?,、]/g, "");

/**
 * The line a word card mines from. `fromTap` = the word was selected by the
 * tap that recorded `tapped` (store.selectionFromTap), so the line is trusted
 * as-is: engines rebuild the sentence from their own tokens (ichiran turns
 * 「」 into ", AI segments drop quotes, emoji and readings), and a text match
 * alone sent ~12% of Precise-engine YouTube saves to a deck the flashcards
 * page never showed. Without it, the text match guards against a stale line.
 */
export function miningContext<T extends MiningLineInfo & { text: string }>(sentence: string, tapped: T | null, fromTap = false) {
  const key = norm(sentence);
  const line = tapped && (fromTap || (key && norm(tapped.text).includes(key))) ? tapped : null;
  return {
    line,
    cardSentence: line && (line.source === "video" || line.keepWholeLine) ? line.text : sentence,
  };
}

/**
 * Line-break rules for subtitle words (kinsoku shori, 禁則処理).
 *
 * Subtitle lines are rows of separate word chips, so a wrap could leave "。"
 * or "、" alone at the start of a row, or strand an opening "「" at the end
 * of one. Closing punctuation rides on the word before it and opening
 * brackets on the word after, so they wrap together. The original token
 * index is kept: taps, selection and mining still address the real token.
 */

// Must not start a row
const CLOSING = /^[\s。、，．・：；？！」』）】〕〉》〙〗…‥〜～ー.,!?;:)\]}%％"'”’]+$/;
// Must not end a row
const OPENING = /^[\s「『（【〔〈《〘〖(\[{"'“‘]+$/;

export type KinsokuItem<T> = { item: T; index: number; leading: string; trailing: string };


export function withKinsoku<T>(items: T[], textOf: (t: T) => string): KinsokuItem<T>[] {
  const out: KinsokuItem<T>[] = [];
  let pendingLeading = "";
  items.forEach((item, index) => {
    const text = textOf(item) ?? "";
    if (out.length > 0 && !pendingLeading && CLOSING.test(text)) {
      out[out.length - 1].trailing += text.trim();
      return;
    }
    if (OPENING.test(text) && index < items.length - 1) {
      pendingLeading += text.trim();
      return;
    }
    out.push({ item, index, leading: pendingLeading, trailing: "" });
    pendingLeading = "";
  });
  // An opening bracket with no word after it stays visible on the last word
  if (pendingLeading && out.length > 0) out[out.length - 1].trailing += pendingLeading;
  return out;
}

/**
 * The speakable half of a grammar-point title.
 *
 * Titles carry scaffolding for readers - "Noun は～ (Noun wa〜)",
 * "です／だ (Copula…)" - none of which should be spoken.
 * This strips them down to the pattern itself so the card can be heard.
 * Kept in sync with scripts/curriculum/list-sentences.mts, which generates
 * the clips.
 */
export function speakablePattern(title: string): string | null {
  const native = title
    .replace(/\s*\[[^\]]*\]\s*/g, " ")
    .replace(/\s*[（(][^）)]*[）)]\s*$/, "")
    .replace(/[A-Za-z]+/g, " ")
    .replace(/[~〜～\-:：.→]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!native) return null;
  // A slash lists alternatives (です/だ) - the first one is enough to hear.
  const first = native.split("/")[0].trim();
  if (!first || !/[ぁ-んァ-ヶ一-龯]/.test(first)) return null;
  // "い-Adjective: Negative Polite Form" leaves a bare い - not a pattern.
  if (first.length === 1 && /-(Adjective|Verb|Noun)/i.test(title)) return null;
  return first;
}

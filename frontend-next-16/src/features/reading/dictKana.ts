/**
 * The dictionary form's reading for a segmented token - what a mined card or
 * a vocabulary row stores next to token.dict || token.text. A conjugated
 * token's own kana is the inflected reading (食べた -> たべた); the base
 * reading sits in conjText's 【】 ("Past of 食べる 【たべる】").
 */
import type { SegToken } from "@/utils/readingSegmentation";

const KANA_ONLY = /^[ぁ-ゖァ-ヺー]+$/;

export function dictKana(token: Pick<SegToken, "text" | "kana" | "dict" | "conjText">): string {
  if (token.dict && token.dict !== token.text) {
    const bracket = token.conjText?.match(/【([^】]+)】/);
    if (bracket) return bracket[1].trim();
    // A kana-only base (する, いる) is its own reading.
    if (KANA_ONLY.test(token.dict)) return token.dict;
  }
  return token.kana || "";
}

// Names the slip in a typed kana answer that is *almost* right - the four
// spelling mistakes learners make most (っ, long vowels, ゛゜, small ゃゅょ).
// A slip is still a wrong answer; this only says what to look at. Anything
// that is not exactly one of these comes back null - it never guesses.

export const toHira = (s: string) =>
  s.trim().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const SMALL: Record<string, string> = { ゃ: "や", ゅ: "ゆ", ょ: "よ", ぁ: "あ", ぃ: "い", ぅ: "う", ぇ: "え", ぉ: "お", ゎ: "わ" };

const ROWS: [string, string][] = [
  ["a", "あかさたなはまやらわがざだばぱぁゃゎ"],
  ["i", "いきしちにひみりぎじぢびぴぃ"],
  ["u", "うくすつぬふむゆるぐずづぶぷぅゅ"],
  ["e", "えけせてねへめれげぜでべぺぇ"],
  ["o", "おこそとのほもよろをごぞどぼぽぉょ"],
];
const VOWEL = new Map<string, string>();
for (const [v, chars] of ROWS) for (const c of chars) VOWEL.set(c, v);
const LONG_MARK: Record<string, string> = { a: "あ", i: "い", u: "う", e: "え", o: "お" };

/** Long vowels collapsed: ー and a vowel kana that only lengthens the one before (とう, ねえ, せい, おお). */
function collapseLong(s: string): string {
  let out = "";
  for (const c of s) {
    const prev = VOWEL.get(out.slice(-1));
    const lengthens =
      prev !== undefined &&
      (c === "ー" ||
        c === LONG_MARK[prev] ||
        (prev === "o" && c === "う") ||
        (prev === "e" && c === "い"));
    if (!lengthens) out += c;
  }
  return out;
}

const stripDakuten = (s: string) => s.normalize("NFD").replace(/[゙゚]/g, "").normalize("NFC");
const enlargeSmall = (s: string) => s.replace(/[ゃゅょぁぃぅぇぉゎ]/g, (c) => SMALL[c]);

export type KanaSlip = "small_tsu" | "long_vowel" | "dakuten" | "small_kana";

export const SLIP_MESSAGE: Record<KanaSlip, string> = {
  small_tsu: "Close - check the small っ (double consonant).",
  long_vowel: "Close - check the long vowel.",
  dakuten: "Close - check the ゛゜ marks (か / が, は / ぱ).",
  small_kana: "Close - check the small ゃ ゅ ょ.",
};

/** The single slip that separates `typed` from `answer`, or null. */
export function kanaSlip(typed: string, answer: string): KanaSlip | null {
  const t = toHira(typed);
  const a = toHira(answer);
  if (!t || t === a) return null;
  const tests: [KanaSlip, (s: string) => string][] = [
    ["small_tsu", (s) => s.replace(/っ/g, "")],
    ["long_vowel", collapseLong],
    ["dakuten", stripDakuten],
    ["small_kana", enlargeSmall],
  ];
  for (const [slip, fold] of tests) if (fold(t) === fold(a)) return slip;
  return null;
}

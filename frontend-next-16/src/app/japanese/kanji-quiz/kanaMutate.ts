// Kana-mutation distractors for 漢字読み questions - the classic JLPT traps:
// long/short vowels, dakuten/handakuten, sokuon, and youon swaps.

const O_ROW = "おこそとのほもよろごぞどぼぽょ";
const E_ROW = "えけせてねへめれげぜでべぺ";

const DAKUTEN_PAIRS: [string, string][] = [
  ["か", "が"], ["き", "ぎ"], ["く", "ぐ"], ["け", "げ"], ["こ", "ご"],
  ["さ", "ざ"], ["し", "じ"], ["す", "ず"], ["せ", "ぜ"], ["そ", "ぞ"],
  // ち/ぢ and つ/づ are left out: ぢ/づ almost never occur, so they read as obviously fake.
  ["た", "だ"], ["て", "で"], ["と", "ど"],
  ["は", "ば"], ["ひ", "び"], ["ふ", "ぶ"], ["へ", "べ"], ["ほ", "ぼ"],
  ["ば", "ぱ"], ["び", "ぴ"], ["ぶ", "ぷ"], ["べ", "ぺ"], ["ぼ", "ぽ"],
];
const DAKUTEN_MAP = new Map<string, string[]>();
for (const [a, b] of DAKUTEN_PAIRS) {
  DAKUTEN_MAP.set(a, [...(DAKUTEN_MAP.get(a) || []), b]);
  DAKUTEN_MAP.set(b, [...(DAKUTEN_MAP.get(b) || []), a]);
}

const YOUON = ["ゃ", "ゅ", "ょ"];

/** All single-trap variants of a hiragana reading. */
function mutations(reading: string): string[] {
  const chars = [...reading];
  const out = new Set<string>();

  chars.forEach((ch, i) => {
    // Long-vowel traps: drop an existing lengthener…
    if ((ch === "う" && i > 0 && O_ROW.includes(chars[i - 1])) ||
        (ch === "い" && i > 0 && E_ROW.includes(chars[i - 1]))) {
      out.add(chars.slice(0, i).join("") + chars.slice(i + 1).join(""));
    }
    // …or insert one after an o/e-row kana - never before ん/っ (おうんな).
    const nextCh = chars[i + 1];
    const canLengthen = nextCh !== "ん" && nextCh !== "っ";
    if (O_ROW.includes(ch) && nextCh !== "う" && canLengthen) {
      out.add(chars.slice(0, i + 1).join("") + "う" + chars.slice(i + 1).join(""));
    }
    if (E_ROW.includes(ch) && nextCh !== "い" && canLengthen) {
      out.add(chars.slice(0, i + 1).join("") + "い" + chars.slice(i + 1).join(""));
    }
    // Dakuten / handakuten toggles.
    for (const alt of DAKUTEN_MAP.get(ch) || []) {
      out.add(chars.slice(0, i).join("") + alt + chars.slice(i + 1).join(""));
    }
    // Sokuon: remove existing っ, or double the next consonant kana. Never
    // insert っ after ん - しんっぱい is phonotactically impossible and gives
    // the distractor away.
    if (ch === "っ") {
      out.add(chars.slice(0, i).join("") + chars.slice(i + 1).join(""));
    } else if (
      i > 0 &&
      chars[i - 1] !== "っ" &&
      chars[i - 1] !== "ん" &&
      "かきくけこさしすせそたちつてとぱぴぷぺぽ".includes(ch)
    ) {
      out.add(chars.slice(0, i).join("") + "っ" + chars.slice(i).join(""));
    }
    // Youon swaps: しゅ→しょ etc.
    if (YOUON.includes(ch)) {
      for (const alt of YOUON) {
        if (alt !== ch) {
          out.add(chars.slice(0, i).join("") + alt + chars.slice(i + 1).join(""));
        }
      }
    }
  });

  out.delete(reading);
  return [...out];
}

// Gojūon rows for the last-resort vowel-swap fallback (readings like やま or
// あい have zero single-trap mutations; swapping within a consonant row still
// yields plausible-looking distractors).
const GOJUON_ROWS = [
  "あいうえお", "かきくけこ", "がぎぐげご", "さしすせそ", "ざじずぜぞ",
  "たちつてと", "だぢづでど", "なにぬねの", "はひふへほ", "ばびぶべぼ",
  "ぱぴぷぺぽ", "まみむめも", "やゆよ", "らりるれろ",
];
const ROW_OF = new Map<string, string>();
for (const row of GOJUON_ROWS) for (const ch of row) ROW_OF.set(ch, row);

function vowelSwapMutations(reading: string): string[] {
  const chars = [...reading];
  const out = new Set<string>();
  chars.forEach((ch, i) => {
    const row = ROW_OF.get(ch);
    if (!row) return;
    for (const alt of row) {
      if (alt === ch) continue;
      out.add(chars.slice(0, i).join("") + alt + chars.slice(i + 1).join(""));
    }
  });
  out.delete(reading);
  return [...out];
}

const A_ROW = "あかさたなはまやらわがざだばぱゃ";

/**
 * A distractor a learner could not rule out on spelling alone: no ぢ/づ, no
 * vowel before ん/っ, no a-row + う (やうい) - unless the real reading has it.
 */
function plausible(c: string, correct: string): boolean {
  const has = (re: RegExp) => re.test(c) && !re.test(correct);
  if (has(/[ぢづ]/)) return false;
  if (has(/[うい][んっ]/)) return false;
  if (has(/っ[がぎぐげござじずぜぞだぢづでどばびぶべぼなにぬねのまみむめもやゆよらりるれろわん]/)) return false;
  if (has(new RegExp(`[${A_ROW}]う`))) return false;
  if (/^[んっー]|っ$/.test(c)) return false;
  return true;
}

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/**
 * Build `n` distinct kana distractors for `correct`. `preferred` variants
 * (e.g. sibling on'yomi substitutions) are used first, then single-trap
 * mutations, then double mutations if still short.
 */
export function readingDistractors(
  correct: string,
  preferred: string[],
  n: number
): string[] {
  const picked: string[] = [];
  const take = (cands: string[]) => {
    for (const c of cands) {
      if (picked.length >= n) return;
      if (c && c !== correct && !picked.includes(c) && plausible(c, correct)) picked.push(c);
    }
  };
  take(shuffle(preferred));
  const single = shuffle(mutations(correct));
  take(single);
  if (picked.length < n) {
    for (const base of single) {
      take(shuffle(mutations(base)));
      if (picked.length >= n) break;
    }
  }
  // Readings with no trap mutations at all (やま, あい): fall back to
  // same-row vowel swaps so the question can still be built.
  if (picked.length < n) {
    take(shuffle(vowelSwapMutations(correct)));
  }
  return picked;
}

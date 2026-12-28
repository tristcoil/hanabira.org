// Adjective data + conjugation for the Conjugation Dojo. Pure functions, no
// API calls. い-adjectives conjugate from their stem (高い → 高 + くない);
// な-adjectives take the copula (静か + じゃない); いい / かっこいい build every
// form except the plain and polite present from the old form よい.

import type { ConjugatedForm } from "./conjugation";

export type AdjType = "i" | "na";

export type AdjFormId =
  | "adj_nai"
  | "adj_ta"
  | "adj_nakatta"
  | "adj_desu"
  | "adj_masen"
  | "adj_deshita"
  | "adj_masen_deshita"
  | "adj_te"
  | "adj_adverb"
  | "adj_ba"
  | "adj_tara";

export interface Adjective {
  kanji: string;
  kana: string;
  meaning: string;
  type: AdjType;
  level: "N5" | "N4" | "N3";
  /** いい and its compounds: every form but です builds on よ (よくない). */
  ii?: boolean;
  /** Forms that sound wrong for this word (e.g. 有名に as a bare adverb). */
  skip?: AdjFormId[];
  /** Audio headword when it differs from `kanji`. */
  audioKey?: string;
}

export interface AdjFormMeta {
  id: AdjFormId;
  label: string;
  jp: string;
}

export const ADJ_FORMS: AdjFormMeta[] = [
  { id: "adj_nai", label: "Negative", jp: "〜くない・じゃない" },
  { id: "adj_ta", label: "Past", jp: "〜かった・だった" },
  { id: "adj_nakatta", label: "Past negative", jp: "〜くなかった・じゃなかった" },
  { id: "adj_desu", label: "Polite", jp: "〜です" },
  { id: "adj_masen", label: "Polite negative", jp: "〜くないです・ではありません" },
  { id: "adj_deshita", label: "Polite past", jp: "〜かったです・でした" },
  { id: "adj_masen_deshita", label: "Polite past negative", jp: "〜くなかったです・ではありませんでした" },
  { id: "adj_te", label: "Te-form", jp: "〜くて・で" },
  { id: "adj_adverb", label: "Adverb", jp: "〜く・に" },
  { id: "adj_ba", label: "Conditional (ba)", jp: "〜ければ・なら" },
  { id: "adj_tara", label: "Conditional (tara)", jp: "〜かったら・だったら" },
];

/** [ending, ...equally-correct alternative endings] per form. */
const I_END: Record<AdjFormId, string[]> = {
  adj_nai: ["くない"],
  adj_ta: ["かった"],
  adj_nakatta: ["くなかった"],
  adj_desu: ["いです"],
  adj_masen: ["くないです", "くありません"],
  adj_deshita: ["かったです"],
  adj_masen_deshita: ["くなかったです", "くありませんでした"],
  adj_te: ["くて"],
  adj_adverb: ["く"],
  adj_ba: ["ければ"],
  adj_tara: ["かったら"],
};

const NA_END: Record<AdjFormId, string[]> = {
  adj_nai: ["じゃない", "ではない"],
  adj_ta: ["だった"],
  adj_nakatta: ["じゃなかった", "ではなかった"],
  adj_desu: ["です"],
  adj_masen: ["ではありません", "じゃありません", "じゃないです", "ではないです"],
  adj_deshita: ["でした"],
  adj_masen_deshita: [
    "ではありませんでした",
    "じゃありませんでした",
    "じゃなかったです",
    "ではなかったです",
  ],
  adj_te: ["で"],
  adj_adverb: ["に"],
  adj_ba: ["なら", "ならば", "であれば"],
  adj_tara: ["だったら"],
};

/** The written stem and its reading, before the ending is attached. */
export function adjStem(a: Adjective, form: AdjFormId): { kanji: string; kana: string } {
  if (a.type === "na") return { kanji: a.kanji, kana: a.kana };
  // い-adjectives keep the whole word before です (高いです); I_END carries the い.
  if (a.ii) {
    // いい → よ, かっこいい → かっこよ. The plain-present polite keeps いい.
    if (form === "adj_desu") return { kanji: a.kanji.slice(0, -1), kana: a.kana.slice(0, -1) };
    return { kanji: a.kanji.slice(0, -2) + "よ", kana: a.kana.slice(0, -2) + "よ" };
  }
  return { kanji: a.kanji.slice(0, -1), kana: a.kana.slice(0, -1) };
}

export function adjEndings(a: Adjective, form: AdjFormId): string[] {
  return a.type === "na" ? NA_END[form] : I_END[form];
}

export function conjugateAdj(a: Adjective, form: AdjFormId): ConjugatedForm {
  const stem = adjStem(a, form);
  const [main, ...alts] = adjEndings(a, form);
  const out: ConjugatedForm = { kanji: stem.kanji + main, kana: stem.kana + main };
  if (alts.length > 0) {
    out.alt = alts.map((e) => ({ kanji: stem.kanji + e, kana: stem.kana + e }));
  }
  return out;
}

/**
 * The classic class mistake, run the other way round: an い-adjective given
 * the copula (高いでした, 高いじゃない), a な-adjective whose word happens to
 * end in い treated as an い-adjective (きれくない), and いい conjugated from
 * いい instead of よい (いくない). Null when no such slip is plausible.
 */
export function adjWrongPattern(a: Adjective, form: AdjFormId): ConjugatedForm | null {
  if (a.ii) {
    if (form === "adj_desu") return null;
    return conjugateAdj({ ...a, ii: false }, form);
  }
  if (a.type === "i") {
    if (form === "adj_desu") return null;
    // Copula on the dictionary form: 高いじゃない, 高いだった, 高いでした.
    return conjugateAdj({ ...a, type: "na" }, form);
  }
  if (a.kana.endsWith("い") && form !== "adj_desu") {
    return conjugateAdj({ ...a, type: "i", ii: false }, form);
  }
  return null;
}

export function adjTypeLabel(a: Adjective): string {
  if (a.ii) return "Irregular いい";
  return a.type === "i" ? "い-adjective" : "な-adjective";
}

export function adjTypeDescription(a: Adjective): string {
  if (a.ii)
    return "いい is the one irregular い-adjective: every form except いい / いいです is built from its older form よい - よくない, よかった, よければ.";
  if (a.type === "i")
    return "Ends in い. Drop the final い and add the ending: くない, かった, くて. Never put だ or でした on it - 高かったです, not 高いでした.";
  if (a.kana.endsWith("い"))
    return "A な-adjective that happens to end in い - the い is part of the word, so it takes the copula like any な-adjective: じゃない, だった, でした.";
  return "Takes the copula instead of changing its own ending: じゃない, だった, でした, and な before a noun.";
}

const I_HINT: Record<AdjFormId, string> = {
  adj_nai: "drop い, add くない",
  adj_ta: "drop い, add かった",
  adj_nakatta: "drop い, add くなかった",
  adj_desu: "keep the い, just add です",
  adj_masen: "drop い, add くないです (or くありません)",
  adj_deshita: "drop い, add かったです - never 〜いでした",
  adj_masen_deshita: "drop い, add くなかったです (or くありませんでした)",
  adj_te: "drop い, add くて",
  adj_adverb: "drop い, add く",
  adj_ba: "drop い, add ければ",
  adj_tara: "drop い, add かったら",
};

const NA_HINT: Record<AdjFormId, string> = {
  adj_nai: "add じゃない (or ではない)",
  adj_ta: "add だった",
  adj_nakatta: "add じゃなかった (or ではなかった)",
  adj_desu: "add です",
  adj_masen: "add ではありません (or じゃないです)",
  adj_deshita: "add でした",
  adj_masen_deshita: "add ではありませんでした (or じゃなかったです)",
  adj_te: "add で",
  adj_adverb: "add に",
  adj_ba: "add なら",
  adj_tara: "add だったら",
};

export function adjRuleHint(a: Adjective, form: AdjFormId): string {
  if (a.ii) {
    if (form === "adj_desu") return "Irregular いい - the polite present is simply いいです";
    return `Irregular いい - build it from よい: よい → ${I_HINT[form].replace("drop い", "drop い from よい")}`;
  }
  return `${adjTypeLabel(a)} - ${a.type === "i" ? I_HINT[form] : NA_HINT[form]}`;
}

/** First English gloss: "expensive; high" → "expensive". */
const baseAdj = (meaning: string) => meaning.split(";")[0].trim();

export function adjFormGloss(form: AdjFormId, meaning: string): string {
  const b = baseAdj(meaning);
  switch (form) {
    case "adj_nai":
      return `"not ${b}"`;
    case "adj_ta":
      return `"was ${b}"`;
    case "adj_nakatta":
      return `"wasn't ${b}"`;
    case "adj_desu":
      return `"is ${b}" (polite)`;
    case "adj_masen":
      return `"isn't ${b}" (polite)`;
    case "adj_deshita":
      return `"was ${b}" (polite)`;
    case "adj_masen_deshita":
      return `"wasn't ${b}" (polite)`;
    case "adj_te":
      return `"${b}, and..." - links to the next clause`;
    case "adj_adverb":
      return `Adverb - describes how something is done (like 早く "early", 静かに "quietly")`;
    case "adj_ba":
      return `"if it's ${b}, ..."`;
    case "adj_tara":
      return `"if/when it's ${b}, ..."`;
  }
}

// A bare な-adjective + に that native speakers would not say on its own
// (it needs なる / する after it) is skipped as an adverb question.
const NO_ADVERB: AdjFormId[] = ["adj_adverb"];

// ---------------------------------------------------------------------------
// Adjective data - JLPT N5-N3, the high-frequency core
// ---------------------------------------------------------------------------

export const ADJECTIVES: Adjective[] = [
  // N5 - い-adjectives
  { kanji: "大きい", kana: "おおきい", meaning: "big", type: "i", level: "N5" },
  { kanji: "小さい", kana: "ちいさい", meaning: "small", type: "i", level: "N5" },
  { kanji: "高い", kana: "たかい", meaning: "expensive; tall", type: "i", level: "N5" },
  { kanji: "安い", kana: "やすい", meaning: "cheap", type: "i", level: "N5" },
  { kanji: "新しい", kana: "あたらしい", meaning: "new", type: "i", level: "N5" },
  { kanji: "古い", kana: "ふるい", meaning: "old (things)", type: "i", level: "N5" },
  { kanji: "長い", kana: "ながい", meaning: "long", type: "i", level: "N5" },
  { kanji: "短い", kana: "みじかい", meaning: "short", type: "i", level: "N5" },
  { kanji: "暑い", kana: "あつい", meaning: "hot (weather)", type: "i", level: "N5" },
  { kanji: "寒い", kana: "さむい", meaning: "cold (weather)", type: "i", level: "N5" },
  { kanji: "冷たい", kana: "つめたい", meaning: "cold (to the touch)", type: "i", level: "N5" },
  { kanji: "暖かい", kana: "あたたかい", meaning: "warm", type: "i", level: "N5" },
  { kanji: "難しい", kana: "むずかしい", meaning: "difficult", type: "i", level: "N5" },
  { kanji: "面白い", kana: "おもしろい", meaning: "interesting; funny", type: "i", level: "N5" },
  { kanji: "楽しい", kana: "たのしい", meaning: "fun", type: "i", level: "N5" },
  { kanji: "忙しい", kana: "いそがしい", meaning: "busy", type: "i", level: "N5" },
  { kanji: "おいしい", kana: "おいしい", meaning: "delicious", type: "i", level: "N5", audioKey: "美味しい" },
  { kanji: "早い", kana: "はやい", meaning: "early", type: "i", level: "N5" },
  { kanji: "遅い", kana: "おそい", meaning: "late; slow", type: "i", level: "N5" },
  { kanji: "多い", kana: "おおい", meaning: "many", type: "i", level: "N5" },
  { kanji: "少ない", kana: "すくない", meaning: "few", type: "i", level: "N5" },
  { kanji: "近い", kana: "ちかい", meaning: "near", type: "i", level: "N5" },
  { kanji: "遠い", kana: "とおい", meaning: "far", type: "i", level: "N5" },
  { kanji: "明るい", kana: "あかるい", meaning: "bright", type: "i", level: "N5" },
  { kanji: "暗い", kana: "くらい", meaning: "dark", type: "i", level: "N5" },
  { kanji: "強い", kana: "つよい", meaning: "strong", type: "i", level: "N5" },
  { kanji: "重い", kana: "おもい", meaning: "heavy", type: "i", level: "N5" },
  { kanji: "軽い", kana: "かるい", meaning: "light (weight)", type: "i", level: "N5" },
  { kanji: "広い", kana: "ひろい", meaning: "spacious; wide", type: "i", level: "N5" },
  { kanji: "狭い", kana: "せまい", meaning: "cramped; narrow", type: "i", level: "N5" },
  { kanji: "若い", kana: "わかい", meaning: "young", type: "i", level: "N5" },
  { kanji: "悪い", kana: "わるい", meaning: "bad", type: "i", level: "N5" },
  { kanji: "危ない", kana: "あぶない", meaning: "dangerous", type: "i", level: "N5" },
  { kanji: "かわいい", kana: "かわいい", meaning: "cute", type: "i", level: "N5", audioKey: "可愛い" },
  { kanji: "つまらない", kana: "つまらない", meaning: "boring", type: "i", level: "N5" },
  { kanji: "いい", kana: "いい", meaning: "good", type: "i", level: "N5", ii: true },
  // N5 - な-adjectives
  { kanji: "静か", kana: "しずか", meaning: "quiet", type: "na", level: "N5" },
  { kanji: "有名", kana: "ゆうめい", meaning: "famous", type: "na", level: "N5", skip: NO_ADVERB },
  { kanji: "元気", kana: "げんき", meaning: "healthy; energetic", type: "na", level: "N5" },
  { kanji: "好き", kana: "すき", meaning: "liked; favourite", type: "na", level: "N5" },
  { kanji: "嫌い", kana: "きらい", meaning: "disliked", type: "na", level: "N5", skip: NO_ADVERB },
  { kanji: "きれい", kana: "きれい", meaning: "pretty; clean", type: "na", level: "N5", audioKey: "綺麗" },
  { kanji: "上手", kana: "じょうず", meaning: "skilful; good at", type: "na", level: "N5" },
  // 下手に means "carelessly", not "unskilfully" - not drilled as an adverb.
  { kanji: "下手", kana: "へた", meaning: "unskilful; bad at", type: "na", level: "N5", skip: NO_ADVERB },
  { kanji: "便利", kana: "べんり", meaning: "convenient", type: "na", level: "N5", skip: NO_ADVERB },
  { kanji: "暇", kana: "ひま", meaning: "free (not busy)", type: "na", level: "N5", skip: NO_ADVERB },
  { kanji: "大丈夫", kana: "だいじょうぶ", meaning: "all right; OK", type: "na", level: "N5", skip: NO_ADVERB },
  { kanji: "大切", kana: "たいせつ", meaning: "important; precious", type: "na", level: "N5" },
  { kanji: "賑やか", kana: "にぎやか", meaning: "lively", type: "na", level: "N5" },
  // N4 - い-adjectives
  { kanji: "優しい", kana: "やさしい", meaning: "kind; gentle", type: "i", level: "N4" },
  { kanji: "嬉しい", kana: "うれしい", meaning: "happy; glad", type: "i", level: "N4" },
  { kanji: "寂しい", kana: "さびしい", meaning: "lonely", type: "i", level: "N4" },
  { kanji: "悲しい", kana: "かなしい", meaning: "sad", type: "i", level: "N4" },
  { kanji: "恥ずかしい", kana: "はずかしい", meaning: "embarrassing; shy", type: "i", level: "N4" },
  { kanji: "珍しい", kana: "めずらしい", meaning: "rare; unusual", type: "i", level: "N4" },
  { kanji: "正しい", kana: "ただしい", meaning: "correct", type: "i", level: "N4" },
  { kanji: "美しい", kana: "うつくしい", meaning: "beautiful", type: "i", level: "N4" },
  { kanji: "怖い", kana: "こわい", meaning: "scary", type: "i", level: "N4" },
  { kanji: "眠い", kana: "ねむい", meaning: "sleepy", type: "i", level: "N4" },
  { kanji: "厳しい", kana: "きびしい", meaning: "strict", type: "i", level: "N4" },
  { kanji: "深い", kana: "ふかい", meaning: "deep", type: "i", level: "N4" },
  { kanji: "柔らかい", kana: "やわらかい", meaning: "soft", type: "i", level: "N4" },
  { kanji: "かっこいい", kana: "かっこいい", meaning: "cool; good-looking", type: "i", level: "N4", ii: true },
  // N4 - な-adjectives
  { kanji: "簡単", kana: "かんたん", meaning: "easy; simple", type: "na", level: "N4" },
  { kanji: "親切", kana: "しんせつ", meaning: "kind", type: "na", level: "N4" },
  { kanji: "大事", kana: "だいじ", meaning: "important", type: "na", level: "N4" },
  { kanji: "特別", kana: "とくべつ", meaning: "special", type: "na", level: "N4" },
  { kanji: "安全", kana: "あんぜん", meaning: "safe", type: "na", level: "N4" },
  { kanji: "自由", kana: "じゆう", meaning: "free (unrestricted)", type: "na", level: "N4" },
  { kanji: "残念", kana: "ざんねん", meaning: "regrettable; a pity", type: "na", level: "N4", skip: NO_ADVERB },
  { kanji: "丁寧", kana: "ていねい", meaning: "polite; careful", type: "na", level: "N4" },
  { kanji: "熱心", kana: "ねっしん", meaning: "eager; enthusiastic", type: "na", level: "N4" },
  { kanji: "真面目", kana: "まじめ", meaning: "serious; diligent", type: "na", level: "N4" },
  { kanji: "無理", kana: "むり", meaning: "impossible; unreasonable", type: "na", level: "N4" },
  // N3 - い-adjectives
  { kanji: "詳しい", kana: "くわしい", meaning: "detailed", type: "i", level: "N3" },
  { kanji: "激しい", kana: "はげしい", meaning: "intense; violent", type: "i", level: "N3" },
  { kanji: "懐かしい", kana: "なつかしい", meaning: "nostalgic", type: "i", level: "N3" },
  { kanji: "怪しい", kana: "あやしい", meaning: "suspicious", type: "i", level: "N3" },
  { kanji: "苦しい", kana: "くるしい", meaning: "painful; hard to bear", type: "i", level: "N3" },
  { kanji: "親しい", kana: "したしい", meaning: "close (friends)", type: "i", level: "N3" },
  { kanji: "鋭い", kana: "するどい", meaning: "sharp", type: "i", level: "N3" },
  // N3 - な-adjectives
  { kanji: "複雑", kana: "ふくざつ", meaning: "complicated", type: "na", level: "N3" },
  { kanji: "正直", kana: "しょうじき", meaning: "honest", type: "na", level: "N3" },
  { kanji: "急", kana: "きゅう", meaning: "sudden", type: "na", level: "N3" },
  { kanji: "確か", kana: "たしか", meaning: "certain; sure", type: "na", level: "N3" },
  { kanji: "不安", kana: "ふあん", meaning: "anxious; uneasy", type: "na", level: "N3", skip: NO_ADVERB },
  { kanji: "素直", kana: "すなお", meaning: "honest; obedient", type: "na", level: "N3" },
  { kanji: "豊か", kana: "ゆたか", meaning: "rich; abundant", type: "na", level: "N3" },
  { kanji: "適当", kana: "てきとう", meaning: "suitable; half-hearted", type: "na", level: "N3" },
  { kanji: "重要", kana: "じゅうよう", meaning: "important", type: "na", level: "N3", skip: NO_ADVERB },
  { kanji: "意外", kana: "いがい", meaning: "unexpected", type: "na", level: "N3" },
];

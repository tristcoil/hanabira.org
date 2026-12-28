// The verb wheels: two conjugation patterns laid out so the rule is visible.
//
//   te-form wheel - the nine godan endings in te-form-song order; the ending
//                   alone decides the sound (う・つ・る → って, む・ぶ・ぬ → んで,
//                   く → いて, ぐ → いで, す → して), and た follows the same way.
//   vowel wheel   - あ い う え お; a godan verb walks down its kana row
//                   (書かない 書きます 書く 書けば 書こう), an ichidan verb never moves.
//
// Every form comes from the conjugation-practice engine (conjugate()), so the
// wheel and the drill can never disagree. Tested in wheel.test.ts.

import { GODAN, VERBS, conjugate, type FormId, type Verb } from "@/app/japanese/conjugation-practice/conjugation";


export interface TeGroup {
  /** the sound the ending turns into */
  te: string;
  ta: string;
  endings: string[];
}

/** Grouped and ordered the way the te-form song teaches it. */
export const TE_GROUPS: TeGroup[] = [
  { te: "って", ta: "った", endings: ["う", "つ", "る"] },
  { te: "んで", ta: "んだ", endings: ["む", "ぶ", "ぬ"] },
  { te: "いて", ta: "いた", endings: ["く"] },
  { te: "いで", ta: "いだ", endings: ["ぐ"] },
  { te: "して", ta: "した", endings: ["す"] },
];

export const TE_ENDINGS = TE_GROUPS.flatMap((g, gi) => g.endings.map((e) => ({ ending: e, group: gi })));

const byLevelThenList = (a: Verb, b: Verb) => a.level.localeCompare(b.level, undefined, { numeric: true }) * -1;

/** Up to `n` everyday godan verbs with this ending, N5 first, exceptions left
 *  out. With `prefer`, the verbs it picks (the learner's own) come first. */
export function examplesFor(ending: string, n = 3, prefer?: (v: Verb) => boolean): Verb[] {
  const all = VERBS.filter((v) => v.type === "godan" && v.kana.endsWith(ending) && !v.except).sort(byLevelThenList);
  const ranked = prefer ? [...all.filter(prefer), ...all.filter((v) => !prefer(v))] : all;
  return ranked.slice(0, n);
}

export const IKU = VERBS.find((v) => v.kanji === "行く")!;

/** The verbs that live off the wheel, for the hub. */
export const OFF_WHEEL: { verb: Verb; why: string }[] = [
  { verb: VERBS.find((v) => v.kanji === "食べる")!, why: "ichidan: drop る, add て" },
  { verb: VERBS.find((v) => v.kanji === "見る")!, why: "ichidan: drop る, add て" },
  { verb: VERBS.find((v) => v.kanji === "する")!, why: "irregular: する becomes して" },
  { verb: VERBS.find((v) => v.kanji === "来る")!, why: "irregular: 来る becomes 来て (きて)" },
  { verb: IKU, why: "the one く exception: 行って, never 行いて" },
];

// ---- Vowel wheel -------------------------------------------------------------

export type Vowel = "a" | "i" | "u" | "e" | "o";
export const VOWELS: { v: Vowel; kana: string }[] = [
  { v: "a", kana: "あ" },
  { v: "i", kana: "い" },
  { v: "u", kana: "う" },
  { v: "e", kana: "え" },
  { v: "o", kana: "お" },
];

/** What attaches on each row, in the order the detail lists them. The first
 *  form of each row is the one shown on the wheel. */
export const ROW_FORMS: Record<Vowel, { form: FormId | "dict"; label: string }[]> = {
  a: [
    { form: "nai", label: "not" },
    { form: "passive", label: "is done" },
    { form: "causative", label: "make or let" },
  ],
  i: [
    { form: "masu", label: "polite" },
    { form: "tai", label: "want to" },
  ],
  u: [{ form: "dict", label: "dictionary form" }],
  e: [
    { form: "ba", label: "if" },
    { form: "potential", label: "can" },
    { form: "imperative", label: "do it!" },
  ],
  o: [{ form: "volitional", label: "let's" }],
};

/** The picker, godan first: one verb per row of the kana table, then the two
 *  ichidan verbs that show the contrast (and the る trap). */
export const VOWEL_VERBS: Verb[] = ["書く", "話す", "待つ", "死ぬ", "遊ぶ", "飲む", "帰る", "買う", "泳ぐ", "食べる", "見る"].map(
  (k) => VERBS.find((v) => v.kanji === k)!
);

export function formOf(v: Verb, form: FormId | "dict") {
  return form === "dict" ? { kanji: v.kanji, kana: v.kana } : conjugate(v, form);
}

/** The kana that sits on the given row for this verb: か き く け こ for 書く,
 *  わ (not あ) for 買う, and the unmoving stem kana (べ) for 食べる. */
export function rowKana(v: Verb, vowel: Vowel): string {
  if (v.type !== "godan") return v.kana.slice(-2, -1);
  const row = GODAN[v.kana.slice(-1)];
  return vowel === "u" ? v.kana.slice(-1) : vowel === "o" ? row.o[0] : row[vowel];
}

/** Choices for the vowel test: the same stem on each row of its kana line.
 *  For う-verbs the あ-row guess is あ itself - 買あない is the classic slip,
 *  and the answer is 買わない. */
export function rowVariants(v: Verb, vowel: Vowel): { kanji: string; kana: string; right: boolean }[] {
  const right = formOf(v, ROW_FORMS[vowel][0].form);
  if (v.type !== "godan") return [{ ...right, right: true }];
  const stemKana = v.kana.slice(0, -1);
  const stemKanji = v.kanji.slice(0, -1);
  const suffix = right.kana.slice(stemKana.length + rowKana(v, vowel).length);
  return VOWELS.map(({ v: vw }) => {
    if (vw === vowel) return { ...right, right: true };
    const k = v.kana.endsWith("う") && vw === "u" && vowel === "a" ? "あ" : rowKana(v, vw);
    return { kanji: stemKanji + k + suffix, kana: stemKana + k + suffix, right: false };
  });
}

export const AUDIO_DIR = "/audio/japanese/verbs";
/** Clips are keyed by the kana they say - one file per spoken form. */
export const clipFor = (kana: string) => `${AUDIO_DIR}/${kana}.mp3`;

// ---- The te-form family ------------------------------------------------------

/** Four forms ride the same wheel: たら and たり are built on た. */
export type TeFamily = "te" | "ta" | "tara" | "tari";
export const TE_FAMILY: { id: TeFamily; jp: string; en: string }[] = [
  { id: "te", jp: "て", en: "te-form" },
  { id: "ta", jp: "た", en: "past" },
  { id: "tara", jp: "たら", en: "if, when" },
  { id: "tari", jp: "たり", en: "things like" },
];

export function groupSound(g: TeGroup, f: TeFamily): string {
  return f === "te" ? g.te : f === "ta" ? g.ta : f === "tara" ? `${g.ta}ら` : `${g.ta}り`;
}

export function teFamilyForm(v: Verb, f: TeFamily) {
  if (f === "te" || f === "ta" || f === "tara") return conjugate(v, f);
  const ta = conjugate(v, "ta");
  return { kanji: `${ta.kanji}り`, kana: `${ta.kana}り` };
}

/** What the te-form is for: five everyday patterns built on it. `speak` is
 *  what the audio says - the particle は is pronounced わ. */
export const TE_USES: { suffix: string; speak?: string; en: string }[] = [
  { suffix: "ください", en: "please ..." },
  { suffix: "います", en: "is ...ing, has ...ed" },
  { suffix: "もいいですか", en: "may I ...?" },
  { suffix: "はいけません", speak: "わいけません", en: "must not ..." },
  { suffix: "から", en: "after ...ing" },
];

export function teUse(v: Verb, i: number) {
  const te = conjugate(v, "te");
  const u = TE_USES[i];
  return { kanji: te.kanji + u.suffix, kana: te.kana + u.suffix, speak: te.kana + (u.speak ?? u.suffix) };
}

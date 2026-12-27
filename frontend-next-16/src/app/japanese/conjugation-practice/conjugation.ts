// Verb data + conjugation engine for the conjugation practice game.
// Pure functions, no API calls - everything runs client-side.

export type VerbType = "godan" | "ichidan" | "suru" | "kuru";

export type FormId =
  | "masu"
  | "masu_nai"
  | "masu_ta"
  | "masu_nakatta"
  | "nai"
  | "ta"
  | "nakatta"
  | "te"
  | "te_nai"
  | "tai"
  | "tai_nai"
  | "volitional"
  | "ba"
  | "tara"
  | "potential"
  | "passive"
  | "causative"
  | "causative_passive"
  | "imperative";

/** Forms computed directly per verb type (everything else derives from these). */
type BaseFormId =
  | "masu"
  | "nai"
  | "ta"
  | "nakatta"
  | "te"
  | "tai"
  | "potential"
  | "volitional"
  | "ba"
  | "passive"
  | "causative"
  | "imperative";

export interface ConjugatedForm {
  kanji: string;
  kana: string;
  /** Equally-correct alternative answers (e.g. contracted 〜される). */
  alt?: ConjugatedForm[];
}

export interface Verb {
  kanji: string;
  kana: string;
  meaning: string;
  type: VerbType;
  level: "N5" | "N4" | "N3";
  /** irregular overrides, e.g. 行く te-form */
  except?: Partial<Record<FormId, ConjugatedForm>>;
  /** forms that don't make sense for this verb (e.g. ある volitional) */
  skip?: FormId[];
  /**
   * Override for looking up pre-recorded pronunciation audio, for verbs whose displayed
   * (kana-only, learner-friendly) spelling doesn't match the dictionary's indexed headword
   * - e.g. we show くださる but the audio is filed under 下さる. Only needed when that
   * differs from `kanji`; suru-compounds are handled automatically in audioKeyFor.
   */
  audioKey?: string;
}

export interface FormMeta {
  id: FormId;
  label: string;
  jp: string;
  group: "basics" | "intermediate" | "advanced";
}

export const FORMS: FormMeta[] = [
  { id: "masu", label: "Polite", jp: "〜ます", group: "basics" },
  { id: "masu_nai", label: "Polite negative", jp: "〜ません", group: "basics" },
  { id: "masu_ta", label: "Polite past", jp: "〜ました", group: "basics" },
  { id: "masu_nakatta", label: "Polite past negative", jp: "〜ませんでした", group: "basics" },
  { id: "nai", label: "Negative", jp: "〜ない", group: "basics" },
  { id: "ta", label: "Past", jp: "〜た", group: "basics" },
  { id: "nakatta", label: "Past negative", jp: "〜なかった", group: "basics" },
  { id: "te", label: "Te-form", jp: "〜て", group: "basics" },
  { id: "te_nai", label: "Te-form negative", jp: "〜なくて", group: "basics" },
  { id: "tai", label: "Want to", jp: "〜たい", group: "intermediate" },
  { id: "tai_nai", label: "Don't want to", jp: "〜たくない", group: "intermediate" },
  { id: "volitional", label: "Volitional", jp: "〜(よ)う", group: "intermediate" },
  { id: "ba", label: "Conditional (ba)", jp: "〜ば", group: "intermediate" },
  { id: "tara", label: "Conditional (tara)", jp: "〜たら", group: "intermediate" },
  { id: "potential", label: "Potential", jp: "〜(ら)れる", group: "advanced" },
  { id: "passive", label: "Passive", jp: "〜(ら)れる", group: "advanced" },
  { id: "causative", label: "Causative", jp: "〜(さ)せる", group: "advanced" },
  { id: "causative_passive", label: "Causative-passive", jp: "〜(さ)せられる", group: "advanced" },
  { id: "imperative", label: "Imperative", jp: "〜ろ/え", group: "advanced" },
];

// Godan sound-change rows keyed by the verb's final kana.
export const GODAN: Record<
  string,
  { i: string; a: string; e: string; o: string; te: string; ta: string }
> = {
  う: { i: "い", a: "わ", e: "え", o: "おう", te: "って", ta: "った" },
  く: { i: "き", a: "か", e: "け", o: "こう", te: "いて", ta: "いた" },
  ぐ: { i: "ぎ", a: "が", e: "げ", o: "ごう", te: "いで", ta: "いだ" },
  す: { i: "し", a: "さ", e: "せ", o: "そう", te: "して", ta: "した" },
  つ: { i: "ち", a: "た", e: "て", o: "とう", te: "って", ta: "った" },
  ぬ: { i: "に", a: "な", e: "ね", o: "のう", te: "んで", ta: "んだ" },
  ぶ: { i: "び", a: "ば", e: "べ", o: "ぼう", te: "んで", ta: "んだ" },
  む: { i: "み", a: "ま", e: "め", o: "もう", te: "んで", ta: "んだ" },
  る: { i: "り", a: "ら", e: "れ", o: "ろう", te: "って", ta: "った" },
};

const ICHIDAN_END: Record<BaseFormId, string> = {
  masu: "ます",
  nai: "ない",
  ta: "た",
  nakatta: "なかった",
  te: "て",
  tai: "たい",
  potential: "られる",
  volitional: "よう",
  ba: "れば",
  passive: "られる",
  causative: "させる",
  imperative: "ろ",
};

const SURU_END: Record<BaseFormId, string> = {
  masu: "します",
  nai: "しない",
  ta: "した",
  nakatta: "しなかった",
  te: "して",
  tai: "したい",
  potential: "できる",
  volitional: "しよう",
  ba: "すれば",
  passive: "される",
  causative: "させる",
  imperative: "しろ",
};

const KURU: Record<BaseFormId, ConjugatedForm> = {
  masu: { kanji: "来ます", kana: "きます" },
  nai: { kanji: "来ない", kana: "こない" },
  ta: { kanji: "来た", kana: "きた" },
  nakatta: { kanji: "来なかった", kana: "こなかった" },
  te: { kanji: "来て", kana: "きて" },
  tai: { kanji: "来たい", kana: "きたい" },
  potential: { kanji: "来られる", kana: "こられる" },
  volitional: { kanji: "来よう", kana: "こよう" },
  ba: { kanji: "来れば", kana: "くれば" },
  passive: { kanji: "来られる", kana: "こられる" },
  causative: { kanji: "来させる", kana: "こさせる" },
  imperative: { kanji: "来い", kana: "こい" },
};

function godanEnding(lastKana: string, form: BaseFormId): string {
  // A typo'd verb entry must not white-screen the page (no error boundary);
  // fall back to the う row and log loudly instead.
  let row = GODAN[lastKana];
  if (!row) {
    console.error(`conjugation: not a godan ending kana: ${lastKana}`);
    row = GODAN["う"];
  }
  switch (form) {
    case "masu":
      return row.i + "ます";
    case "nai":
      return row.a + "ない";
    case "ta":
      return row.ta;
    case "nakatta":
      return row.a + "なかった";
    case "te":
      return row.te;
    case "tai":
      return row.i + "たい";
    case "potential":
      return row.e + "る";
    case "volitional":
      return row.o;
    case "ba":
      return row.e + "ば";
    case "passive":
      return row.a + "れる";
    case "causative":
      return row.a + "せる";
    case "imperative":
      return row.e;
  }
}

function conjugateBase(v: Verb, form: BaseFormId): ConjugatedForm {
  switch (v.type) {
    case "suru": {
      const end = SURU_END[form];
      return { kanji: v.kanji.slice(0, -2) + end, kana: v.kana.slice(0, -2) + end };
    }
    case "kuru":
      return KURU[form];
    case "ichidan": {
      const end = ICHIDAN_END[form];
      return { kanji: v.kanji.slice(0, -1) + end, kana: v.kana.slice(0, -1) + end };
    }
    case "godan": {
      const last = v.kana.slice(-1);
      const end = godanEnding(last, form);
      return { kanji: v.kanji.slice(0, -1) + end, kana: v.kana.slice(0, -1) + end };
    }
  }
}

export function conjugate(v: Verb, form: FormId): ConjugatedForm {
  if (v.except?.[form]) return v.except[form]!;

  // Derived forms build on top of an already-computed (and possibly irregular) base form,
  // so exceptions like 行く's て/た or the honorific ます-stems propagate automatically.
  switch (form) {
    case "masu_nai": {
      const m = conjugate(v, "masu");
      return { kanji: m.kanji.slice(0, -2) + "ません", kana: m.kana.slice(0, -2) + "ません" };
    }
    case "masu_ta": {
      const m = conjugate(v, "masu");
      return { kanji: m.kanji.slice(0, -2) + "ました", kana: m.kana.slice(0, -2) + "ました" };
    }
    case "masu_nakatta": {
      const m = conjugate(v, "masu");
      return {
        kanji: m.kanji.slice(0, -2) + "ませんでした",
        kana: m.kana.slice(0, -2) + "ませんでした",
      };
    }
    case "te_nai": {
      const n = conjugate(v, "nai");
      return { kanji: n.kanji.slice(0, -1) + "くて", kana: n.kana.slice(0, -1) + "くて" };
    }
    case "tai_nai": {
      const t = conjugate(v, "tai");
      return { kanji: t.kanji.slice(0, -1) + "くない", kana: t.kana.slice(0, -1) + "くない" };
    }
    case "tara": {
      const t = conjugate(v, "ta");
      return { kanji: t.kanji + "ら", kana: t.kana + "ら" };
    }
    case "causative_passive": {
      const c = conjugate(v, "causative");
      const full = {
        kanji: c.kanji.slice(0, -1) + "られる",
        kana: c.kana.slice(0, -1) + "られる",
      };
      // Non-す godan verbs also contract 〜せられる → 〜される (書かされる) -
      // the dominant spoken form, accepted as an equally-correct answer.
      if (v.type === "godan" && !v.kana.endsWith("す") && c.kana.endsWith("せる")) {
        return {
          ...full,
          alt: [
            {
              kanji: c.kanji.slice(0, -2) + "される",
              kana: c.kana.slice(0, -2) + "される",
            },
          ],
        };
      }
      return full;
    }
  }

  return conjugateBase(v, form);
}

/**
 * The classic learner mistake: conjugating a godan る-verb as ichidan
 * (帰る → ×帰ます) or an ichidan verb as godan (食べる → ×食べります).
 * Returns null when no plausible wrong pattern exists. Reuses conjugate()
 * on a type-swapped copy of the verb so every derived form gets a matching
 * wrong-pattern distractor for free.
 */
export function wrongPattern(v: Verb, form: FormId): ConjugatedForm | null {
  if (v.type === "godan" && v.kana.endsWith("る")) {
    return conjugate({ ...v, type: "ichidan", except: undefined }, form);
  }
  if (v.type === "ichidan") {
    return conjugate({ ...v, type: "godan", except: undefined }, form);
  }
  return null;
}

/**
 * Splits a kanji form and its kana reading into [kanjiBase, readingBase, sharedOkurigana]
 * for <ruby> furigana rendering, e.g. 食べる/たべる → ["食", "た", "べる"].
 */
export function furiganaSplit(kanji: string, kana: string): [string, string, string] {
  let s = 0;
  while (
    s < kanji.length &&
    s < kana.length &&
    kanji[kanji.length - 1 - s] === kana[kana.length - 1 - s]
  ) {
    s++;
  }
  return [
    kanji.slice(0, kanji.length - s),
    kana.slice(0, kana.length - s),
    kanji.slice(kanji.length - s),
  ];
}

const TYPE_LABEL: Record<VerbType, string> = {
  godan: "Godan (u-verb)",
  ichidan: "Ichidan (ru-verb)",
  suru: "Irregular する",
  kuru: "Irregular 来る",
};

export function verbTypeLabel(t: VerbType): string {
  return TYPE_LABEL[t];
}

/**
 * The word to send to the pronunciation-audio API for this verb's dictionary form.
 * The Jitendex-backed audio library indexes する-compounds by their noun alone
 * (勉強する → 勉強), and files a handful of kana-only verbs under a rarer kanji
 * spelling (くださる → 下さる) - both handled here so callers can just pass the verb.
 */
export function audioKeyFor(v: Verb): string {
  if (v.audioKey) return v.audioKey;
  if (v.type === "suru" && v.kanji !== "する") return v.kanji.slice(0, -2);
  return v.kanji;
}

const TYPE_DESCRIPTION: Record<VerbType, string> = {
  godan:
    "Endings change along the vowel rows (う→い/わ/え/お) before adding the suffix. Beware: some verbs ending in ~iru / ~eru are godan too.",
  ichidan:
    "The easy group: always ends in ~iru or ~eru. Just drop る and attach the ending - no sound changes.",
  suru:
    "One of only two truly irregular verbs. The する part shifts to し / さ / せ depending on the form - and the potential is the separate word できる.",
  kuru:
    "One of only two truly irregular verbs. The reading itself changes: く → き / こ across the forms.",
};

export function verbTypeDescription(t: VerbType): string {
  return TYPE_DESCRIPTION[t];
}

const GODAN_HINTS: Record<BaseFormId, string> = {
  masu: "shift the final -u to the -i row, add ます (く→き, む→み, る→り…)",
  nai: "shift the final -u to the -a row, add ない (う→わ!, く→か, る→ら…)",
  ta: "same sound change as the te-form, but with た/だ (く→いた, む→んだ, る→った…)",
  nakatta: "shift to the -a row, add なかった (う→わ!, く→か, る→ら…)",
  te: "く→いて, ぐ→いで, す→して, う・つ・る→って, ぬ・ぶ・む→んで",
  tai: "shift the final -u to the -i row, add たい (く→き, む→み…)",
  potential: "shift the final -u to the -e row, add る (く→け, む→め, る→れ…)",
  volitional: "shift the final -u to the -o row, add う (く→こう, む→もう…)",
  ba: "shift the final -u to the -e row, add ば (く→け, む→め…)",
  passive: "shift to the -a row, add れる (う→わ!, く→か…)",
  causative: "shift to the -a row, add せる (う→わ!, く→か…)",
  imperative: "shift the final -u to the -e row, nothing else added (く→け, む→め, る→れ…)",
};

const ICHIDAN_HINTS: Record<BaseFormId, string> = {
  masu: "drop る, add ます",
  nai: "drop る, add ない",
  ta: "drop る, add た",
  nakatta: "drop る, add なかった",
  te: "drop る, add て",
  tai: "drop る, add たい",
  potential: "drop る, add られる",
  volitional: "drop る, add よう",
  ba: "drop る, add れば",
  passive: "drop る, add られる",
  causative: "drop る, add させる",
  imperative: "drop る, add ろ",
};

const DERIVED_HINTS: Record<
  "masu_nai" | "masu_ta" | "masu_nakatta" | "te_nai" | "tai_nai" | "tara" | "causative_passive",
  string
> = {
  masu_nai: "Same trick for every verb: take the ます-form and swap ます → ません",
  masu_ta: "Same trick for every verb: take the ます-form and swap ます → ました",
  masu_nakatta: "Same trick for every verb: take the ます-form and swap ます → ませんでした",
  te_nai: "Same trick for every verb: take the ない-form and swap the final い → くて",
  tai_nai: "Same trick for every verb: take the たい-form and swap the final い → くない",
  tara: "Same trick for every verb: take the plain past (た-form) and add ら",
  causative_passive: "Same trick for every verb: take the causative-form and swap せる → せられる",
};

// Irregular hints describe the change without printing the finished answer.
const SURU_STEM_HINT: Record<BaseFormId, string> = {
  masu: "the する part becomes し-, then add ます",
  nai: "the する part becomes し-, then add ない",
  ta: "the する part becomes し-, then add the past ending",
  nakatta: "the する part becomes し-, then add なかった",
  te: "the する part becomes し-, then add the te ending",
  tai: "the する part becomes し-, then add たい",
  potential: '"can do" is a different verb, not a form of する',
  volitional: "the する part becomes し-, then add the ichidan-style volitional ending",
  ba: "the する part becomes すれ-, then add ば",
  passive: "the する part becomes さ-, then add れる",
  causative: "the する part becomes さ-, then add せる",
  imperative: "the する part becomes し-, then add the ichidan-style command ending",
};

const KURU_READING: Record<BaseFormId, string> = {
  masu: "き", nai: "こ", ta: "き", nakatta: "こ", te: "き", tai: "き",
  potential: "こ", volitional: "こ", ba: "く", passive: "こ", causative: "こ", imperative: "こ",
};

export function ruleHint(v: Verb, form: FormId): string {
  if (form in DERIVED_HINTS) return DERIVED_HINTS[form as keyof typeof DERIVED_HINTS];
  if (v.type === "suru")
    return `${TYPE_LABEL.suru} - irregular: ${SURU_STEM_HINT[form as BaseFormId]}`;
  if (v.type === "kuru")
    return form === "imperative"
      ? `${TYPE_LABEL.kuru} - irregular: 来 is read こ here, with a one-off command ending (not ろ)`
      : `${TYPE_LABEL.kuru} - irregular: 来 is read ${KURU_READING[form as BaseFormId]} here, then add the ichidan-style ending`;
  if (v.except?.[form])
    return `${TYPE_LABEL[v.type]} - exception! This verb is irregular in this form.`;
  const hint = v.type === "godan" ? GODAN_HINTS[form as BaseFormId] : ICHIDAN_HINTS[form as BaseFormId];
  return `${TYPE_LABEL[v.type]} - ${hint}`;
}

/** First English translation, stripped of a leading "to " - "to eat; to have a meal" → "eat". */
export function baseVerb(meaning: string): string {
  // Parentheticals go first - "(to me; honorific)" holds a ";" of its own, and
  // annotations like "(godan trap - looks ichidan!)" are for the type badge.
  return meaning
    .replace(/\s*\([^)]*\)/g, "")
    .split(";")[0]
    .trim()
    .replace(/^to\s+/i, "");
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * A plain-English gloss of what the target form means, so a learner who doesn't
 * know grammar terminology ("volitional past negative"?) still knows exactly what
 * to produce. Only composes with the verb's own meaning where that's always safe
 * (modal constructions take the bare infinitive in English regardless of the verb's
 * own irregularity); forms that need real tense/aspect inflection get a fixed,
 * grammar-neutral example instead of guessing at irregular English conjugation.
 */
export function formGloss(form: FormId, meaning: string): string {
  const b = baseVerb(meaning);
  switch (form) {
    case "masu":
      return `"I ${b}" (polite)`;
    case "masu_nai":
      return `"I don't ${b}" (polite)`;
    case "masu_ta":
      return `Polite past - like "I ate" or "I went" (formal)`;
    case "masu_nakatta":
      return `"I didn't ${b}" (polite)`;
    case "nai":
      return `"(I) don't ${b}"`;
    case "ta":
      return `Plain past - like "ate" or "went"`;
    case "nakatta":
      return `"(I) didn't ${b}"`;
    case "te":
      return `Connects actions, or "please ${b}" (with ください)`;
    case "te_nai":
      return `"not ${b}, and…" / "because (I) don't ${b}" - the request "please don't" is 〜ないでください`;
    case "tai":
      return `"(I) want to ${b}"`;
    case "tai_nai":
      return `"(I) don't want to ${b}"`;
    case "volitional":
      return `"Let's ${b}!" / "I think I'll ${b}"`;
    case "ba":
      return `"if (I) ${b}, ..."`;
    case "tara":
      return `"if/when (I) ${b}, ..."`;
    case "potential":
      return `"(I) can ${b}"`;
    case "passive":
      return `Something is done to the subject - like "it is eaten"`;
    case "causative":
      return `"(I) make/let (someone) ${b}"`;
    case "causative_passive":
      return `"(I) am made to ${b}" (against my will)`;
    case "imperative":
      return `"${capitalize(b)}!" (blunt command)`;
  }
}

// ---------------------------------------------------------------------------
// Romaji → hiragana (IME-style, progressive: unfinished consonants pass through)
// ---------------------------------------------------------------------------

const ROMAJI: Record<string, string> = {
  a: "あ", i: "い", u: "う", e: "え", o: "お",
  ka: "か", ki: "き", ku: "く", ke: "け", ko: "こ",
  sa: "さ", si: "し", shi: "し", su: "す", se: "せ", so: "そ",
  ta: "た", ti: "ち", chi: "ち", tu: "つ", tsu: "つ", te: "て", to: "と",
  na: "な", ni: "に", nu: "ぬ", ne: "ね", no: "の",
  ha: "は", hi: "ひ", hu: "ふ", fu: "ふ", he: "へ", ho: "ほ",
  ma: "ま", mi: "み", mu: "む", me: "め", mo: "も",
  ya: "や", yu: "ゆ", yo: "よ",
  ra: "ら", ri: "り", ru: "る", re: "れ", ro: "ろ",
  wa: "わ", wo: "を",
  ga: "が", gi: "ぎ", gu: "ぐ", ge: "げ", go: "ご",
  za: "ざ", zi: "じ", ji: "じ", zu: "ず", ze: "ぜ", zo: "ぞ",
  da: "だ", di: "ぢ", du: "づ", de: "で", do: "ど",
  ba: "ば", bi: "び", bu: "ぶ", be: "べ", bo: "ぼ",
  pa: "ぱ", pi: "ぴ", pu: "ぷ", pe: "ぺ", po: "ぽ",
  kya: "きゃ", kyu: "きゅ", kyo: "きょ",
  sha: "しゃ", shu: "しゅ", sho: "しょ", sya: "しゃ", syu: "しゅ", syo: "しょ",
  cha: "ちゃ", chu: "ちゅ", cho: "ちょ", tya: "ちゃ", tyu: "ちゅ", tyo: "ちょ", cya: "ちゃ", cyu: "ちゅ", cyo: "ちょ", dya: "ぢゃ", dyu: "ぢゅ", dyo: "ぢょ",
  nya: "にゃ", nyu: "にゅ", nyo: "にょ",
  hya: "ひゃ", hyu: "ひゅ", hyo: "ひょ",
  mya: "みゃ", myu: "みゅ", myo: "みょ",
  rya: "りゃ", ryu: "りゅ", ryo: "りょ",
  gya: "ぎゃ", gyu: "ぎゅ", gyo: "ぎょ",
  ja: "じゃ", ju: "じゅ", jo: "じょ", zya: "じゃ", zyu: "じゅ", zyo: "じょ", jya: "じゃ", jyu: "じゅ", jyo: "じょ",
  bya: "びゃ", byu: "びゅ", byo: "びょ",
  pya: "ぴゃ", pyu: "ぴゅ", pyo: "ぴょ",
  fa: "ふぁ", fi: "ふぃ", fe: "ふぇ", fo: "ふぉ",
};

const VOWELS = "aiueo";
const isConsonant = (c: string) => /[bcdfghjklmpqrstvwxyz]/.test(c);

export function toHiragana(src: string): string {
  // NFKC folds full-width romaji (ｔａｂｅｍａｓｕ - a Japanese IME left in
  // full-width alphanumeric mode) and half-width katakana (ﾀﾍﾞﾏｽ, with
  // dakuten recombination) into forms the converter understands.
  src = src.normalize("NFKC");
  let out = "";
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const code = ch.charCodeAt(0);
    // katakana → hiragana (including ヴ)
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
      i++;
      continue;
    }
    if (ch === "-" || ch === "ー") {
      out += "ー";
      i++;
      continue;
    }
    if (ch === "'") {
      // Apostrophe disambiguates ん: "kin'you" - flush a pending n first.
      if (src[i - 1]?.toLowerCase() === "n" && out.endsWith("n")) {
        out = out.slice(0, -1) + "ん";
      }
      i++;
      continue;
    }
    if (!/[a-zA-Z]/.test(ch)) {
      out += ch;
      i++;
      continue;
    }
    const rest = src.slice(i).toLowerCase();
    const c = rest[0];
    // ん handling
    if (c === "n") {
      const next = rest[1];
      // "kin'you": apostrophe explicitly marks ん
      if (next === "'") {
        out += "ん";
        i += 2;
        continue;
      }
      if (next === "n") {
        // "onna" → おんな (consume one n), "honn" → ほん (consume both)
        const after = rest[2];
        if (after && (VOWELS.includes(after) || after === "y")) {
          out += "ん";
          i += 1;
        } else {
          out += "ん";
          i += 2;
        }
        continue;
      }
      if (next && isConsonant(next) && next !== "y") {
        out += "ん";
        i += 1;
        continue;
      }
    }
    // double consonant → っ
    if (isConsonant(c) && c !== "n" && rest[1] === c) {
      out += "っ";
      i += 1;
      continue;
    }
    // longest syllable match (3 → 1 chars)
    let matched = false;
    for (let len = 3; len >= 1; len--) {
      const chunk = rest.slice(0, len);
      if (ROMAJI[chunk]) {
        out += ROMAJI[chunk];
        i += len;
        matched = true;
        break;
      }
    }
    if (!matched) {
      // unfinished consonant - pass through so progressive typing works
      out += ch;
      i++;
    }
  }
  return out;
}

/** Final normalization before answer comparison. */
export function normalizeAnswer(src: string): string {
  // Internal whitespace (including full-width spaces from IMEs) never
  // distinguishes a right answer from a wrong one here.
  let s = toHiragana(src.trim()).replace(/[\s　]+/g, "");
  if (s.endsWith("n")) s = s.slice(0, -1) + "ん";
  return s.trim();
}

// ---------------------------------------------------------------------------
// Verb data
// ---------------------------------------------------------------------------

export const VERBS: Verb[] = [
  // N5 - godan
  {
    kanji: "行く", kana: "いく", meaning: "to go", type: "godan", level: "N5",
    except: { te: { kanji: "行って", kana: "いって" }, ta: { kanji: "行った", kana: "いった" } },
  },
  { kanji: "書く", kana: "かく", meaning: "to write", type: "godan", level: "N5" },
  { kanji: "聞く", kana: "きく", meaning: "to listen; to ask", type: "godan", level: "N5" },
  { kanji: "話す", kana: "はなす", meaning: "to speak", type: "godan", level: "N5" },
  { kanji: "読む", kana: "よむ", meaning: "to read", type: "godan", level: "N5" },
  { kanji: "飲む", kana: "のむ", meaning: "to drink", type: "godan", level: "N5" },
  { kanji: "買う", kana: "かう", meaning: "to buy", type: "godan", level: "N5" },
  { kanji: "会う", kana: "あう", meaning: "to meet", type: "godan", level: "N5" },
  { kanji: "使う", kana: "つかう", meaning: "to use", type: "godan", level: "N5" },
  { kanji: "言う", kana: "いう", meaning: "to say", type: "godan", level: "N5" },
  { kanji: "待つ", kana: "まつ", meaning: "to wait", type: "godan", level: "N5" },
  { kanji: "持つ", kana: "もつ", meaning: "to hold; to have", type: "godan", level: "N5" },
  { kanji: "立つ", kana: "たつ", meaning: "to stand", type: "godan", level: "N5" },
  {
    kanji: "死ぬ", kana: "しぬ", meaning: "to die", type: "godan", level: "N5",
    // 死ね is a slur in practice - not something to drill as a command.
    skip: ["imperative"],
  },
  { kanji: "遊ぶ", kana: "あそぶ", meaning: "to play", type: "godan", level: "N5" },
  { kanji: "呼ぶ", kana: "よぶ", meaning: "to call", type: "godan", level: "N5" },
  { kanji: "泳ぐ", kana: "およぐ", meaning: "to swim", type: "godan", level: "N5" },
  { kanji: "帰る", kana: "かえる", meaning: "to return home", type: "godan", level: "N5" },
  { kanji: "入る", kana: "はいる", meaning: "to enter", type: "godan", level: "N5" },
  {
    kanji: "分かる", kana: "わかる", meaning: "to understand", type: "godan", level: "N5",
    // Stative: 分かれる (potential) collides with 分かれる "to split" and the
    // passive is unused; 分からせる・分かろうとする・分かりたい are real, so
    // only these are skipped.
    skip: ["potential", "passive", "causative_passive", "imperative"],
  },
  { kanji: "作る", kana: "つくる", meaning: "to make", type: "godan", level: "N5" },
  { kanji: "座る", kana: "すわる", meaning: "to sit", type: "godan", level: "N5" },
  { kanji: "撮る", kana: "とる", meaning: "to take (a photo)", type: "godan", level: "N5" },
  { kanji: "歩く", kana: "あるく", meaning: "to walk", type: "godan", level: "N5" },
  { kanji: "休む", kana: "やすむ", meaning: "to rest", type: "godan", level: "N5" },
  { kanji: "洗う", kana: "あらう", meaning: "to wash", type: "godan", level: "N5" },
  {
    kanji: "ある", kana: "ある", meaning: "to exist (things)", type: "godan", level: "N5",
    audioKey: "有る",
    except: {
      nai: { kanji: "ない", kana: "ない" },
      nakatta: { kanji: "なかった", kana: "なかった" },
    },
    skip: [
      "tai",
      "tai_nai",
      "potential",
      "volitional",
      "passive",
      "causative",
      "causative_passive",
      "imperative",
    ],
  },
  { kanji: "開く", kana: "あく", meaning: "to open (intransitive)", type: "godan", level: "N5" },
  { kanji: "置く", kana: "おく", meaning: "to put; to place", type: "godan", level: "N5" },
  { kanji: "引く", kana: "ひく", meaning: "to pull", type: "godan", level: "N5" },
  { kanji: "咲く", kana: "さく", meaning: "to bloom", type: "godan", level: "N5" },
  { kanji: "焼く", kana: "やく", meaning: "to bake; to grill", type: "godan", level: "N5" },
  { kanji: "思う", kana: "おもう", meaning: "to think", type: "godan", level: "N5" },
  { kanji: "歌う", kana: "うたう", meaning: "to sing", type: "godan", level: "N5" },
  { kanji: "拾う", kana: "ひろう", meaning: "to pick up", type: "godan", level: "N5" },
  { kanji: "習う", kana: "ならう", meaning: "to learn", type: "godan", level: "N5" },
  { kanji: "吸う", kana: "すう", meaning: "to smoke; to inhale", type: "godan", level: "N5" },
  { kanji: "貸す", kana: "かす", meaning: "to lend", type: "godan", level: "N5" },
  { kanji: "返す", kana: "かえす", meaning: "to give back", type: "godan", level: "N5" },
  { kanji: "出す", kana: "だす", meaning: "to take out; to submit", type: "godan", level: "N5" },
  { kanji: "探す", kana: "さがす", meaning: "to search for", type: "godan", level: "N5" },
  { kanji: "渡す", kana: "わたす", meaning: "to hand over", type: "godan", level: "N5" },
  { kanji: "消す", kana: "けす", meaning: "to erase; to turn off", type: "godan", level: "N5" },
  { kanji: "飛ぶ", kana: "とぶ", meaning: "to fly; to jump", type: "godan", level: "N5" },
  { kanji: "住む", kana: "すむ", meaning: "to live; to reside", type: "godan", level: "N5" },
  { kanji: "売る", kana: "うる", meaning: "to sell", type: "godan", level: "N5" },
  { kanji: "乗る", kana: "のる", meaning: "to ride", type: "godan", level: "N5" },
  // N5 - ichidan
  { kanji: "食べる", kana: "たべる", meaning: "to eat", type: "ichidan", level: "N5" },
  { kanji: "見る", kana: "みる", meaning: "to see; to watch", type: "ichidan", level: "N5" },
  { kanji: "起きる", kana: "おきる", meaning: "to wake up", type: "ichidan", level: "N5" },
  { kanji: "寝る", kana: "ねる", meaning: "to sleep", type: "ichidan", level: "N5" },
  { kanji: "出る", kana: "でる", meaning: "to exit; to leave", type: "ichidan", level: "N5" },
  { kanji: "着る", kana: "きる", meaning: "to wear", type: "ichidan", level: "N5" },
  { kanji: "借りる", kana: "かりる", meaning: "to borrow", type: "ichidan", level: "N5" },
  { kanji: "教える", kana: "おしえる", meaning: "to teach", type: "ichidan", level: "N5" },
  { kanji: "開ける", kana: "あける", meaning: "to open", type: "ichidan", level: "N5" },
  { kanji: "閉める", kana: "しめる", meaning: "to close", type: "ichidan", level: "N5" },
  { kanji: "忘れる", kana: "わすれる", meaning: "to forget", type: "ichidan", level: "N5" },
  { kanji: "見せる", kana: "みせる", meaning: "to show", type: "ichidan", level: "N5" },
  { kanji: "考える", kana: "かんがえる", meaning: "to think; to consider", type: "ichidan", level: "N5" },
  { kanji: "答える", kana: "こたえる", meaning: "to answer", type: "ichidan", level: "N5" },
  { kanji: "生まれる", kana: "うまれる", meaning: "to be born", type: "ichidan", level: "N5" },
  { kanji: "入れる", kana: "いれる", meaning: "to put in", type: "ichidan", level: "N5" },
  { kanji: "出かける", kana: "でかける", meaning: "to go out", type: "ichidan", level: "N5" },
  { kanji: "上げる", kana: "あげる", meaning: "to give; to raise", type: "ichidan", level: "N5" },
  { kanji: "下げる", kana: "さげる", meaning: "to lower", type: "ichidan", level: "N5" },
  { kanji: "疲れる", kana: "つかれる", meaning: "to get tired", type: "ichidan", level: "N5" },
  { kanji: "落ちる", kana: "おちる", meaning: "to fall", type: "ichidan", level: "N5" },
  { kanji: "いる", kana: "いる", meaning: "to exist (people, animals)", type: "ichidan", level: "N5", audioKey: "居る" },
  // N5 - irregular
  { kanji: "する", kana: "する", meaning: "to do", type: "suru", level: "N5" },
  { kanji: "来る", kana: "くる", meaning: "to come", type: "kuru", level: "N5" },
  { kanji: "勉強する", kana: "べんきょうする", meaning: "to study", type: "suru", level: "N5" },
  { kanji: "掃除する", kana: "そうじする", meaning: "to clean", type: "suru", level: "N5" },
  { kanji: "洗濯する", kana: "せんたくする", meaning: "to do laundry", type: "suru", level: "N5" },
  { kanji: "散歩する", kana: "さんぽする", meaning: "to take a walk", type: "suru", level: "N5" },
  { kanji: "質問する", kana: "しつもんする", meaning: "to ask a question", type: "suru", level: "N5" },
  { kanji: "電話する", kana: "でんわする", meaning: "to make a phone call", type: "suru", level: "N5" },
  // N4 - godan
  { kanji: "走る", kana: "はしる", meaning: "to run", type: "godan", level: "N4" },
  { kanji: "知る", kana: "しる", meaning: "to know", type: "godan", level: "N4" },
  { kanji: "切る", kana: "きる", meaning: "to cut", type: "godan", level: "N4" },
  { kanji: "泣く", kana: "なく", meaning: "to cry", type: "godan", level: "N4" },
  { kanji: "笑う", kana: "わらう", meaning: "to laugh", type: "godan", level: "N4" },
  { kanji: "送る", kana: "おくる", meaning: "to send", type: "godan", level: "N4" },
  { kanji: "払う", kana: "はらう", meaning: "to pay", type: "godan", level: "N4" },
  { kanji: "運ぶ", kana: "はこぶ", meaning: "to carry", type: "godan", level: "N4" },
  { kanji: "直す", kana: "なおす", meaning: "to fix", type: "godan", level: "N4" },
  { kanji: "急ぐ", kana: "いそぐ", meaning: "to hurry", type: "godan", level: "N4" },
  { kanji: "手伝う", kana: "てつだう", meaning: "to help", type: "godan", level: "N4" },
  { kanji: "戻る", kana: "もどる", meaning: "to go back; to return", type: "godan", level: "N4" },
  { kanji: "選ぶ", kana: "えらぶ", meaning: "to choose", type: "godan", level: "N4" },
  { kanji: "喜ぶ", kana: "よろこぶ", meaning: "to be glad", type: "godan", level: "N4" },
  { kanji: "通る", kana: "とおる", meaning: "to pass through", type: "godan", level: "N4" },
  { kanji: "残る", kana: "のこる", meaning: "to remain", type: "godan", level: "N4" },
  { kanji: "守る", kana: "まもる", meaning: "to protect", type: "godan", level: "N4" },
  { kanji: "断る", kana: "ことわる", meaning: "to refuse", type: "godan", level: "N4" },
  { kanji: "頑張る", kana: "がんばる", meaning: "to do one's best", type: "godan", level: "N4" },
  { kanji: "曲がる", kana: "まがる", meaning: "to turn", type: "godan", level: "N4" },
  { kanji: "決まる", kana: "きまる", meaning: "to be decided", type: "godan", level: "N4" },
  { kanji: "止まる", kana: "とまる", meaning: "to stop (intransitive)", type: "godan", level: "N4" },
  { kanji: "始まる", kana: "はじまる", meaning: "to begin (intransitive)", type: "godan", level: "N4" },
  { kanji: "終わる", kana: "おわる", meaning: "to end; to finish", type: "godan", level: "N4" },
  { kanji: "触る", kana: "さわる", meaning: "to touch", type: "godan", level: "N4" },
  {
    kanji: "要る", kana: "いる", meaning: "to need (godan trap - looks ichidan!)",
    type: "godan", level: "N4",
    // Stative like ある: no volition/potential/passive forms exist.
    skip: [
      "tai",
      "tai_nai",
      "potential",
      "volitional",
      "passive",
      "causative",
      "causative_passive",
      "imperative",
    ],
  },
  // N4 - ichidan
  { kanji: "覚える", kana: "おぼえる", meaning: "to memorize", type: "ichidan", level: "N4" },
  { kanji: "調べる", kana: "しらべる", meaning: "to look up", type: "ichidan", level: "N4" },
  { kanji: "続ける", kana: "つづける", meaning: "to continue", type: "ichidan", level: "N4" },
  { kanji: "集める", kana: "あつめる", meaning: "to collect", type: "ichidan", level: "N4" },
  { kanji: "決める", kana: "きめる", meaning: "to decide", type: "ichidan", level: "N4" },
  { kanji: "捨てる", kana: "すてる", meaning: "to throw away", type: "ichidan", level: "N4" },
  { kanji: "信じる", kana: "しんじる", meaning: "to believe", type: "ichidan", level: "N4" },
  { kanji: "感じる", kana: "かんじる", meaning: "to feel", type: "ichidan", level: "N4" },
  { kanji: "育てる", kana: "そだてる", meaning: "to raise; to rear", type: "ichidan", level: "N4" },
  { kanji: "褒める", kana: "ほめる", meaning: "to praise", type: "ichidan", level: "N4" },
  { kanji: "辞める", kana: "やめる", meaning: "to quit", type: "ichidan", level: "N4" },
  { kanji: "助ける", kana: "たすける", meaning: "to help; to save", type: "ichidan", level: "N4" },
  { kanji: "届ける", kana: "とどける", meaning: "to deliver", type: "ichidan", level: "N4" },
  { kanji: "別れる", kana: "わかれる", meaning: "to part ways", type: "ichidan", level: "N4" },
  { kanji: "慣れる", kana: "なれる", meaning: "to get used to", type: "ichidan", level: "N4" },
  { kanji: "比べる", kana: "くらべる", meaning: "to compare", type: "ichidan", level: "N4" },
  // N4 - suru compounds
  { kanji: "練習する", kana: "れんしゅうする", meaning: "to practice", type: "suru", level: "N4" },
  { kanji: "説明する", kana: "せつめいする", meaning: "to explain", type: "suru", level: "N4" },
  { kanji: "結婚する", kana: "けっこんする", meaning: "to get married", type: "suru", level: "N4" },
  { kanji: "準備する", kana: "じゅんびする", meaning: "to prepare", type: "suru", level: "N4" },
  { kanji: "利用する", kana: "りようする", meaning: "to use; to utilize", type: "suru", level: "N4" },
  { kanji: "参加する", kana: "さんかする", meaning: "to participate", type: "suru", level: "N4" },
  { kanji: "心配する", kana: "しんぱいする", meaning: "to worry", type: "suru", level: "N4" },
  { kanji: "予約する", kana: "よやくする", meaning: "to reserve; to book", type: "suru", level: "N4" },
  { kanji: "連絡する", kana: "れんらくする", meaning: "to contact", type: "suru", level: "N4" },
  { kanji: "到着する", kana: "とうちゃくする", meaning: "to arrive", type: "suru", level: "N4" },
  { kanji: "出発する", kana: "しゅっぱつする", meaning: "to depart", type: "suru", level: "N4" },
  // N3 - godan (several are classic "looks-ichidan" traps)
  {
    kanji: "限る", kana: "かぎる", meaning: "to limit (godan trap - looks ichidan!)",
    type: "godan", level: "N3",
  },
  {
    kanji: "喋る", kana: "しゃべる", meaning: "to chat (godan trap - looks ichidan!)",
    type: "godan", level: "N3",
  },
  {
    kanji: "滑る", kana: "すべる", meaning: "to slip; to slide (godan trap - looks ichidan!)",
    type: "godan", level: "N3",
  },
  {
    kanji: "蹴る", kana: "ける", meaning: "to kick (godan trap - looks ichidan!)",
    type: "godan", level: "N3",
  },
  {
    kanji: "減る", kana: "へる", meaning: "to decrease (godan trap - looks ichidan!)",
    type: "godan", level: "N3",
  },
  { kanji: "頼る", kana: "たよる", meaning: "to rely on", type: "godan", level: "N3" },
  { kanji: "掘る", kana: "ほる", meaning: "to dig", type: "godan", level: "N3" },
  { kanji: "泊まる", kana: "とまる", meaning: "to stay overnight", type: "godan", level: "N3" },
  // N3 - ichidan
  { kanji: "支える", kana: "ささえる", meaning: "to support", type: "ichidan", level: "N3" },
  { kanji: "迎える", kana: "むかえる", meaning: "to welcome; to greet", type: "ichidan", level: "N3" },
  { kanji: "超える", kana: "こえる", meaning: "to exceed; to cross", type: "ichidan", level: "N3" },
  { kanji: "加える", kana: "くわえる", meaning: "to add", type: "ichidan", level: "N3" },
  { kanji: "抱える", kana: "かかえる", meaning: "to hold; to carry (in one's arms)", type: "ichidan", level: "N3" },
  { kanji: "慌てる", kana: "あわてる", meaning: "to panic", type: "ichidan", level: "N3" },
  { kanji: "閉じる", kana: "とじる", meaning: "to close", type: "ichidan", level: "N3" },
  { kanji: "勤める", kana: "つとめる", meaning: "to work for (a company)", type: "ichidan", level: "N3" },
  // N3 - suru compounds
  { kanji: "努力する", kana: "どりょくする", meaning: "to make an effort", type: "suru", level: "N3" },
  { kanji: "成功する", kana: "せいこうする", meaning: "to succeed", type: "suru", level: "N3" },
  { kanji: "失敗する", kana: "しっぱいする", meaning: "to fail", type: "suru", level: "N3" },
  { kanji: "発表する", kana: "はっぴょうする", meaning: "to present; to announce", type: "suru", level: "N3" },
  { kanji: "経験する", kana: "けいけんする", meaning: "to experience", type: "suru", level: "N3" },
  { kanji: "想像する", kana: "そうぞうする", meaning: "to imagine", type: "suru", level: "N3" },
  { kanji: "確認する", kana: "かくにんする", meaning: "to confirm", type: "suru", level: "N3" },
  { kanji: "検討する", kana: "けんとうする", meaning: "to consider; to examine", type: "suru", level: "N3" },
  // N3 - special honorific godan verbs (masu/tai stem swaps り→い; a favorite trick question)
  {
    kanji: "いらっしゃる", kana: "いらっしゃる",
    meaning: "to be/go/come (honorific)", type: "godan", level: "N3",
    except: {
      masu: { kanji: "いらっしゃいます", kana: "いらっしゃいます" },
    },
    skip: ["potential", "volitional", "passive", "causative", "causative_passive", "imperative", "tai", "tai_nai"],
  },
  {
    kanji: "おっしゃる", kana: "おっしゃる",
    meaning: "to say (honorific)", type: "godan", level: "N3",
    audioKey: "仰る",
    except: {
      masu: { kanji: "おっしゃいます", kana: "おっしゃいます" },
    },
    skip: ["potential", "volitional", "passive", "causative", "causative_passive", "imperative", "tai", "tai_nai"],
  },
  {
    kanji: "くださる", kana: "くださる",
    meaning: "to give (to me; honorific)", type: "godan", level: "N3",
    audioKey: "下さる",
    except: {
      masu: { kanji: "くださいます", kana: "くださいます" },
    },
    skip: ["potential", "volitional", "passive", "causative", "causative_passive", "imperative", "tai", "tai_nai"],
  },
  {
    kanji: "なさる", kana: "なさる",
    meaning: "to do (honorific)", type: "godan", level: "N3",
    audioKey: "為さる",
    except: {
      masu: { kanji: "なさいます", kana: "なさいます" },
    },
    skip: ["potential", "volitional", "passive", "causative", "causative_passive", "imperative", "tai", "tai_nai"],
  },
];

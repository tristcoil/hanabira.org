// One drill layer over verbs and adjectives: the page, the question builder
// and the diagnosis all talk to a `Word` and an `AnyFormId`, never to the two
// conjugators directly.

import {
  VERBS,
  FORMS,
  Verb,
  FormId,
  ConjugatedForm,
  GODAN,
  conjugate,
  wrongPattern,
  ruleHint,
  formGloss,
  verbTypeLabel,
  verbTypeDescription,
  audioKeyFor,
} from "./conjugation";
import {
  ADJECTIVES,
  ADJ_FORMS,
  Adjective,
  AdjFormId,
  adjEndings,
  adjFormGloss,
  adjRuleHint,
  adjStem,
  adjTypeDescription,
  adjTypeLabel,
  adjWrongPattern,
  conjugateAdj,
} from "./adjectives";

export type WordKind = "verb" | "adj";
export type VerbWord = Verb & { kind: "verb" };
export type AdjWord = Adjective & { kind: "adj" };
export type Word = VerbWord | AdjWord;

export type AnyFormId = FormId | AdjFormId;

export interface AnyFormMeta {
  id: AnyFormId;
  label: string;
  jp: string;
  group: "basics" | "intermediate" | "advanced" | "adjective";
  kind: WordKind;
}

/** Colour family for badges and dots - verbs by class, adjectives by type. */
export type WordGroup = "godan" | "ichidan" | "irregular" | "i_adj" | "na_adj";

export const VERB_WORDS: VerbWord[] = VERBS.map((v) => ({ ...v, kind: "verb" as const }));
export const ADJ_WORDS: AdjWord[] = ADJECTIVES.map((a) => ({ ...a, kind: "adj" as const }));

const VERB_BY_KANJI = new Map(VERB_WORDS.map((w) => [w.kanji, w]));
export const asVerbWord = (v: Verb): VerbWord => VERB_BY_KANJI.get(v.kanji) ?? { ...v, kind: "verb" };

export const ALL_FORMS: AnyFormMeta[] = [
  ...FORMS.map((f) => ({ ...f, kind: "verb" as const })),
  ...ADJ_FORMS.map((f) => ({ ...f, group: "adjective" as const, kind: "adj" as const })),
];
const FORM_BY_ID = new Map(ALL_FORMS.map((f) => [f.id, f]));
export const formMeta = (id: AnyFormId): AnyFormMeta => FORM_BY_ID.get(id)!;


// Drill-only skips. Non-volitional verbs (things that happen, not things you
// do) have no natural "want to / let's / can / command" forms; asking for
// ×咲こう or ×決まりたい would teach forms no one says. Kept here, not on
// VERBS, because the verb wheel and other pages still show the full table.
const NON_VOLITIONAL: FormId[] = ["tai", "tai_nai", "volitional", "potential", "passive", "causative_passive", "imperative"];
const DRILL_SKIP: Record<string, FormId[]> = {
  決まる: [...NON_VOLITIONAL, "causative"],
  始まる: [...NON_VOLITIONAL, "causative"],
  減る: [...NON_VOLITIONAL, "causative"],
  生まれる: [...NON_VOLITIONAL, "causative"],
  落ちる: [...NON_VOLITIONAL, "causative"],
  開く: [...NON_VOLITIONAL, "causative"],
  // 咲かせる / 疲れさせる are everyday causatives - kept.
  咲く: NON_VOLITIONAL,
  疲れる: NON_VOLITIONAL,
  // 限られる "to be limited" is common - the passive stays.
  限る: ["tai", "tai_nai", "volitional", "potential", "causative", "causative_passive", "imperative"],
  // People do stop (止まれ! is a road sign); only the adversative passive is odd.
  止まる: ["passive", "causative_passive"],
  分かる: ["volitional"],
};

/** Every form this word can be drilled in (its kind, minus its skip lists). */
export function formsOf(w: Word): AnyFormMeta[] {
  const drillSkip = w.kind === "verb" ? DRILL_SKIP[w.kanji] : undefined;
  return ALL_FORMS.filter(
    (f) =>
      f.kind === w.kind &&
      !(w.skip as AnyFormId[] | undefined)?.includes(f.id) &&
      !(drillSkip as AnyFormId[] | undefined)?.includes(f.id)
  );
}

export function conjugateWord(w: Word, form: AnyFormId): ConjugatedForm {
  return w.kind === "verb" ? conjugate(w, form as FormId) : conjugateAdj(w, form as AdjFormId);
}

export function wrongPatternWord(w: Word, form: AnyFormId): ConjugatedForm | null {
  return w.kind === "verb" ? wrongPattern(w, form as FormId) : adjWrongPattern(w, form as AdjFormId);
}

export function ruleHintWord(w: Word, form: AnyFormId): string {
  return w.kind === "verb" ? ruleHint(w, form as FormId) : adjRuleHint(w, form as AdjFormId);
}

// ---------------------------------------------------------------------------
// Target glosses that the generic "I + verb" template gets wrong
// ---------------------------------------------------------------------------

interface SubjectGloss {
  /** Who does it - "I" would be wrong (ある, 咲く) or rude (honorifics). */
  subject: string;
  is: string;
  isnt: string;
  was: string;
  wasnt: string;
  /** Appended to every gloss, e.g. "respectful". */
  register?: string;
}

const HONORIFIC = (is: string, isnt: string, was: string, wasnt: string): SubjectGloss => ({
  subject: "(Your teacher)",
  is,
  isnt,
  was,
  wasnt,
  register: "respectful",
});

const SUBJECT_GLOSS: Record<string, SubjectGloss> = {
  ある: { subject: "There", is: "is (a thing)", isnt: "isn't (a thing)", was: "was (a thing)", wasnt: "wasn't (a thing)" },
  いる: { subject: "(Someone)", is: "is here", isnt: "isn't here", was: "was here", wasnt: "wasn't here" },
  生まれる: { subject: "(A baby)", is: "is born", isnt: "isn't born", was: "was born", wasnt: "wasn't born" },
  喜ぶ: { subject: "(She)", is: "is glad", isnt: "isn't glad", was: "was glad", wasnt: "wasn't glad" },
  決まる: { subject: "(The plan)", is: "is decided", isnt: "isn't decided", was: "was decided", wasnt: "wasn't decided" },
  開く: { subject: "(The door)", is: "opens", isnt: "doesn't open", was: "opened", wasnt: "didn't open" },
  咲く: { subject: "(The flowers)", is: "bloom", isnt: "don't bloom", was: "bloomed", wasnt: "didn't bloom" },
  始まる: { subject: "(Class)", is: "begins", isnt: "doesn't begin", was: "began", wasnt: "didn't begin" },
  減る: { subject: "(The number)", is: "goes down", isnt: "doesn't go down", was: "went down", wasnt: "didn't go down" },
  いらっしゃる: HONORIFIC("is here / goes / comes", "isn't here", "was here / went / came", "wasn't here"),
  おっしゃる: HONORIFIC("says", "doesn't say", "said", "didn't say"),
  くださる: HONORIFIC("gives (me)", "doesn't give (me)", "gave (me)", "didn't give (me)"),
  なさる: HONORIFIC("does", "doesn't do", "did", "didn't do"),
};

/** Per-verb, per-form glosses where English needs a different tense or verb. */
const FORM_GLOSS_OVERRIDE: Record<string, Partial<Record<FormId, string>>> = {
  // 知ります means "I'll find out"; "I know" is 知っています. 知りません is plain "I don't know".
  知る: { masu: `"I'll find out" (polite) - "I know" is 知っています` },
  住む: {
    masu: `"I'll live (there)" (polite) - "I live in…" is 住んでいます`,
    masu_nai: `"I won't live (there)" (polite)`,
  },
  勤める: {
    masu: `"I'll work for (a company)" (polite) - "I work for…" is 勤めています`,
    masu_nai: `"I won't work for (a company)" (polite)`,
  },
  いる: {
    tai: `"(I) want to stay"`,
    tai_nai: `"(I) don't want to stay"`,
    volitional: `"Let's stay!" / "I think I'll stay"`,
    potential: `"(I) can stay"`,
    imperative: `"Stay!" (blunt command)`,
  },
  咲く: { causative: `"(I) make (the flowers) bloom"` },
};

function subjectGloss(g: SubjectGloss, form: FormId): string | null {
  const tag = (polite: boolean) =>
    [g.register, polite ? "polite" : null].filter(Boolean).length
      ? ` (${[g.register, polite ? "polite" : null].filter(Boolean).join(", ")})`
      : "";
  const s = g.subject;
  const lower = s.charAt(0) === "(" ? `(${s.charAt(1).toLowerCase()}${s.slice(2)}` : s.toLowerCase();
  switch (form) {
    case "masu":
      return `"${s} ${g.is}"${tag(true)}`;
    case "masu_nai":
      return `"${s} ${g.isnt}"${tag(true)}`;
    case "masu_ta":
      return `"${s} ${g.was}"${tag(true)}`;
    case "masu_nakatta":
      return `"${s} ${g.wasnt}"${tag(true)}`;
    case "nai":
      return `"${s} ${g.isnt}"${tag(false)}`;
    case "ta":
      return `"${s} ${g.was}"${tag(false)}`;
    case "nakatta":
      return `"${s} ${g.wasnt}"${tag(false)}`;
    case "te":
      return `Connects actions - "${s} ${g.was}, and…"${tag(false)}`;
    case "te_nai":
      return `"${s} ${g.isnt}, so…" (the cause)${tag(false)}`;
    case "ba":
      return `"if ${lower} ${g.is}, ..."${tag(false)}`;
    case "tara":
      return `"if/when ${lower} ${g.is}, ..."${tag(false)}`;
    default:
      return null;
  }
}

export function formGlossWord(w: Word, form: AnyFormId): string {
  if (w.kind === "adj") return adjFormGloss(form as AdjFormId, w.meaning);
  const f = form as FormId;
  const override = FORM_GLOSS_OVERRIDE[w.kanji]?.[f];
  if (override) return override;
  const subject = SUBJECT_GLOSS[w.kanji];
  return (subject && subjectGloss(subject, f)) ?? formGloss(f, w.meaning);
}

export function typeLabel(w: Word): string {
  return w.kind === "verb" ? verbTypeLabel(w.type) : adjTypeLabel(w);
}

export function typeDescription(w: Word): string {
  return w.kind === "verb" ? verbTypeDescription(w.type) : adjTypeDescription(w);
}

export function audioKeyWord(w: Word): string {
  return w.kind === "verb" ? audioKeyFor(w) : w.audioKey ?? w.kanji;
}

export function wordGroup(w: Word): WordGroup {
  if (w.kind === "adj") return w.type === "i" ? "i_adj" : "na_adj";
  return w.type === "godan" ? "godan" : w.type === "ichidan" ? "ichidan" : "irregular";
}

/** True when this form of this word departs from its class's regular pattern. */
export function isIrregularForm(w: Word, form: AnyFormId): boolean {
  if (w.kind === "adj") return !!w.ii && form !== "adj_desu";
  if (w.type === "suru" || w.type === "kuru") return false;
  if (!w.except) return false;
  return conjugate({ ...w, except: undefined }, form as FormId).kana !== conjugate(w, form as FormId).kana;
}

/** The answer plus its equally-correct alternatives. */
export const accepted = (c: ConjugatedForm): ConjugatedForm[] => [c, ...(c.alt ?? [])];

/** Other forms of the same word that produce exactly this surface (食べられる = potential = passive). */
const collisionCache = new Map<string, AnyFormMeta[]>();
export function collidingForms(w: Word, form: AnyFormId): AnyFormMeta[] {
  const key = `${w.kind}|${w.kanji}|${form}`;
  const cached = collisionCache.get(key);
  if (cached) return cached;
  const target = conjugateWord(w, form).kana;
  const hits = formsOf(w).filter(
    (f) => f.id !== form && accepted(conjugateWord(w, f.id)).some((c) => c.kana === target)
  );
  collisionCache.set(key, hits);
  return hits;
}

// ---------------------------------------------------------------------------
// Formation mistakes: the wrong answers learners actually produce
// ---------------------------------------------------------------------------

export interface Mistake {
  c: ConjugatedForm;
  /** One line naming the slip, shown when the learner picks or types it. */
  why: string;
}

// For each godan ending, the て-form ending learners most often swap in.
const ONBIN_SLIP: Record<string, string[]> = {
  く: ["って"],
  ぐ: ["いて", "って"],
  す: ["って"],
  う: ["いて"],
  つ: ["んで"],
  る: ["んで"],
  ぬ: ["って"],
  ぶ: ["って"],
  む: ["って"],
};
const TE_TO_TA: Record<string, string> = { って: "った", いて: "いた", いで: "いだ", んで: "んだ", して: "した" };
const A_ROW_FORMS = new Set<FormId>(["nai", "nakatta", "te_nai", "passive", "causative", "causative_passive"]);

const root = (s: string) => s.slice(0, -1);

/**
 * Plausible wrong answers for `form` of a verb, each with the reason it is
 * wrong: regularised exceptions (×行いて), the other verb class (×帰ます,
 * ×書きない), the wrong て/た sound change (×書って, ×泳いて), あ for わ
 * (×買あない) and ます on the dictionary form (×書くます). Tap distractors
 * come from here so a question tests formation, not just form names.
 */
export function formationMistakes(w: Word, form: AnyFormId): Mistake[] {
  if (w.kind === "adj") {
    const wp = adjWrongPattern(w, form as AdjFormId);
    return wp ? [{ c: wp, why: "" }] : [];
  }
  const f = form as FormId;
  const answer = conjugate(w, f);
  const out: Mistake[] = [];
  const add = (kanji: string, kana: string, why: string) => out.push({ c: { kanji, kana }, why });

  if (w.except) {
    const regular = conjugate({ ...w, except: undefined }, f);
    if (regular.kana !== answer.kana) add(regular.kanji, regular.kana, `${w.kanji} is irregular here: ${answer.kanji}, not ×${regular.kanji}.`);
  }
  const wp = wrongPattern(w, f);
  if (wp) add(wp.kanji, wp.kana, "");

  if (w.type === "godan") {
    const last = w.kana.slice(-1);
    // Godan verbs not ending in る: the ichidan ending on the ます-stem (×書きない).
    if (last !== "る" && !w.except) {
      const stem = GODAN[last]?.i;
      if (stem) {
        const pseudo = conjugate(
          { kanji: root(w.kanji) + stem + "る", kana: root(w.kana) + stem + "る", meaning: "", type: "ichidan", level: w.level },
          f
        );
        add(pseudo.kanji, pseudo.kana, `${w.kanji} is godan - an ichidan ending on its ます-stem doesn't work: ${answer.kanji}, not ×${pseudo.kanji}.`);
      }
    }
    // The wrong て/た sound change.
    const tePart = f === "te" ? "te" : f === "ta" || f === "tara" ? "ta" : null;
    if (tePart && !w.except?.te && !w.except?.ta && GODAN[last]) {
      const right = GODAN[last][tePart];
      for (const slip of ONBIN_SLIP[last] ?? []) {
        const end = (tePart === "ta" ? TE_TO_TA[slip] : slip) + (f === "tara" ? "ら" : "");
        add(
          root(w.kanji) + end,
          root(w.kana) + end,
          `${last}-verbs take ${right} in the ${tePart === "te" ? "て" : "た"}-form: ${answer.kanji}, not ×${root(w.kanji) + end}.`
        );
      }
    }
    // う-verbs: わ, not あ (×買あない).
    if (last === "う" && A_ROW_FORMS.has(f) && answer.kana[w.kana.length - 1] === "わ") {
      const tail = answer.kana.slice(w.kana.length);
      add(root(w.kanji) + "あ" + tail, root(w.kana) + "あ" + tail, `う-verbs switch to わ, not あ: ${answer.kanji}, not ×${root(w.kanji)}あ${tail}.`);
    }
  }
  // ます on the dictionary form (×書くます).
  if (f === "masu") add(w.kanji + "ます", w.kana + "ます", `ます attaches to the ます-stem, not the dictionary form: ${answer.kanji}, not ×${w.kanji}ます.`);

  // Drop anything that is actually right, and duplicates.
  const right = new Set(accepted(answer).flatMap((c) => [c.kana, c.kanji]));
  const seen = new Set<string>();
  return out.filter((m) => {
    if (right.has(m.c.kana) || right.has(m.c.kanji) || seen.has(m.c.kana)) return false;
    seen.add(m.c.kana);
    return true;
  });
}

// ---------------------------------------------------------------------------
// "How it's built": dictionary form -> stem change -> ending
// ---------------------------------------------------------------------------

export interface Breakdown {
  dict: ConjugatedForm;
  stem: ConjugatedForm;
  /** The kana ending attached to the stem ("" for godan imperatives). */
  ending: string;
  /** Sound change on the way to the stem: "る → り", "drop る", or null. */
  change: string | null;
  irregular: boolean;
}

const COMMON_END: Partial<Record<FormId, string[]>> = {
  masu: ["ます"],
  masu_nai: ["ません"],
  masu_ta: ["ました"],
  masu_nakatta: ["ませんでした"],
  nai: ["ない"],
  nakatta: ["なかった"],
  te: ["て", "で"],
  ta: ["た", "だ"],
  te_nai: ["なくて"],
  tai: ["たい"],
  tai_nai: ["たくない"],
  tara: ["たら", "だら"],
};

// Godan endings are shorter than ichidan ones (書け+ば vs 食べ+れば), so the
// suffix to peel off depends on the verb's class.
const TYPE_END: Record<Verb["type"], Partial<Record<FormId, string[]>>> = {
  godan: {
    potential: ["る"],
    passive: ["れる"],
    causative: ["せる"],
    causative_passive: ["せられる", "される"],
    volitional: ["う"],
    ba: ["ば"],
    imperative: [""],
  },
  ichidan: {
    potential: ["られる"],
    passive: ["られる"],
    causative: ["させる"],
    causative_passive: ["させられる"],
    volitional: ["よう"],
    ba: ["れば"],
    imperative: ["ろ"],
  },
  suru: {
    potential: ["できる"],
    passive: ["れる"],
    causative: ["せる"],
    causative_passive: ["せられる"],
    volitional: ["よう"],
    ba: ["れば"],
    imperative: ["ろ"],
  },
  kuru: {
    potential: ["られる"],
    passive: ["られる"],
    causative: ["させる"],
    causative_passive: ["させられる"],
    volitional: ["よう"],
    ba: ["れば"],
    imperative: ["い"],
  },
};

function describeChange(dictKana: string, stemKana: string): string | null {
  let p = 0;
  while (p < dictKana.length && p < stemKana.length && dictKana[p] === stemKana[p]) p++;
  const removed = dictKana.slice(p);
  const added = stemKana.slice(p);
  if (!removed && !added) return null;
  if (!added) return `drop ${removed}`;
  if (!removed) return `+ ${added}`;
  return `${removed} → ${added}`;
}

export function breakdown(w: Word, form: AnyFormId): Breakdown {
  const dict: ConjugatedForm = { kanji: w.kanji, kana: w.kana };
  const answer = conjugateWord(w, form);
  const irregular = isIrregularForm(w, form);

  if (w.kind === "adj") {
    const f = form as AdjFormId;
    // い-adjective polite present: the whole word plus です (高い + です).
    if (w.type === "i" && f === "adj_desu") {
      return { dict, stem: dict, ending: "です", change: null, irregular: false };
    }
    const stem = adjStem(w, f);
    const ending = adjEndings(w, f)[0];
    const change = w.type === "na" ? null : w.ii ? "いい → よ" : "drop い";
    return { dict, stem, ending, change, irregular };
  }

  const candidates = [...(COMMON_END[form as FormId] ?? TYPE_END[w.type][form as FormId] ?? [])];
  const ending = candidates.find((e) => answer.kana.endsWith(e) && answer.kanji.endsWith(e));
  if (ending === undefined || answer.kana.length === ending.length) {
    // ある → ない, する → できる: nothing of the dictionary form survives.
    return { dict, stem: answer, ending: "", change: null, irregular: true };
  }
  const stem = {
    kanji: answer.kanji.slice(0, answer.kanji.length - ending.length),
    kana: answer.kana.slice(0, answer.kana.length - ending.length),
  };
  return { dict, stem, ending, change: describeChange(w.kana, stem.kana), irregular };
}

// ---------------------------------------------------------------------------
// Identify mode: which forms look alike
// ---------------------------------------------------------------------------

const LOOKALIKES: AnyFormId[][] = [
  ["masu", "masu_nai", "masu_ta", "masu_nakatta"],
  ["nai", "nakatta", "te_nai", "tai_nai", "masu_nai"],
  ["ta", "tara", "te", "nakatta", "masu_ta"],
  ["tai", "tai_nai", "volitional"],
  ["ba", "tara", "potential", "imperative"],
  ["potential", "passive", "causative", "causative_passive"],
  ["volitional", "imperative", "potential"],
  ["adj_nai", "adj_nakatta", "adj_masen", "adj_masen_deshita"],
  ["adj_ta", "adj_tara", "adj_deshita", "adj_nakatta"],
  ["adj_te", "adj_adverb", "adj_ba"],
  ["adj_desu", "adj_masen", "adj_deshita"],
  ["adj_ba", "adj_tara"],
];

/** Forms that are easy to confuse with `form` (shared ending shapes). */
export function lookalikesOf(form: AnyFormId): Set<AnyFormId> {
  const out = new Set<AnyFormId>();
  for (const group of LOOKALIKES) {
    if (group.includes(form)) group.forEach((f) => f !== form && out.add(f));
  }
  return out;
}

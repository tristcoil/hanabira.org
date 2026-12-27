// Settings + question building for the Conjugation Dojo. Pure (Math.random
// aside) so it can be unit-tested without the page.

import { FORMS, FormId, ConjugatedForm } from "./conjugation";
import { ADJ_FORMS, AdjFormId } from "./adjectives";
import {
  ADJ_WORDS,
  AnyFormId,
  AnyFormMeta,
  VERB_WORDS,
  VerbWord,
  Word,
  accepted,
  collidingForms,
  conjugateWord,
  formMeta,
  formationMistakes,
  formsOf,
  lookalikesOf,
  wordGroup,
} from "./drill";

export type Mode = "tap" | "type" | "identify";
export type Level = "N5" | "N4" | "N3";
export type VerbGroup = "godan" | "ichidan" | "irregular";
export type AdjGroup = "i" | "na";
export type WordType = "verbs" | "adjectives" | "both";

export interface Settings {
  mode: Mode;
  levels: Level[];
  forms: FormId[];
  verbGroups: VerbGroup[];
  wordType: WordType;
  adjForms: AdjFormId[];
  adjGroups: AdjGroup[];
  romajiConvert: boolean;
  furigana: boolean;
  /** No round boundary - the original endless drill. */
  endless: boolean;
}

export const ROUND_SIZE = 20;

export const DEFAULT_SETTINGS: Settings = {
  mode: "tap",
  levels: ["N5"],
  forms: ["masu", "masu_nai", "nai", "ta", "nakatta", "te"],
  verbGroups: ["godan", "ichidan", "irregular"],
  wordType: "verbs",
  adjForms: ["adj_nai", "adj_ta", "adj_nakatta", "adj_deshita", "adj_te", "adj_adverb"],
  adjGroups: ["i", "na"],
  romajiConvert: true,
  furigana: true,
  endless: false,
};

/**
 * Validate a stored settings blob against the current app - a stale blob
 * (renamed form id, removed level) would otherwise empty the word or form
 * pool. Fields added later (word type, adjective forms, endless) default in.
 */
export function migrateSettings(parsed: unknown): Settings {
  if (!parsed || typeof parsed !== "object") return DEFAULT_SETTINGS;
  const p = parsed as Partial<Record<keyof Settings, unknown>>;
  const verbForms = new Set<string>(FORMS.map((f) => f.id));
  const adjForms = new Set<string>(ADJ_FORMS.map((f) => f.id));
  const arr = (v: unknown) => (Array.isArray(v) ? (v as unknown[]).filter((x): x is string => typeof x === "string") : []);
  const levels = arr(p.levels).filter((l) => ["N5", "N4", "N3"].includes(l)) as Level[];
  const forms = arr(p.forms).filter((f) => verbForms.has(f)) as FormId[];
  const groups = arr(p.verbGroups).filter((g) => ["godan", "ichidan", "irregular"].includes(g)) as VerbGroup[];
  const aForms = arr(p.adjForms).filter((f) => adjForms.has(f)) as AdjFormId[];
  const aGroups = arr(p.adjGroups).filter((g) => g === "i" || g === "na") as AdjGroup[];
  const s: Settings = {
    mode: p.mode === "type" || p.mode === "identify" ? p.mode : "tap",
    levels: levels.length ? levels : DEFAULT_SETTINGS.levels,
    forms: forms.length ? forms : DEFAULT_SETTINGS.forms,
    verbGroups: groups.length ? groups : DEFAULT_SETTINGS.verbGroups,
    wordType: p.wordType === "adjectives" || p.wordType === "both" ? p.wordType : "verbs",
    adjForms: aForms.length ? aForms : DEFAULT_SETTINGS.adjForms,
    adjGroups: aGroups.length ? aGroups : DEFAULT_SETTINGS.adjGroups,
    romajiConvert: typeof p.romajiConvert === "boolean" ? p.romajiConvert : true,
    furigana: typeof p.furigana === "boolean" ? p.furigana : true,
    endless: p.endless === true,
  };
  return eligibleWords(s).length > 0 ? s : { ...DEFAULT_SETTINGS, mode: s.mode, furigana: s.furigana, romajiConvert: s.romajiConvert };
}

export interface Question {
  word: Word;
  form: AnyFormMeta;
  answer: ConjugatedForm;
  /** Tap mode: shuffled, includes the answer. */
  options: ConjugatedForm[];
  /** Identify mode: shuffled form labels, includes the answer's form. */
  formChoices: AnyFormMeta[];
}

export const comboKey = (w: Word, form: AnyFormId) => `${w.kanji}|${form}`;

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The forms of `w` this session drills (selected, not skipped, unambiguous in identify mode). */
export function drillForms(w: Word, settings: Settings): AnyFormMeta[] {
  const selected = new Set<AnyFormId>(w.kind === "verb" ? settings.forms : settings.adjForms);
  return formsOf(w).filter(
    (f) => selected.has(f.id) && (settings.mode !== "identify" || collidingForms(w, f.id).length === 0)
  );
}

export function eligibleWords(settings: Settings): Word[] {
  const out: Word[] = [];
  if (settings.wordType !== "adjectives") {
    for (const v of VERB_WORDS) {
      const g = wordGroup(v) as VerbGroup;
      if (settings.levels.includes(v.level) && settings.verbGroups.includes(g) && drillForms(v, settings).length > 0) {
        out.push(v);
      }
    }
  }
  if (settings.wordType !== "verbs") {
    for (const a of ADJ_WORDS) {
      if (settings.levels.includes(a.level) && settings.adjGroups.includes(a.type) && drillForms(a, settings).length > 0) {
        out.push(a);
      }
    }
  }
  return out;
}

export function countCombos(settings: Settings, filter?: (key: string) => boolean): number {
  let n = 0;
  for (const w of eligibleWords(settings)) {
    for (const f of drillForms(w, settings)) if (!filter || filter(comboKey(w, f.id))) n++;
  }
  return n;
}

/** Up to 3 identify-mode distractors: look-alike forms first, selected forms preferred. */
function identifyChoices(w: Word, form: AnyFormMeta, settings: Settings): AnyFormMeta[] {
  const target = conjugateWord(w, form.id).kana;
  const usable = formsOf(w).filter(
    (f) => f.id !== form.id && !accepted(conjugateWord(w, f.id)).some((c) => c.kana === target)
  );
  const selected = new Set<AnyFormId>(w.kind === "verb" ? settings.forms : settings.adjForms);
  const alike = lookalikesOf(form.id);
  const tiers = [
    usable.filter((f) => alike.has(f.id) && selected.has(f.id)),
    usable.filter((f) => alike.has(f.id) && !selected.has(f.id)),
    usable.filter((f) => !alike.has(f.id) && selected.has(f.id)),
    usable.filter((f) => !alike.has(f.id) && !selected.has(f.id)),
  ];
  const picked: AnyFormMeta[] = [];
  for (const tier of tiers) {
    for (const f of shuffle(tier)) {
      if (picked.length >= 3) break;
      picked.push(f);
    }
  }
  return shuffle([form, ...picked]);
}

export interface BuildOptions {
  lastWordKanji?: string | null;
  weakMap?: Record<string, number>;
  /** Weak-verb focus: replaces the verb pool (level/group filters don't apply). */
  focusPool?: VerbWord[];
  /** Drill-missed rounds: ask exactly this combo. */
  forced?: { word: Word; form: AnyFormId };
  /** Combo keys not to ask now (already asked twice this round, or just missed). */
  avoid?: Set<string>;
}

/**
 * Combos to keep out of the next question: any combo seen twice in the last
 * `window` answers, and anything missed in the last 3 (a miss comes back, but
 * not immediately - spacing beats instant repetition).
 */
export function avoidSet(log: { word: Word; form: { id: AnyFormId }; correct: boolean }[], window = 20): Set<string> {
  const recent = log.slice(-window);
  const counts = new Map<string, number>();
  for (const e of recent) {
    const k = comboKey(e.word, e.form.id);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const out = new Set([...counts].filter(([, n]) => n >= 2).map(([k]) => k));
  for (const e of log.slice(-3)) if (!e.correct) out.add(comboKey(e.word, e.form.id));
  return out;
}

export function buildQuestion(settings: Settings, opts: BuildOptions = {}): Question {
  const { lastWordKanji = null, weakMap = {}, focusPool, avoid } = opts;
  // A missed tap-mode combo can be ambiguous as an identify question (食べられる).
  const forced =
    opts.forced && settings.mode === "identify" && collidingForms(opts.forced.word, opts.forced.form).length > 0
      ? undefined
      : opts.forced;
  let word: Word | undefined = forced?.word;
  let form: AnyFormMeta | undefined = forced ? formMeta(forced.form) : undefined;

  if (!word || !form) {
    const focused =
      settings.wordType === "adjectives" ? [] : (focusPool ?? []).filter((v) => drillForms(v, settings).length > 0);
    let pool: Word[] = focused.length > 0 ? focused : eligibleWords(settings);
    if (pool.length === 0) {
      settings = DEFAULT_SETTINGS;
      pool = eligibleWords(settings);
    }

    // Adaptive targeting: ~35% of the time revisit something answered wrong.
    const byKanji = new Map(pool.map((w) => [w.kanji, w]));
    const weakKeys = Object.keys(weakMap).filter((k) => {
      const [wk, fid] = k.split("|");
      const w = byKanji.get(wk);
      return (
        weakMap[k] > 0 &&
        wk !== lastWordKanji &&
        !avoid?.has(k) &&
        !!w &&
        drillForms(w, settings).some((f) => f.id === fid)
      );
    });
    if (weakKeys.length > 0 && Math.random() < 0.35) {
      const top = weakKeys.sort((a, b) => weakMap[b] - weakMap[a]).slice(0, 5);
      const [wk, fid] = top[Math.floor(Math.random() * top.length)].split("|");
      word = byKanji.get(wk);
      form = word ? formMeta(fid as AnyFormId) : undefined;
    }
    if (!word || !form) {
      // A few tries for a combo outside `avoid`; tiny pools fall back to anything.
      for (let attempt = 0; attempt < 30; attempt++) {
        let w = pool[Math.floor(Math.random() * pool.length)];
        if (pool.length > 1 && w.kanji === lastWordKanji) {
          w = pool[(pool.indexOf(w) + 1) % pool.length];
        }
        const forms = drillForms(w, settings);
        const f = forms[Math.floor(Math.random() * forms.length)];
        word = w;
        form = f;
        if (!avoid?.has(comboKey(w, f.id))) break;
      }
    }
  }

  const answer = conjugateWord(word!, form!.id);
  // Options are keyed and shown by kanji, so both spellings must be unique
  // (来ない/きない would render as two identical 来ない buttons).
  const takenKana = new Set(accepted(answer).map((c) => c.kana));
  const takenKanji = new Set(accepted(answer).map((c) => c.kanji));
  const fresh = (c: ConjugatedForm) => !takenKana.has(c.kana) && !takenKanji.has(c.kanji);
  const take = (c: ConjugatedForm, into: ConjugatedForm[]) => {
    takenKana.add(c.kana);
    takenKanji.add(c.kanji);
    into.push(c);
  };
  // Distractors test formation: up to two real learner mistakes (the
  // regularised exception or wrong class first), then other forms of the word.
  const distractors: ConjugatedForm[] = [];
  const [lead, ...more] = formationMistakes(word!, form!.id).map((m) => m.c);
  for (const c of [lead, ...shuffle(more)]) {
    if (c && distractors.length < 2 && fresh(c)) take(c, distractors);
  }
  for (const f of shuffle(formsOf(word!).filter((f) => f.id !== form!.id))) {
    if (distractors.length >= 3) break;
    const c = conjugateWord(word!, f.id);
    if (fresh(c)) take(c, distractors);
  }
  const options = shuffle([answer, ...distractors]);
  const formChoices = settings.mode === "identify" ? identifyChoices(word, form, settings) : [];
  return { word, form, answer, options, formChoices };
}

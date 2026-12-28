// Names the mistake in a wrong answer. Each probe re-derives a specific
// learner slip from the same conjugators the drill uses - another form of the
// word, the other verb/adjective class, a regularised exception, a kana slip -
// and fires only on an exact match. Anything no probe explains returns null:
// the UI then says a plain "Not quite" rather than guessing.

import { ConjugatedForm, conjugate, normalizeAnswer, type FormId } from "./conjugation";
import {
  AnyFormId,
  Word,
  accepted,
  conjugateWord,
  formMeta,
  formationMistakes,
  formsOf,
  wrongPatternWord,
} from "./drill";

export type MistakeKind = "exception" | "wrong_class" | "other_form" | "formation" | "usage" | "slip";

export interface Diagnosis {
  kind: MistakeKind;
  /** One line for the learner. */
  message: string;
  /** For other_form: the form(s) the learner produced instead. */
  typedForms?: AnyFormId[];
}

const matches = (input: string, c: ConjugatedForm) => input === c.kana || input === c.kanji;
const matchesAny = (input: string, c: ConjugatedForm) => accepted(c).some((a) => matches(input, a));

/** "Te-form" → "te-form", "Polite past" → "polite past". */
const lower = (label: string) => label.charAt(0).toLowerCase() + label.slice(1);

// ---- kana slips ------------------------------------------------------------

const VOICED: Record<string, string> = {
  が: "か", ぎ: "き", ぐ: "く", げ: "け", ご: "こ",
  ざ: "さ", じ: "し", ず: "す", ぜ: "せ", ぞ: "そ",
  だ: "た", ぢ: "ち", づ: "つ", で: "て", ど: "と",
  ば: "は", び: "ひ", ぶ: "ふ", べ: "へ", ぼ: "ほ",
  ぱ: "は", ぴ: "ひ", ぷ: "ふ", ぺ: "へ", ぽ: "ほ",
};
const SMALL: Record<string, string> = { ゃ: "や", ゅ: "ゆ", ょ: "よ", ぁ: "あ", ぃ: "い", ぅ: "う", ぇ: "え", ぉ: "お" };

const mapChars = (s: string, table: Record<string, string>) =>
  [...s].map((c) => table[c] ?? c).join("");
const count = (s: string, ch: string) => [...s].filter((c) => c === ch).length;

/** Deleting one long-vowel mark (う, い, お, ー) from `longer` gives `shorter`. */
function oneLongVowelApart(longer: string, shorter: string): boolean {
  if (longer.length !== shorter.length + 1) return false;
  for (let i = 0; i < longer.length; i++) {
    if ("うおいー".includes(longer[i]) && longer.slice(0, i) + longer.slice(i + 1) === shorter) {
      return true;
    }
  }
  return false;
}

function slipBetween(input: string, target: string): string | null {
  if (input === target) return null;
  if (input.replace(/っ/g, "") === target.replace(/っ/g, "")) {
    return count(target, "っ") > count(input, "っ")
      ? `Almost - a small っ is missing: ${target}`
      : `Almost - there's an extra small っ: ${target}`;
  }
  if (mapChars(input, { っ: "つ" }) === mapChars(target, { っ: "つ" })) {
    return `Almost - write a small っ, not a full-size つ: ${target}`;
  }
  if (mapChars(input, VOICED) === mapChars(target, VOICED)) {
    return `Almost - check the dakuten (゛): ${target}`;
  }
  if (mapChars(input, SMALL) === mapChars(target, SMALL)) {
    return `Almost - check the small ゃ/ゅ/ょ: ${target}`;
  }
  if (oneLongVowelApart(input, target) || oneLongVowelApart(target, input)) {
    return `Almost - check the long vowel: ${target}`;
  }
  return null;
}

// ---- probes ------------------------------------------------------------------

const SURU_POTENTIAL_TRIES = ["される", "しられる", "すれる", "しれる", "すられる", "せられる", "しえる", "すえる", "しれれる"];

function exceptionProbe(w: Word, form: AnyFormId, input: string, answer: ConjugatedForm): Diagnosis | null {
  if (w.kind === "adj") {
    // 高かったでした: the past is already in かった.
    if (w.type === "i" && form === "adj_deshita") {
      const past = conjugateWord(w, "adj_ta");
      if (input === past.kana + "でした" || input === past.kanji + "でした") {
        return {
          kind: "exception",
          message: `Double past - ${past.kanji} already carries the past, so add です: ${answer.kanji}.`,
        };
      }
    }
    return null;
  }

  if (w.except) {
    const regular = conjugate({ ...w, except: undefined }, form as FormId);
    if (regular.kana !== answer.kana && matches(input, regular)) {
      let message = `${w.kanji} is irregular here: ${answer.kanji}, not ×${regular.kanji}.`;
      if (w.except.nai) message = `ある is irregular: its negative is simply ない - ${answer.kanji}, not ×${regular.kanji}.`;
      else if (w.except.te) message = `行く is the one く-verb that takes っ: ${answer.kanji}, not ×${regular.kanji}.`;
      else if (w.except.masu) message = `Honorific verbs swap る for い before ます: ${answer.kanji}, not ×${regular.kanji}.`;
      return { kind: "exception", message };
    }
  }

  if (w.type === "kuru") {
    const k = answer.kana;
    if (input.length === k.length && input.slice(1) === k.slice(1) && "きくこ".includes(input[0]) && input[0] !== k[0]) {
      return {
        kind: "exception",
        message: `来る changes its reading: it is read ${k[0]} in this form - ${k}, not ×${input}.`,
      };
    }
  }

  if (w.type === "suru" && form === "potential" && SURU_POTENTIAL_TRIES.some((t) => input.endsWith(t))) {
    return {
      kind: "exception",
      message: `The potential of する is a different verb, できる: ${answer.kanji}.`,
    };
  }
  return null;
}

function wrongClassProbe(w: Word, form: AnyFormId, input: string, answer: ConjugatedForm): Diagnosis | null {
  const wp = wrongPatternWord(w, form);
  if (!wp || !matchesAny(input, wp)) return null;
  let message: string;
  if (w.kind === "verb") {
    message =
      w.type === "godan"
        ? `${w.kanji} is a godan verb (it only looks ichidan): ${answer.kanji}, not ×${wp.kanji}.`
        : `${w.kanji} is ichidan - drop る and add the ending: ${answer.kanji}, not ×${wp.kanji}.`;
  } else if (w.ii) {
    message = `いい conjugates from its old form よい: ${answer.kanji}, not ×${wp.kanji}.`;
  } else if (w.type === "i") {
    message =
      form === "adj_deshita"
        ? `${w.kanji} is an い-adjective - the past goes on the adjective itself: ${answer.kanji}, never ×${wp.kanji}.`
        : `${w.kanji} is an い-adjective - it changes its own ending: ${answer.kanji}, not ×${wp.kanji}.`;
  } else {
    message = `${w.kanji} is a な-adjective - the い is part of the word: ${answer.kanji}, not ×${wp.kanji}.`;
  }
  return { kind: "wrong_class", message };
}

function otherFormProbe(w: Word, form: AnyFormId, input: string, answer: ConjugatedForm): Diagnosis | null {
  const hits = formsOf(w).filter((f) => {
    if (f.id === form) return false;
    const c = conjugateWord(w, f.id);
    // A form that coincides with the target is not "another" form.
    if (accepted(c).some((a) => a.kana === answer.kana)) return false;
    return matchesAny(input, c);
  });
  if (hits.length === 0) return null;
  const target = formMeta(form);
  const named =
    hits.length === 1
      ? `the ${lower(hits[0].label)} (${hits[0].jp})`
      : `the ${hits.map((h) => lower(h.label)).join(" / ")}`;
  return {
    kind: "other_form",
    message: `That's ${named}, not the ${lower(target.label)}.`,
    typedForms: hits.map((h) => h.id),
  };
}

/** The sound-change and stem mistakes the tap distractors are built from (×書って, ×買あない). */
function formationProbe(w: Word, form: AnyFormId, input: string): Diagnosis | null {
  const hit = formationMistakes(w, form).find((m) => m.why && matches(input, m.c));
  return hit ? { kind: "formation", message: hit.why } : null;
}

/** Real Japanese, wrong job: 〜ないで for 〜なくて, and ら-dropped potentials. */
function usageProbe(w: Word, form: AnyFormId, input: string, answer: ConjugatedForm): Diagnosis | null {
  if (w.kind !== "verb") return null;
  if (form === "te_nai") {
    const nai = conjugate(w, "nai");
    if (input === nai.kana + "で" || input === nai.kanji + "で") {
      return {
        kind: "usage",
        message: `〜ないで is the "without doing" / "please don't" form; 〜なくて gives a cause or links clauses: ${answer.kanji}.`,
      };
    }
  }
  if (form === "potential" && (w.type === "ichidan" || w.type === "kuru") && answer.kana.endsWith("られる")) {
    const dropped = (s: string) => s.slice(0, -3) + "れる";
    if (input === dropped(answer.kana) || input === dropped(answer.kanji)) {
      return {
        kind: "usage",
        message: `That's the colloquial ら-dropped potential (ら抜き言葉); standard Japanese is ${answer.kanji}.`,
      };
    }
  }
  return null;
}

function slipProbe(input: string, answer: ConjugatedForm): Diagnosis | null {
  for (const a of accepted(answer)) {
    const msg = slipBetween(input, a.kana) ?? (a.kanji !== a.kana ? slipBetween(input, a.kanji) : null);
    if (msg) return { kind: "slip", message: msg };
  }
  return null;
}

/**
 * Diagnose `raw` (typed text, or the label of a picked tap option) as an
 * answer for `form` of `w`. Returns null for a correct answer and for any
 * mistake no probe can name.
 */
export function diagnose(w: Word, form: AnyFormId, raw: string): Diagnosis | null {
  if (!raw.trim()) return null;
  const input = normalizeAnswer(raw);
  const answer = conjugateWord(w, form);
  if (matchesAny(input, answer) || matchesAny(raw.trim(), answer)) return null;
  return (
    exceptionProbe(w, form, input, answer) ??
    // Before the class probe: ×食べれる is also "食べる as godan", but ら抜き is the real story.
    usageProbe(w, form, input, answer) ??
    wrongClassProbe(w, form, input, answer) ??
    otherFormProbe(w, form, input, answer) ??
    formationProbe(w, form, input) ??
    slipProbe(input, answer)
  );
}

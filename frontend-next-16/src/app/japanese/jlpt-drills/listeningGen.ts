// 聴解 (listening) question generation over the grammar example sentences -
// every example has audio (verified 2,810/2,810). Two variants:
//   meaning  (聴解):   hear the sentence, pick the correct translation;
//   dictation (聴き取り): hear the sentence, fill the blanked grammar pattern
//                        - the evidence is in the audio, unique on the market.
// See docs/JLPT_DRILLS_PRODUCTION_PLAN.md §4 D4.

import { QuizQuestion } from "@/components/quiz/types";
import { GrammarTarget, genGrammarForm, jpTitle, romajiOf } from "./grammarGen";

export const LISTENING_MEANING_LABEL = "聴解";
export const LISTENING_DICTATION_LABEL = "聴き取り";

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const contentTokens = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^a-z']+/)
      .filter((t) => t.length > 3)
  );

const tokenOverlap = (a: string, b: string): number => {
  const ta = contentTokens(a);
  let n = 0;
  for (const t of contentTokens(b)) if (ta.has(t)) n++;
  return n;
};

/** An example with audio + translation, preferring longer sentences. */
function pickAudioExample(target: GrammarTarget) {
  const pool = (target.point.examples || []).filter((ex) => ex.jp && ex.en && ex.grammar_audio);
  if (pool.length === 0) return null;
  const long = pool.filter((ex) => ex.jp.length >= 12);
  const from = long.length > 0 ? long : pool;
  return from[Math.floor(Math.random() * from.length)];
}

/** Hear the sentence, pick its meaning among same-level translations. */
export function genListeningMeaning(
  target: GrammarTarget,
  pool: GrammarTarget[]
): QuizQuestion | null {
  const example = pickAudioExample(target);
  if (!example) return null;
  const answer = example.en!;
  const candidates = shuffle(pool)
    .flatMap((t) => (t === target ? [] : t.point.examples || []))
    .filter(
      (ex) =>
        ex.en &&
        ex.en !== answer &&
        // clearly distinct meaning + visually parallel length
        tokenOverlap(ex.en, answer) <= 1 &&
        Math.abs(ex.en.length - answer.length) < answer.length * 0.6
    );
  const distractors: string[] = [];
  for (const ex of candidates) {
    if (distractors.length >= 3) break;
    if (!distractors.includes(ex.en!)) distractors.push(ex.en!);
  }
  if (distractors.length < 3) return null;
  const choices = shuffle([answer, ...distractors]).map((label, i) => ({
    id: `c${i}`,
    label,
    lang: "en" as const,
  }));
  return {
    id: "",
    itemKey: `listen:${target.point.title}`,
    modeLabel: LISTENING_MEANING_LABEL,
    prompt: {
      main: example.jp, // replaced by the audio prompt
      mainLang: "ja",
      audioSrc: example.grammar_audio,
      sub: "何と言いましたか。",
    },
    choices,
    correctId: choices.find((c) => c.label === answer)!.id,
    feedback: {
      title: example.jp,
      titleSub: romajiOf(target.point.title),
      meaning: example.en,
      audioSrc: example.grammar_audio,
      link: {
        href: `/japanese/grammarpoint/${encodeURIComponent(target.point.title)}`,
        label: `${jpTitle(target.point.title)} - Grammar point →`,
      },
    },
  };
}

/** Hear the sentence, fill the blanked pattern - D3 distractors, audio evidence. */
export function genListeningDictation(
  target: GrammarTarget,
  pool: GrammarTarget[]
): QuizQuestion | null {
  const base = genGrammarForm(target, pool);
  if (!base || !base.feedback.audioSrc) return null;
  return {
    ...base,
    itemKey: `listen:${target.point.title}`,
    modeLabel: LISTENING_DICTATION_LABEL,
    prompt: {
      main: base.prompt.main,
      mainLang: "ja",
      audioSrc: base.feedback.audioSrc,
      sub: base.prompt.main, // the blanked transcript, shown under the audio
      hint: base.prompt.hint,
    },
  };
}

/** Alternate the two variants across the session. */
export function generateListeningSession(
  pool: GrammarTarget[],
  count: number,
  targets?: GrammarTarget[]
): QuizQuestion[] {
  const from = shuffle(targets?.length ? targets : pool);
  const questions: QuizQuestion[] = [];
  let variant = 0;
  for (const t of from) {
    if (questions.length >= count) break;
    const gens =
      variant % 2 === 0
        ? [genListeningMeaning, genListeningDictation]
        : [genListeningDictation, genListeningMeaning];
    for (const gen of gens) {
      const q = gen(t, pool);
      if (q) {
        q.id = `q${questions.length}-${t.point.title}-listen`;
        questions.push(q);
        variant++;
        break;
      }
    }
  }
  return questions;
}

/** Targets usable by at least one listening variant (availability count). */
export const listeningTargets = (index: GrammarTarget[]): GrammarTarget[] =>
  index.filter((t) =>
    (t.point.examples || []).some((ex) => ex.jp && ex.en && ex.grammar_audio)
  );

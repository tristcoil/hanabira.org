// 模試 (mock exam) assembly + scoring - real JLPT mondai structure over the
// site's question generators. Question counts follow the official guideline
// numbers (docs/JLPT_DRILLS_PRODUCTION_PLAN.md §4 D5); scaled scores are
// clearly-labeled estimates. 用法・文章の文法・読解 await content waves.

import { QuizQuestion, SessionResult } from "@/components/quiz/types";
import { ScrambleItem } from "@/components/quiz/ScrambleRound";
import { DrillLevel } from "./drillData";
import { GrammarTarget, generateGrammarSession } from "./grammarGen";
import { generateListeningSession } from "./listeningGen";
import { HyokiContext, generateHyokiSession } from "./hyokiGen";
import { scrambleItemsFor } from "./scrambleGen";
import {
  GenContext as VocabCtx,
  generateSession as generateVocabSession,
} from "../vocab-quiz/vocabQuestionGen";
import {
  GenContext as KanjiCtx,
  generateSession as generateKanjiSession,
} from "../kanji-quiz/kanjiQuestionGen";

export type SectionId = "moji" | "bunpou" | "choukai";

export const SECTION_LABELS: Record<SectionId, string> = {
  moji: "文字・語彙",
  bunpou: "文法",
  choukai: "聴解",
};

type MondaiId =
  | "yomi"
  | "hyoki"
  | "cloze"
  | "iikae"
  | "keishiki"
  | "kumitate"
  | "choukai";

const MONDAI_META: Record<MondaiId, { label: string; section: SectionId }> = {
  yomi: { label: "漢字読み", section: "moji" },
  hyoki: { label: "表記", section: "moji" },
  cloze: { label: "文脈規定", section: "moji" },
  iikae: { label: "言い換え類義", section: "moji" },
  keishiki: { label: "文法形式の判断", section: "bunpou" },
  kumitate: { label: "文の組み立て", section: "bunpou" },
  choukai: { label: "聴解", section: "choukai" },
};

// Official guideline question counts per level (full-length exam).
const BLUEPRINTS: Record<DrillLevel, [MondaiId, number][]> = {
  N5: [["yomi", 7], ["hyoki", 5], ["cloze", 6], ["iikae", 3], ["keishiki", 9], ["kumitate", 4], ["choukai", 6]],
  N4: [["yomi", 7], ["hyoki", 5], ["cloze", 8], ["iikae", 4], ["keishiki", 13], ["kumitate", 4], ["choukai", 8]],
  N3: [["yomi", 8], ["hyoki", 6], ["cloze", 11], ["iikae", 5], ["keishiki", 13], ["kumitate", 5], ["choukai", 9]],
  N2: [["keishiki", 12], ["choukai", 9]],
  N1: [["keishiki", 10], ["choukai", 9]],
};

const SECONDS_PER_QUESTION = 30;

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** ★-format MCQ projection of a scramble item (exam sessions stay MCQ). */
export function toStarQuestion(item: ScrambleItem): QuizQuestion {
  const answer = item.pieces[2];
  const choices = shuffle([...item.pieces]).map((label, i) => ({
    id: `c${i}`,
    label,
    lang: "ja" as const,
  }));
  return {
    id: "",
    itemKey: `scramble:${item.id}`,
    modeLabel: MONDAI_META.kumitate.label,
    prompt: {
      main: `＿＿＿　＿＿＿　＿★＿　＿＿＿${item.suffix || ""}`,
      mainLang: "ja",
      // Exam mode suppresses hints, so the translation must live in the
      // always-visible sub line - four bare blanks are unanswerable.
      sub: `★に入る最もよいものを選んでください。 - "${item.translation}"`,
      hint: item.translation,
    },
    choices,
    correctId: choices.find((c) => c.label === answer)!.id,
    feedback: {
      title: item.pieces.join("") + (item.suffix || ""),
      meaning: item.translation,
      audioSrc: item.audio,
    },
  };
}

export interface ExamDeps {
  grammarIndex: GrammarTarget[];
  /** N5–N3 only - null degrades the blueprint to grammar + listening. */
  hyokiCtx: HyokiContext | null;
  vocabCtx: VocabCtx | null;
  kanjiCtx: KanjiCtx | null;
}

export interface ExamBuild {
  questions: QuizQuestion[];
  /** question id → mondai id (stable: exam mode never re-queues). */
  mondaiOf: Map<string, MondaiId>;
  timeLimitSec: number;
  /** Mondai that produced fewer questions than the blueprint asked for. */
  short: string[];
}

export function buildExam(level: DrillLevel, deps: ExamDeps, full: boolean): ExamBuild {
  const questions: QuizQuestion[] = [];
  const mondaiOf = new Map<string, MondaiId>();
  const short: string[] = [];

  for (const [mondai, fullCount] of BLUEPRINTS[level]) {
    const count = full ? fullCount : Math.ceil(fullCount / 2);
    let qs: QuizQuestion[] = [];
    switch (mondai) {
      case "yomi":
        if (deps.kanjiCtx) {
          qs = generateKanjiSession(deps.kanjiCtx, "reading", count * 2)
            .filter((q) => q.modeLabel === "漢字読み")
            .slice(0, count);
        }
        break;
      case "hyoki":
        if (deps.hyokiCtx) qs = generateHyokiSession(deps.hyokiCtx, count);
        break;
      case "cloze":
        if (deps.vocabCtx) qs = generateVocabSession(deps.vocabCtx, "cloze", count);
        break;
      case "iikae":
        if (deps.vocabCtx) qs = generateVocabSession(deps.vocabCtx, "synonym", count);
        break;
      case "keishiki":
        qs = generateGrammarSession(deps.grammarIndex, count);
        break;
      case "kumitate":
        qs = shuffle(scrambleItemsFor(level)).slice(0, count).map(toStarQuestion);
        break;
      case "choukai":
        qs = generateListeningSession(deps.grammarIndex, count);
        break;
    }
    if (qs.length < count) short.push(MONDAI_META[mondai].label);
    for (const q of qs) {
      q.id = `x${questions.length}-${q.itemKey}`;
      mondaiOf.set(q.id, mondai);
      questions.push(q);
    }
  }

  return {
    questions,
    mondaiOf,
    timeLimitSec: questions.length * SECONDS_PER_QUESTION,
    short,
  };
}

// ---------------------------------------------------------------------------
// Scoring - JLPT-style scaled estimates (0–60 per section, 0–180 overall),
// sectional pass line 19/60, overall pass mark per level. Estimates only:
// the real scale is IRT-equated and includes reading.
// ---------------------------------------------------------------------------

// Official overall pass marks: N5 is 80/180 (not 90).
const OVERALL_PASS: Record<DrillLevel, number> = {
  N5: 80, N4: 90, N3: 95, N2: 90, N1: 100,
};
export const SECTION_PASS = 19;

export interface SectionScore {
  id: SectionId;
  label: string;
  correct: number;
  total: number;
  scaled: number; // 0–60 estimate
  pass: boolean;
}

export interface MondaiScore {
  label: string;
  correct: number;
  total: number;
}

export interface ExamScore {
  sections: SectionScore[];
  mondai: MondaiScore[];
  overallScaled: number; // 0–180 estimate
  overallPassMark: number;
  passed: boolean;
}

export function scoreExam(
  results: SessionResult[],
  mondaiOf: Map<string, MondaiId>,
  level: DrillLevel
): ExamScore {
  const bySection = new Map<SectionId, { correct: number; total: number }>();
  const byMondai = new Map<MondaiId, { correct: number; total: number }>();
  for (const r of results) {
    const mondai = mondaiOf.get(r.question.id);
    if (!mondai) continue;
    const section = MONDAI_META[mondai].section;
    const s = bySection.get(section) || { correct: 0, total: 0 };
    s.total++;
    if (r.firstTryCorrect) s.correct++;
    bySection.set(section, s);
    const m = byMondai.get(mondai) || { correct: 0, total: 0 };
    m.total++;
    if (r.firstTryCorrect) m.correct++;
    byMondai.set(mondai, m);
  }

  const sections: SectionScore[] = [...bySection.entries()].map(([id, s]) => {
    const scaled = Math.round((s.correct / s.total) * 60);
    return {
      id,
      label: SECTION_LABELS[id],
      correct: s.correct,
      total: s.total,
      scaled,
      pass: scaled >= SECTION_PASS,
    };
  });
  const mondai: MondaiScore[] = [...byMondai.entries()].map(([id, m]) => ({
    label: MONDAI_META[id].label,
    ...m,
  }));

  // Overall derives from the per-section scaled scores (each section weighs
  // its full 60, as on the real exam), normalized to /180 for levels whose
  // drill exam covers fewer than 3 sections (N2/N1 have no 文字・語彙 yet).
  const sectionSum = sections.reduce((sum, s) => sum + s.scaled, 0);
  const overallScaled = sections.length
    ? Math.round((sectionSum * 180) / (sections.length * 60))
    : 0;
  const overallPassMark = OVERALL_PASS[level];
  const passed =
    overallScaled >= overallPassMark && sections.every((s) => s.pass);

  return { sections, mondai, overallScaled, overallPassMark, passed };
}

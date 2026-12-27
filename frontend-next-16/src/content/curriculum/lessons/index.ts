import type { LessonCloze, LessonUnitContent, LessonVocab } from "./types";
import { langOfUnit, type PathLang } from "../registry";
import { UNIT_1_1 } from "./u1-1";
import { UNIT_1_2 } from "./u1-2";
import { UNIT_1_3 } from "./u1-3";
import { UNIT_1_4 } from "./u1-4";
import { UNIT_1_5 } from "./u1-5";
import { UNIT_1_6 } from "./u1-6";
import { UNIT_1_7 } from "./u1-7";
import { UNIT_1_8 } from "./u1-8";
import { UNIT_1_9 } from "./u1-9";
import { UNIT_1_10 } from "./u1-10";
import { UNIT_1_11 } from "./u1-11";
import { UNIT_1_12 } from "./u1-12";
import { UNIT_2_1 } from "./u2-1";
import { UNIT_2_2 } from "./u2-2";
import { UNIT_2_3 } from "./u2-3";
import { UNIT_2_4 } from "./u2-4";
import { UNIT_2_5 } from "./u2-5";
import { UNIT_2_6 } from "./u2-6";
import { UNIT_2_7 } from "./u2-7";
import { UNIT_2_8 } from "./u2-8";
import { UNIT_2_9 } from "./u2-9";
import { UNIT_2_10 } from "./u2-10";
import { UNIT_2_11 } from "./u2-11";
import { UNIT_2_12 } from "./u2-12";
import { UNIT_2_13 } from "./u2-13";
import { UNIT_2_14 } from "./u2-14";
import { UNIT_2_15 } from "./u2-15";
import { UNIT_2_16 } from "./u2-16";
import { UNIT_2_17 } from "./u2-17";
import { UNIT_2_18 } from "./u2-18";
import { UNIT_2_19 } from "./u2-19";
import { UNIT_2_20 } from "./u2-20";
import { UNIT_2_21 } from "./u2-21";
import { UNIT_2_22 } from "./u2-22";
import { UNIT_2_23 } from "./u2-23";
import { UNIT_2_6K } from "./u2-6k";
import { UNIT_2_12K } from "./u2-12k";
import { UNIT_2_18K } from "./u2-18k";
import { UNIT_4_1 } from "./u4-1";
import { UNIT_4_2 } from "./u4-2";
import { UNIT_4_3 } from "./u4-3";
import { UNIT_4_4 } from "./u4-4";
import { UNIT_4_5 } from "./u4-5";
import { UNIT_4_6 } from "./u4-6";
import { UNIT_4_7 } from "./u4-7";
import { UNIT_4_8 } from "./u4-8";
import { UNIT_4_9 } from "./u4-9";
import { UNIT_4_10 } from "./u4-10";
import { UNIT_4_11 } from "./u4-11";
import { UNIT_4_12 } from "./u4-12";
import { UNIT_4_13 } from "./u4-13";
import { UNIT_4_14 } from "./u4-14";
import { UNIT_4_15 } from "./u4-15";

export const STAGE1_LESSONS: LessonUnitContent[] = [
  UNIT_1_1,
  UNIT_1_2,
  UNIT_1_3,
  UNIT_1_4,
  UNIT_1_5,
  UNIT_1_6,
  UNIT_1_7,
  UNIT_1_8,
  UNIT_1_9,
  UNIT_1_10,
  UNIT_1_11,
  UNIT_1_12,
];

export const STAGE2_LESSONS: LessonUnitContent[] = [
  UNIT_2_1,
  UNIT_2_2,
  UNIT_2_3,
  UNIT_2_4,
  UNIT_2_5,
  UNIT_2_6,
  UNIT_2_6K,
  UNIT_2_7,
  UNIT_2_8,
  UNIT_2_9,
  UNIT_2_10,
  UNIT_2_11,
  UNIT_2_12,
  UNIT_2_12K,
  UNIT_2_13,
  UNIT_2_14,
  UNIT_2_15,
  UNIT_2_16,
  UNIT_2_17,
  UNIT_2_18,
  UNIT_2_18K,
  UNIT_2_19,
  UNIT_2_20,
  UNIT_2_21,
  UNIT_2_22,
  UNIT_2_23,
];

export const STAGE4_LESSONS: LessonUnitContent[] = [
  UNIT_4_1,
  UNIT_4_2,
  UNIT_4_3,
  UNIT_4_4,
  UNIT_4_5,
  UNIT_4_6,
  UNIT_4_7,
  UNIT_4_8,
  UNIT_4_9,
  UNIT_4_10,
  UNIT_4_11,
  UNIT_4_12,
  UNIT_4_13,
  UNIT_4_14,
  UNIT_4_15,
];

export const JA_LESSONS: LessonUnitContent[] = [
  ...STAGE1_LESSONS,
  ...STAGE2_LESSONS,
  ...STAGE4_LESSONS,
];

export const ALL_LESSONS: LessonUnitContent[] = JA_LESSONS;

export const getLessonContent = (unitId: string): LessonUnitContent | undefined =>
  ALL_LESSONS.find((u) => u.id === unitId);

/** Lesson language - the unit-id prefix says it (see registry.ts). */
export const lessonLang = (unitId: string): PathLang => langOfUnit(unitId);

/**
 * The path's lesson stages in teaching order, keyed by the unit-id stage
 * prefix ("1" → Stage 1).
 * Stages made only of tool steps (kana, readers, videos) carry no lessons.
 */
const STAGES: Record<PathLang, [string, LessonUnitContent[]][]> = {
  ja: [
    ["1", STAGE1_LESSONS],
    ["2", STAGE2_LESSONS],
    ["4", STAGE4_LESSONS],
  ],
};

const stageIndex = (unitId: string): { lang: PathLang; idx: number } => {
  const lang = lessonLang(unitId);
  const prefix = unitId.split(".")[0];
  return { lang, idx: STAGES[lang].findIndex(([p]) => p === prefix) };
};

/** The lesson list of the stage a unit belongs to ("1.x" → Stage 1). */
export function stageLessons(unitId: string): LessonUnitContent[] {
  const { lang, idx } = stageIndex(unitId);
  return idx >= 0 ? STAGES[lang][idx][1] : [];
}

/** The lessons of one stage by its manifest id ("s1", "s2") - test-outs. */
export function lessonsOfStage(stageId: string): LessonUnitContent[] {
  const prefix = stageId.replace(/s(?=\d+$)/, "");
  for (const stages of Object.values(STAGES)) {
    const hit = stages.find(([p]) => p === prefix);
    if (hit) return hit[1];
  }
  return [];
}

/** Level tag for a unit's words (familiarity/SRS writes). */
export const unitLevelTag = (unitId: string): string =>
  unitId.startsWith("4.") ? "JLPT_N4" : "JLPT_N5";

/** Vocab from all units before `unitId` in its stage - the review pool.
 *  Later stages additionally reach back into all earlier stages of the SAME language. */
export function earlierVocab(unitId: string): LessonVocab[] {
  const { lang, idx } = stageIndex(unitId);
  if (idx < 0) return [];
  const stage = STAGES[lang][idx][1];
  const at = stage.findIndex((u) => u.id === unitId);
  if (at < 0) return [];
  const prior = STAGES[lang].slice(0, idx).flatMap(([, lessons]) => lessons);
  return [...prior, ...stage.slice(0, at)].flatMap((u) => u.vocab);
}

/** Cloze items from earlier units in the same stage - checkpoint/exam drills. */
export function earlierCloze(unitId: string): LessonCloze[] {
  const stage = stageLessons(unitId);
  const idx = stage.findIndex((u) => u.id === unitId);
  if (idx <= 0) return [];
  return stage.slice(0, idx).flatMap((u) => u.cloze);
}

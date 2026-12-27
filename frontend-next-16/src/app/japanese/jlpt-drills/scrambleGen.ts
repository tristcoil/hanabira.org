// 文の組み立て session building over the authored scramble bank
// (src/data/jlpt/scramble_bank_japanese.json - validated by
// scripts/jlpt-drills/validate-scramble-bank.mjs, authored per
// docs/JLPT_DRILLS_PRODUCTION_PLAN.md §4 D1).

import bankRaw from "@/data/jlpt/scramble_bank_japanese.json";
import { QuizQuestion } from "@/components/quiz/types";
import { ScrambleItem } from "@/components/quiz/ScrambleRound";
import { DrillLevel } from "./drillData";

export const SCRAMBLE_MODE_LABEL = "組み立て";

const bank = bankRaw as ScrambleItem[];

export function scrambleItemsFor(level: DrillLevel): ScrambleItem[] {
  return bank.filter((item) => item.level === level);
}

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export function generateScrambleSession(
  level: DrillLevel,
  count: number,
  targets?: ScrambleItem[]
): ScrambleItem[] {
  return shuffle(targets?.length ? targets : scrambleItemsFor(level)).slice(0, count);
}

/** ResultsScreen row projection: sentence + translation (+ audio). */
export function toResultQuestion(item: ScrambleItem): QuizQuestion {
  return {
    id: item.id,
    itemKey: `scramble:${item.id}`,
    modeLabel: SCRAMBLE_MODE_LABEL,
    prompt: { main: item.pieces.join("") + (item.suffix || ""), mainLang: "ja" },
    choices: [{ id: "c0", label: item.translation, lang: "en" }],
    correctId: "c0",
    feedback: {
      title: item.pieces.join("") + (item.suffix || ""),
      meaning: item.translation,
      audioSrc: item.audio,
    },
  };
}

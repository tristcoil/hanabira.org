"use client";

/**
 * The grammar point page's quiz and cloze, wired to the learner's grammar
 * knowledge (Knowledge Everywhere T-GRAMMARPOINT, JG-03):
 *  - every first-try answer is grammar practice evidence
 *    (logGrammarPractice -> grammarQuiz.<title>), signed in only;
 *  - finishing a section counts toward the day's activity (track-activity
 *    "grammar") and rates the point's SRS card only when it is due now, so
 *    practising on the page never reschedules a card early.
 * Signed out the sections behave exactly as before.
 */
import { useCallback, useRef } from "react";
import { useUser } from "@/lib/localUser";
import GrammarQuiz, { type QuizItem } from "@/components/GrammarQuiz";
import GrammarCloze, { type ClozeItem } from "@/components/GrammarCloze";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { rateGrammarSrs } from "@/components/grammar-quiz/srsRating";
import { newTally, tallyAnswer, tallyRatio, type PracticeTally } from "./practiceTally";

type Section = "quiz" | "cloze";

export default function GrammarPractice({
  title,
  p_tag,
  s_tag,
  quizItems,
  clozeItems,
}: {
  title: string;
  /** The point's JLPT deck tag; without it the SRS card is never rated. */
  p_tag?: string;
  s_tag?: string;
  quizItems: QuizItem[];
  clozeItems: ClozeItem[];
}) {
  useUser();
  const tallies = useRef<Record<Section, PracticeTally>>({
    quiz: newTally(quizItems.length),
    cloze: newTally(clozeItems.length),
  });

  const finish = useCallback(
    async (t: PracticeTally) => {
      let token = "";
      try {
        token = pickBestToken(await fetchTokensCached());
      } catch {
        return;
      }
      if (!token) return;
      makeAuthenticatedRequest("POST", "/f-api/v1/track-activity", token, {
        activityType: "grammar",
        count: t.total,
      }).catch(() => {});
      if (p_tag) rateGrammarSrs(token, { title, p_tag, s_tag }, tallyRatio(t), { onlyIfDue: true }).catch(() => {});
    },
    [title, p_tag, s_tag]
  );

  const answered = useCallback(
    (section: Section) => (correct: boolean) => {
      vocabularyActivityLogger.logGrammarPractice(title, correct, { lang: "ja" });
      const { next, justFinished } = tallyAnswer(tallies.current[section], correct);
      tallies.current[section] = next;
      if (justFinished) void finish(next);
    },
    [title, finish]
  );

  return (
    <>
      <GrammarQuiz items={quizItems} onAnswered={answered("quiz")} />
      <GrammarCloze items={clozeItems} onAnswered={answered("cloze")} />
    </>
  );
}

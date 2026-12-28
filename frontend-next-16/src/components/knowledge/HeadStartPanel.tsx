"use client";

/**
 * Head start - bulk-declare what you already know (BEST_ON_MARKET_INSIGHTS §7).
 *
 * The coverage engine rewards clicking and punishes competence: an advanced
 * learner arrives, their profile is empty, every chip says 0%, and the only
 * cure was thousands of taps. This panel gives them three honest shortcuts:
 *
 *   1. a 2-minute calibration quiz (the recommended path - it *measures*),
 *   2. a frequency slider with live library-coverage preview,
 *   3. JLPT level buttons (the familiar coarse lever),
 *
 * plus the batch list with one-click undo. Every commit is additive-only
 * (skipExisting) so an assumption never overwrites a hand-set status, and the
 * explicit-"unknown" declaration always beats an import.
 *
 * Bonsai: three quiet option rows; whatever the learner engages with expands.
 * The one hero moment is the post-commit reveal - "you now understand ~72% of
 * our library" - because that number is the entire point of the feature.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useUser } from "@/lib/localUser";
import {
  RocketLaunchIcon,
  AcademicCapIcon,
  AdjustmentsHorizontalIcon,
  SparklesIcon,
  ArrowUturnLeftIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import { getTokens } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import {
  commitBulkKnown,
  fetchCalibrationSample,
  fetchFrequencyPreview,
  fetchFrequencyWords,
  fetchJlptWords,
  listBatches,
  makeBatchId,
  refreshCoverageSnapshot,
  undoBatch,
  type BulkBatch,
  type CalibrationWord,
  type FrequencyPreview,
} from "@/features/knowledge/headStart";
import {
  fitCalibration,
  type CalibrationAnswer,
} from "@/features/knowledge/vocabCalibration";

const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;

type Mode = null | "calibrate" | "frequency" | "jlpt";

export default function HeadStartPanel({
  onCommitted,
}: {
  /** Called after any successful commit/undo so the host page can refresh. */
  onCommitted?: () => void;
}) {
  const { user } = useUser();
  const { showToast } = useToast();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [batches, setBatches] = useState<BulkBatch[]>([]);
  const [reveal, setReveal] = useState<{ marked: number; libraryPct: number | null } | null>(null);

  // Frequency slider state
  const [topN, setTopN] = useState(2000);
  const [preview, setPreview] = useState<FrequencyPreview | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Calibration quiz state
  const [quiz, setQuiz] = useState<CalibrationWord[] | null>(null);
  const [quizMaxRank, setQuizMaxRank] = useState(12000);
  const [quizIndex, setQuizIndex] = useState(0);
  const [answers, setAnswers] = useState<CalibrationAnswer[]>([]);
  const [quizResult, setQuizResult] = useState<number | null>(null);

  // JLPT state
  const [levels, setLevels] = useState<Set<string>>(new Set());

  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  const refreshBatches = useCallback(() => {
    if (!tokens.idToken) return;
    listBatches(tokens.idToken).then(setBatches).catch(() => {});
  }, [tokens.idToken]);

  useEffect(refreshBatches, [refreshBatches]);

  // Debounced live preview while the slider moves.
  useEffect(() => {
    if (mode !== "frequency" && quizResult === null) return;
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => {
      fetchFrequencyPreview(topN).then(setPreview);
    }, 250);
    return () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
    };
  }, [topN, mode, quizResult]);

  const finishCommit = useCallback(
    async (marked: number, skipped: number) => {
      const libraryPct = await refreshCoverageSnapshot(tokens.idToken);
      setReveal({ marked, libraryPct });
      setMode(null);
      setQuiz(null);
      setQuizResult(null);
      refreshBatches();
      onCommitted?.();
      showToast({
        type: "success",
        message: `${marked.toLocaleString()} words marked as known`,
        description:
          skipped > 0
            ? `${skipped} kept the status you had already set by hand.`
            : "Undo anytime from the imports list below.",
        duration: 7000,
      });
    },
    [tokens.idToken, refreshBatches, onCommitted, showToast]
  );

  const commitFrequency = useCallback(
    async (n: number, label: string, prefix: string) => {
      if (!tokens.idToken || busy) return;
      setBusy(true);
      try {
        const words = await fetchFrequencyWords(n);
        const res = await commitBulkKnown(
          tokens.idToken,
          words,
          makeBatchId(prefix),
          label
        );
        await finishCommit(res.updated, res.skippedExisting);
      } catch {
        showToast({
          type: "error",
          message: "Could not mark those words",
          description: "The frequency corpus may not be built yet - try the JLPT buttons.",
          duration: 10000,
        });
      } finally {
        setBusy(false);
      }
    },
    [tokens.idToken, busy, finishCommit, showToast]
  );

  const commitJlpt = useCallback(async () => {
    if (!tokens.idToken || busy || levels.size === 0) return;
    setBusy(true);
    try {
      const lists = await Promise.all([...levels].map(fetchJlptWords));
      const words = [...new Set(lists.flat())];
      const sorted = [...levels].sort().reverse().join("+"); // N5+N4+N3
      const res = await commitBulkKnown(
        tokens.idToken,
        words,
        makeBatchId("jlpt"),
        `JLPT ${sorted} vocabulary`
      );
      await finishCommit(res.updated, res.skippedExisting);
    } catch {
      showToast({
        type: "error",
        message: "Could not fetch the JLPT lists",
        description: "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setBusy(false);
    }
  }, [tokens.idToken, busy, levels, finishCommit, showToast]);

  const startQuiz = useCallback(async () => {
    setMode("calibrate");
    setQuizResult(null);
    setAnswers([]);
    setQuizIndex(0);
    const data = await fetchCalibrationSample();
    if (!data) {
      setQuiz(null);
      showToast({
        type: "info",
        message: "Calibration needs the frequency corpus",
        description: "It has not been built on this server yet - use the JLPT buttons instead.",
        duration: 10000,
      });
      setMode(null);
      return;
    }
    // Shuffle so band order gives nothing away.
    setQuiz([...data.sample].sort(() => Math.random() - 0.5));
    setQuizMaxRank(data.maxRank);
  }, [showToast]);

  const answerQuiz = useCallback(
    (known: boolean) => {
      if (!quiz) return;
      const next = [...answers, { rank: quiz[quizIndex].rank, known }];
      setAnswers(next);
      if (quizIndex + 1 < quiz.length) {
        setQuizIndex(quizIndex + 1);
      } else {
        const fit = fitCalibration(next, quizMaxRank);
        setQuizResult(fit.recommendedTopN);
        setTopN(Math.max(200, fit.recommendedTopN || 200));
      }
    },
    [quiz, quizIndex, answers, quizMaxRank]
  );

  const handleUndo = useCallback(
    async (batch: BulkBatch) => {
      if (!tokens.idToken || busy) return;
      setBusy(true);
      try {
        const removed = await undoBatch(tokens.idToken, batch.batchId);
        refreshBatches();
        onCommitted?.();
        setReveal(null);
        showToast({
          type: "info",
          message: `Removed ${removed.toLocaleString()} words`,
          description: "Words you later demoted by hand kept their status.",
          duration: 7000,
        });
      } finally {
        setBusy(false);
      }
    },
    [tokens.idToken, busy, refreshBatches, onCommitted, showToast]
  );


  const optionRow = (
    key: Exclude<Mode, null>,
    Icon: typeof SparklesIcon,
    title: string,
    body: string,
    onClick: () => void
  ) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e] ${
        mode === key ? "bg-indigo-50 dark:bg-[#5e81ac]/30" : ""
      }`}
    >
      <Icon className="w-5 h-5 mt-0.5 shrink-0 text-gray-400 dark:text-[#81a1c1]" />
      <span className="min-w-0">
        <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4]">
          {title}
        </span>
        <span className="block text-sm text-gray-600 dark:text-[#d8dee9]">{body}</span>
      </span>
    </button>
  );

  return (
    <div
      id="head-start"
      className="scroll-mt-24 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden"
    >
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <RocketLaunchIcon className="w-5 h-5 mr-2" />
          Head start
        </h3>
        <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
          Already know Japanese? Tell us your level once instead of clicking every
          word. Marking a word wrong later always overrides this.
        </p>
      </div>

      {/* The hero moment: what the import just bought. */}
      {reveal && (
        <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
          <div className="flex flex-col items-center justify-center bg-gray-50 dark:bg-[#2e3440] rounded-lg p-6">
            {reveal.libraryPct !== null ? (
              <>
                <div className="text-5xl font-bold text-gray-900 dark:text-[#eceff4] tabular-nums">
                  {Math.round(reveal.libraryPct)}%
                </div>
                <p className="mt-2 text-sm text-center text-gray-700 dark:text-[#d8dee9]">
                  of the Japanese spoken across our library, you now understand.
                </p>
              </>
            ) : (
              <p className="text-sm text-center text-gray-700 dark:text-[#d8dee9]">
                <CheckCircleIcon className="w-5 h-5 inline mr-1 text-green-700 dark:text-[#a3be8c]" />
                {reveal.marked.toLocaleString()} words marked as known.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
        {optionRow(
          "calibrate",
          SparklesIcon,
          "2-minute estimate (recommended)",
          "Answer know / don't know for ~35 sampled words - we fit your level and mark what's safely below it.",
          startQuiz
        )}

        {mode === "calibrate" && quiz && quizResult === null && (
          <div className="px-4 py-6 sm:px-6 bg-gray-50 dark:bg-[#2e3440]">
            <div className="flex flex-col items-center">
              <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-3 tabular-nums">
                {quizIndex + 1} / {quiz.length}
              </p>
              <div className="text-6xl font-bold mb-6 text-gray-900 dark:text-[#eceff4]">
                {quiz[quizIndex].word}
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => answerQuiz(false)}
                  className="px-5 py-2 rounded-md text-sm font-medium border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                >
                  Don&apos;t know
                </button>
                <button
                  type="button"
                  onClick={() => answerQuiz(true)}
                  className="px-5 py-2 rounded-md text-sm font-medium text-white shadow-sm bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                >
                  I know it
                </button>
              </div>
              <p className="mt-4 text-xs text-gray-400 dark:text-[#81a1c1] italic">
                Meaning and reading both come to mind? That counts as knowing.
              </p>
            </div>
          </div>
        )}

        {mode === "calibrate" && quizResult !== null && (
          <div className="px-4 py-5 sm:px-6 bg-gray-50 dark:bg-[#2e3440]">
            {quizResult === 0 ? (
              <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
                Nothing safe to assume yet - and that is fine. The guided path and
                Quick Vocab build your profile word by word.
              </p>
            ) : (
              <>
                <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
                  Estimate: you reliably know about the{" "}
                  <span className="font-semibold text-gray-900 dark:text-[#eceff4] tabular-nums">
                    top {topN.toLocaleString()}
                  </span>{" "}
                  most common words
                  {preview?.ready && preview.predictedPct !== undefined && (
                    <>
                      {" "}- roughly{" "}
                      <span className="font-semibold text-gray-900 dark:text-[#eceff4]">
                        {Math.round(preview.predictedPct)}%
                      </span>{" "}
                      of our library
                    </>
                  )}
                  . Adjust if it feels off:
                </p>
                <input
                  type="range"
                  min={200}
                  max={8000}
                  step={100}
                  value={topN}
                  onChange={(e) => setTopN(Number(e.target.value))}
                  className="mt-3 w-full accent-indigo-600 dark:accent-[#88c0d0]"
                  aria-label="Adjust assumed vocabulary size"
                />
                {preview?.ready && (preview.boundarySample?.length ?? 0) > 0 && (
                  <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">
                    Words near the cut: {preview.boundarySample!.join("、")}
                  </p>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    commitFrequency(
                      topN,
                      `Calibrated estimate (top ${topN.toLocaleString()})`,
                      "calib"
                    )
                  }
                  className={`mt-4 inline-flex items-center px-4 py-2 rounded-md text-sm font-medium shadow-sm ${
                    busy
                      ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                      : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                  }`}
                >
                  {busy ? "Marking…" : `Mark top ${topN.toLocaleString()} as known`}
                </button>
              </>
            )}
          </div>
        )}

        {optionRow(
          "frequency",
          AdjustmentsHorizontalIcon,
          "Frequency slider",
          "Assume the N most common words in our media corpus, with a live preview of what that unlocks.",
          () => setMode(mode === "frequency" ? null : "frequency")
        )}

        {mode === "frequency" && (
          <div className="px-4 py-5 sm:px-6 bg-gray-50 dark:bg-[#2e3440]">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-gray-700 dark:text-[#d8dee9]">
                Top{" "}
                <span className="font-semibold text-gray-900 dark:text-[#eceff4] tabular-nums">
                  {topN.toLocaleString()}
                </span>{" "}
                words
              </span>
              {preview?.ready && preview.predictedPct !== undefined && (
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">
                  ≈{" "}
                  <span className="font-semibold text-gray-900 dark:text-[#eceff4]">
                    {Math.round(preview.predictedPct)}%
                  </span>{" "}
                  of the library
                </span>
              )}
            </div>
            <input
              type="range"
              min={200}
              max={8000}
              step={100}
              value={topN}
              onChange={(e) => setTopN(Number(e.target.value))}
              className="mt-3 w-full accent-indigo-600 dark:accent-[#88c0d0]"
              aria-label="Assumed vocabulary size"
            />
            {preview?.ready === false && (
              <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1] italic">
                The frequency corpus is not built on this server yet - use the JLPT
                buttons below instead.
              </p>
            )}
            {preview?.ready && (preview.boundarySample?.length ?? 0) > 0 && (
              <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">
                Words near the cut - you should comfortably know these:{" "}
                {preview.boundarySample!.join("、")}
              </p>
            )}
            <button
              type="button"
              disabled={busy || preview?.ready === false}
              onClick={() =>
                commitFrequency(topN, `Top ${topN.toLocaleString()} by frequency`, "freq")
              }
              className={`mt-4 inline-flex items-center px-4 py-2 rounded-md text-sm font-medium shadow-sm ${
                busy || preview?.ready === false
                  ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                  : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
              }`}
            >
              {busy ? "Marking…" : "Mark as known"}
            </button>
          </div>
        )}

        {optionRow(
          "jlpt",
          AcademicCapIcon,
          "JLPT level",
          "Passed an exam level? Mark its official vocabulary lists in one go.",
          () => setMode(mode === "jlpt" ? null : "jlpt")
        )}

        {mode === "jlpt" && (
          <div className="px-4 py-5 sm:px-6 bg-gray-50 dark:bg-[#2e3440]">
            <div className="flex flex-wrap gap-2">
              {JLPT_LEVELS.map((lvl) => {
                const on = levels.has(lvl);
                return (
                  <label
                    key={lvl}
                    className={`cursor-pointer inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      on
                        ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                        : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={on}
                      onChange={() => {
                        const next = new Set(levels);
                        if (on) next.delete(lvl);
                        else next.add(lvl);
                        setLevels(next);
                      }}
                    />
                    {lvl}
                  </label>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">
              Pick the levels you have genuinely finished - N2/N1 lists contain rare
              words, and false positives hide them from your study plans.
            </p>
            <button
              type="button"
              disabled={busy || levels.size === 0}
              onClick={commitJlpt}
              className={`mt-4 inline-flex items-center px-4 py-2 rounded-md text-sm font-medium shadow-sm ${
                busy || levels.size === 0
                  ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                  : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
              }`}
            >
              {busy ? "Marking…" : "Mark these levels as known"}
            </button>
          </div>
        )}
      </div>

      {batches.length > 0 && (
        <div className="px-4 py-4 sm:px-6 border-t border-gray-200 dark:border-[#4c566a]">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1] mb-2">
            Imports
          </p>
          <ul className="divide-y divide-gray-200 dark:divide-[#4c566a]">
            {batches.map((b) => (
              <li key={b.batchId} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-gray-900 dark:text-[#eceff4] line-clamp-1">
                    {b.label}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1] tabular-nums">
                    {b.words.toLocaleString()} words
                    {b.undoable < b.words &&
                      ` · ${(b.words - b.undoable).toLocaleString()} since corrected by you`}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || b.undoable === 0}
                  onClick={() => handleUndo(b)}
                  className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border transition-colors ${
                    busy || b.undoable === 0
                      ? "border-gray-200 dark:border-[#4c566a] text-gray-300 dark:text-[#4c566a] cursor-not-allowed"
                      : "border-gray-300 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-[#bf616a]/20 dark:hover:text-[#bf616a]"
                  }`}
                >
                  <ArrowUturnLeftIcon className="w-3.5 h-3.5" />
                  Undo
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

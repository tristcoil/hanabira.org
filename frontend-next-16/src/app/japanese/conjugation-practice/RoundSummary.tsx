"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowPathIcon, ArrowRightIcon, BoltIcon } from "@heroicons/react/24/outline";
import type { ConjugatedForm } from "./conjugation";
import type { AnyFormMeta, Word } from "./drill";
import { FormText, Furigana, PRIMARY_BTN, SECONDARY_BTN, SECTION_LABEL } from "./ui";

export interface RoundEntry {
  word: Word;
  form: AnyFormMeta;
  answer: ConjugatedForm;
  correct: boolean;
}

interface Props {
  log: RoundEntry[];
  xpGained: number;
  furigana: boolean;
  onDrillMissed: () => void;
  onNextRound: () => void;
}

const RADIUS = 34;
const CIRC = 2 * Math.PI * RADIUS;
const MISSES_SHOWN = 5;

/** End-of-round card - same language as the quiz ResultsScreen: score, next step, then detail. */
export default function RoundSummary({ log, xpGained, furigana, onDrillMissed, onNextRound }: Props) {
  const right = log.filter((e) => e.correct).length;
  const pct = log.length ? Math.round((right / log.length) * 100) : 0;
  const [showAll, setShowAll] = useState(false);
  const headingRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  // A combo missed twice in one round (it comes back later) is one row, ×2.
  const missed = useMemo(() => {
    const m = new Map<string, { e: RoundEntry; times: number }>();
    for (const e of log) {
      if (e.correct) continue;
      const k = `${e.word.kanji}|${e.form.id}`;
      const row = m.get(k);
      if (row) row.times++;
      else m.set(k, { e, times: 1 });
    }
    return [...m.values()];
  }, [log]);

  const byForm = useMemo(() => {
    const m = new Map<string, { form: AnyFormMeta; right: number; total: number }>();
    for (const e of log) {
      const row = m.get(e.form.id) ?? { form: e.form, right: 0, total: 0 };
      row.total++;
      if (e.correct) row.right++;
      m.set(e.form.id, row);
    }
    return [...m.values()].sort((a, b) => a.right / a.total - b.right / b.total || b.total - a.total);
  }, [log]);
  const weakest = byForm[0] && byForm[0].right < byForm[0].total ? byForm[0].form.id : null;

  const verdict = pct === 100 ? "Flawless round" : pct >= 80 ? "Strong round" : pct >= 50 ? "Getting there" : "Tough round";
  const shownMisses = showAll ? missed : missed.slice(0, MISSES_SHOWN);

  return (
    <div className="space-y-4">
      <div className="conj-pop bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-6 sm:px-6">
        <div className="flex items-center justify-center gap-5">
          <div className="relative w-24 h-24 flex-shrink-0">
            <svg viewBox="0 0 80 80" className="w-24 h-24 -rotate-90" aria-hidden="true">
              <circle cx="40" cy="40" r={RADIUS} fill="none" strokeWidth="6" className="stroke-gray-100 dark:stroke-[#2e3440]" />
              <circle
                cx="40"
                cy="40"
                r={RADIUS}
                fill="none"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={CIRC}
                strokeDashoffset={CIRC * (1 - pct / 100)}
                className={pct === 100 ? "stroke-emerald-500 dark:stroke-[#a3be8c]" : "stroke-indigo-500 dark:stroke-[#88c0d0]"}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-xl font-bold text-gray-900 dark:text-[#eceff4]">
              {pct}%
            </span>
          </div>
          <div className="min-w-0">
            <p ref={headingRef} tabIndex={-1} className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] focus:outline-none">
              {verdict}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="text-sm text-gray-600 dark:text-[#d8dee9]">
                {right} / {log.length} correct
              </span>
              <span className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                <BoltIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />+{xpGained} XP
              </span>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row gap-2">
          {missed.length > 0 && (
            <button type="button" onClick={onDrillMissed} className={`${PRIMARY_BTN} flex-1 px-4 py-3 text-sm`}>
              <ArrowPathIcon className="w-4 h-4" /> Drill missed ({missed.length})
            </button>
          )}
          <button
            type="button"
            onClick={onNextRound}
            className={`${missed.length > 0 ? SECONDARY_BTN : PRIMARY_BTN} flex-1 px-4 py-3 text-sm`}
          >
            Next round <ArrowRightIcon className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-2 hidden sm:block text-center text-xs text-gray-500 dark:text-[#81a1c1]">Enter ↵</p>
      </div>

      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-4 sm:px-6">
        <p className={SECTION_LABEL}>By form</p>
        <ul className="space-y-2">
          {byForm.map(({ form, right: r, total }) => (
            <li key={form.id} className="flex items-center gap-2 text-xs">
              <span
                className={`w-28 sm:w-40 shrink-0 truncate ${
                  form.id === weakest ? "text-red-600 dark:text-[#bf616a] font-medium" : "text-gray-600 dark:text-[#d8dee9]"
                }`}
                title={`${form.label} ${form.jp}`}
              >
                {form.label}
              </span>
              <span className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden">
                <span
                  className="block h-full rounded-full bg-indigo-400 dark:bg-[#88c0d0]"
                  style={{ width: `${Math.round((r / total) * 100)}%` }}
                />
              </span>
              <span className="w-9 shrink-0 text-right tabular-nums text-gray-500 dark:text-[#81a1c1]">
                {r}/{total}
              </span>
            </li>
          ))}
        </ul>

        {missed.length > 0 && (
          <div className="mt-5">
            <p className={SECTION_LABEL}>Missed</p>
            <ul className="divide-y divide-gray-100 dark:divide-[#434c5e]">
              {shownMisses.map(({ e, times }) => (
                <li key={`${e.word.kanji}-${e.form.id}`} className="conj-option flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span lang="ja" className="text-gray-800 dark:text-[#eceff4]">
                      <Furigana kanji={e.word.kanji} kana={e.word.kana} show={furigana} />
                    </span>
                    <span className="ml-2 text-xs text-gray-500 dark:text-[#81a1c1]">
                      {e.form.label}
                      {times > 1 && <span className="ml-1 text-red-600 dark:text-[#bf616a]">×{times}</span>}
                    </span>
                  </span>
                  <span lang="ja" className="shrink-0 font-medium text-indigo-700 dark:text-[#88c0d0]">
                    <FormText c={e.answer} show={furigana} />
                  </span>
                </li>
              ))}
            </ul>
            {missed.length > MISSES_SHOWN && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="mt-2 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
              >
                {showAll ? "Show fewer" : `Show all ${missed.length}`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

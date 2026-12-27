"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BoltIcon, FireIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { playAudio } from "./audio";

export interface QuizGroupItem {
  char: string;
  romaji: string;
}

export interface QuizGroup {
  id: string;
  label: string;
  items: QuizGroupItem[];
}

type QuizMode = "read" | "match" | "type";

/** Which script is quizzed: the Latin-letter reading is "romaji" for kana. */
export type QuizScript = "kana";
const READING_TERM: Record<QuizScript, { term: string; Term: string }> = {
  kana: { term: "romaji", Term: "Romaji" },
};

interface QuizPanelProps {
  storageKey: string; // stats bucket, e.g. "kana"
  groups: QuizGroup[];
  defaultSelectedIds?: string[];
  audioUrlFor?: (char: string) => string | undefined;
  drill?: { label: string; items: QuizGroupItem[]; nonce: number } | null;
  /** Labels the reading by script (default kana: "romaji"). */
  script?: QuizScript;
}

interface PersistedStats {
  bestStreak: number;
  misses: Record<string, number>;
}

const STATS_KEY = "hanabira_script_quiz_v1";

function loadStats(bucket: string): PersistedStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    const all = raw ? JSON.parse(raw) : {};
    return { bestStreak: 0, misses: {}, ...(all[bucket] || {}) };
  } catch {
    return { bestStreak: 0, misses: {} };
  }
}

function saveStats(bucket: string, stats: PersistedStats) {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    const all = raw ? JSON.parse(raw) : {};
    all[bucket] = stats;
    localStorage.setItem(STATS_KEY, JSON.stringify(all));
  } catch {
    // storage unavailable
  }
}

// Alternate romanizations accepted in typing mode.
const ROMAJI_ALIASES: Record<string, string[]> = {
  shi: ["si"], chi: ["ti"], tsu: ["tu"], fu: ["hu"], ji: ["zi", "di"], zu: ["du"],
  sha: ["sya"], shu: ["syu"], sho: ["syo"], cha: ["tya"], chu: ["tyu"], cho: ["tyo"],
  ja: ["zya", "jya"], ju: ["zyu", "jyu"], jo: ["zyo", "jyo"], wo: ["o"],
};

function acceptableAnswers(romaji: string): string[] {
  const parts = romaji
    .toLowerCase()
    .split("/")
    .map((p) => p.trim().replace(/^-/, ""))
    .filter(Boolean);
  const all = [...parts];
  for (const p of parts) {
    if (ROMAJI_ALIASES[p]) all.push(...ROMAJI_ALIASES[p]);
  }
  return all;
}

function sample<T>(arr: T[], n: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

/**
 * Inline recognition trainer: char→romaji, romaji→char (multiple choice) and
 * typing mode, with a row/group scope picker, streaks, and persistent
 * weak-spot tracking. No login required.
 */
const QuizPanel: React.FC<QuizPanelProps> = ({
  storageKey,
  groups,
  defaultSelectedIds,
  audioUrlFor,
  drill,
  script = "kana",
}) => {
  const { term, Term } = READING_TERM[script];
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(defaultSelectedIds ?? (groups[0] ? [groups[0].id] : []))
  );
  const [mode, setMode] = useState<QuizMode>("read");
  const [drillItems, setDrillItems] = useState<{ label: string; items: QuizGroupItem[] } | null>(null);

  const [question, setQuestion] = useState<QuizGroupItem | null>(null);
  const [options, setOptions] = useState<QuizGroupItem[]>([]);
  const [feedback, setFeedback] = useState<"correct" | "wrong" | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [typed, setTyped] = useState("");

  const [streak, setStreak] = useState(0);
  const [sessionAnswered, setSessionAnswered] = useState(0);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [stats, setStats] = useState<PersistedStats>({ bestStreak: 0, misses: {} });

  const inputRef = useRef<HTMLInputElement>(null);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const questionRef = useRef<QuizGroupItem | null>(null);

  useEffect(() => {
    setStats(loadStats(storageKey));
    return () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    };
  }, [storageKey]);

  // External lookalike drill request
  useEffect(() => {
    if (drill && drill.items.length > 0) {
      setDrillItems({ label: drill.label, items: drill.items });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drill?.nonce]);

  const pool = useMemo(() => {
    if (drillItems) return drillItems.items;
    const items = groups.filter((g) => selectedIds.has(g.id)).flatMap((g) => g.items);
    return items;
  }, [groups, selectedIds, drillItems]);

  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  const nextQuestion = useCallback(() => {
    if (pool.length === 0) {
      setQuestion(null);
      return;
    }
    // Weighted pick: chars you've missed appear more often.
    const weighted: QuizGroupItem[] = [];
    for (const item of pool) {
      const w = 1 + Math.min(stats.misses[item.char] || 0, 4);
      for (let i = 0; i < w; i++) weighted.push(item);
    }
    let next = weighted[Math.floor(Math.random() * weighted.length)];
    if (pool.length > 1) {
      let guard = 0;
      while (next.char === questionRef.current?.char && guard++ < 10) {
        next = weighted[Math.floor(Math.random() * weighted.length)];
      }
    }
    questionRef.current = next;
    setQuestion(next);
    const distractorSource = (pool.length >= 4 ? pool : allItems).filter(
      (i) => i.char !== next.char && i.romaji !== next.romaji
    );
    // De-duplicate distractors by the value shown to the user
    const seen = new Set<string>();
    const uniqueDistractors = distractorSource.filter((i) => {
      const key = mode === "match" ? i.char : i.romaji;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    setOptions(sample([next, ...sample(uniqueDistractors, 3)], 4));
    setFeedback(null);
    setChosen(null);
    setTyped("");
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [pool, allItems, mode, stats.misses]);

  useEffect(() => {
    nextQuestion();
    // regenerate when scope or mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool, mode]);

  const settle = (correct: boolean, answered: QuizGroupItem) => {
    setSessionAnswered((n) => n + 1);
    if (correct) {
      setSessionCorrect((n) => n + 1);
      setStreak((s) => {
        const ns = s + 1;
        if (ns > stats.bestStreak) {
          const updated = { ...stats, bestStreak: ns };
          setStats(updated);
          saveStats(storageKey, updated);
        }
        return ns;
      });
      if (audioUrlFor) {
        const url = audioUrlFor(answered.char);
        if (url) playAudio(url);
      }
    } else {
      setStreak(0);
      const updated = {
        ...stats,
        misses: { ...stats.misses, [answered.char]: (stats.misses[answered.char] || 0) + 1 },
      };
      setStats(updated);
      saveStats(storageKey, updated);
    }
    setFeedback(correct ? "correct" : "wrong");
    advanceTimer.current = setTimeout(nextQuestion, correct ? 700 : 1800);
  };

  const answerChoice = (opt: QuizGroupItem) => {
    if (feedback || !question) return;
    setChosen(mode === "match" ? opt.char : opt.romaji);
    settle(opt.char === question.char, question);
  };

  const answerTyped = (e: React.FormEvent) => {
    e.preventDefault();
    if (feedback || !question) return;
    const answer = typed.trim().toLowerCase();
    if (!answer) return;
    settle(acceptableAnswers(question.romaji).includes(answer), question);
  };

  const weakSpots = useMemo(
    () =>
      Object.entries(stats.misses)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([char]) => char),
    [stats.misses]
  );

  const accuracy = sessionAnswered ? Math.round((100 * sessionCorrect) / sessionAnswered) : null;

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center flex-wrap gap-2">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <BoltIcon className="w-5 h-5 mr-2" />
          Practice
        </h3>
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-medium bg-yellow-50 dark:bg-[#ebcb8b]/30 text-gray-700 dark:text-[#d8dee9]">
            <FireIcon className="w-3.5 h-3.5 mr-1" />
            Streak {streak} · Best {stats.bestStreak}
          </span>
          {accuracy !== null && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-medium bg-blue-50 dark:bg-[#5e81ac]/30 text-gray-700 dark:text-[#d8dee9]">
              {accuracy}% of {sessionAnswered}
            </span>
          )}
        </div>
      </div>

      <div className="px-4 py-5 sm:p-6">
        {/* Mode switch */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {(
            [
              ["read", `Character → ${term}`],
              ["match", `${Term} → character`],
              ["type", `Type the ${term}`],
            ] as [QuizMode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                mode === m
                  ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                  : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Scope picker */}
        {drillItems ? (
          <div className="flex items-center gap-2 mb-4 text-sm">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-purple-50 dark:bg-[#b48ead]/30 text-gray-700 dark:text-[#d8dee9]">
              Drilling: {drillItems.label}
              <button
                onClick={() => setDrillItems(null)}
                aria-label="Stop drilling"
                className="ml-1.5 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
              >
                <XMarkIcon className="w-3.5 h-3.5" />
              </button>
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5 mb-4">
            {groups.map((g) => {
              const active = selectedIds.has(g.id);
              return (
                <label
                  key={g.id}
                  className={`cursor-pointer px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    active
                      ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                      : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={active}
                    onChange={() => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(g.id)) next.delete(g.id);
                        else next.add(g.id);
                        return next;
                      });
                    }}
                  />
                  {g.label}
                </label>
              );
            })}
            <button
              onClick={() => setSelectedIds(new Set(groups.map((g) => g.id)))}
              className="px-2.5 py-1 rounded-full text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
            >
              All
            </button>
          </div>
        )}

        {/* Question area */}
        {!question ? (
          <p className="text-gray-500 dark:text-[#81a1c1] italic text-sm">
            Select at least one group above to start practicing.
          </p>
        ) : (
          <div className="flex flex-col items-center">
            <div
              className={`text-6xl sm:text-7xl font-bold mb-5 transition-colors ${
                feedback === "correct"
                  ? "text-green-600 dark:text-[#a3be8c]"
                  : feedback === "wrong"
                    ? "text-red-500 dark:text-[#bf616a]"
                    : "text-gray-900 dark:text-[#eceff4]"
              }`}
            >
              {mode === "match" ? question.romaji : question.char}
            </div>

            {mode === "type" ? (
              <form onSubmit={answerTyped} className="w-full max-w-xs">
                <input
                  ref={inputRef}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={`Type the ${term} and press Enter`}
                  autoComplete="off"
                  autoCapitalize="none"
                  className="block w-full rounded-md py-2 px-3 text-center border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
                />
              </form>
            ) : (
              <div className="grid grid-cols-2 gap-2 w-full max-w-xs">
                {options.map((opt) => {
                  const display = mode === "match" ? opt.char : opt.romaji;
                  const isAnswer = opt.char === question.char;
                  const isChosen = chosen === display;
                  let cls =
                    "bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]";
                  if (feedback) {
                    if (isAnswer)
                      cls =
                        "bg-green-50 dark:bg-[#a3be8c]/30 border-green-400 dark:border-[#a3be8c] text-green-700 dark:text-[#a3be8c]";
                    else if (isChosen)
                      cls =
                        "bg-red-50 dark:bg-[#bf616a]/20 border-red-400 dark:border-[#bf616a] text-red-600 dark:text-[#bf616a]";
                    else cls = "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] text-gray-400 dark:text-[#81a1c1]";
                  }
                  return (
                    <button
                      key={display}
                      onClick={() => answerChoice(opt)}
                      className={`px-3 py-2.5 border rounded-md text-lg font-medium transition-colors ${cls}`}
                    >
                      {display}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="h-6 mt-3 text-sm">
              {feedback === "wrong" && (
                <span className="text-red-500 dark:text-[#bf616a]">
                  {question.char} = {question.romaji}
                </span>
              )}
              {feedback === "correct" && (
                <span className="text-green-600 dark:text-[#a3be8c]">Correct!</span>
              )}
            </div>
          </div>
        )}

        {/* Weak spots */}
        {weakSpots.length > 0 && !drillItems && (
          <div className="mt-4 pt-4 border-t border-gray-100 dark:border-[#4c566a] flex items-center flex-wrap gap-2 text-xs">
            <span className="text-gray-500 dark:text-[#81a1c1]">Your weak spots:</span>
            {weakSpots.map((charStr) => (
              <span
                key={charStr}
                className="inline-flex items-center px-2 py-0.5 rounded-md font-medium bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]"
              >
                {charStr}
              </span>
            ))}
            <button
              onClick={() => {
                const items = allItems.filter((i) => weakSpots.includes(i.char));
                if (items.length) setDrillItems({ label: "your weak spots", items });
              }}
              className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium"
            >
              Drill these →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default QuizPanel;

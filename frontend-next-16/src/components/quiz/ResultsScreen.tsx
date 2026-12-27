"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckIcon,
  BoltIcon,
  ArrowPathIcon,
  ArrowUturnLeftIcon,
  Cog6ToothIcon,
  RectangleStackIcon,
  TrophyIcon,
  ShareIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/solid";
import AudioButton from "@/components/flashcards/AudioButton";
import ShareCardModal from "@/components/share/ShareCardModal";
import { notifyNewAchievements } from "@/components/flashcards/achievementToasts";
import { useToast } from "@/components/ui/ToastProvider";
import { sfx } from "./sfx";
import { SessionResult, type QuizLang, type QuizQuestion, type SessionEndInfo } from "./types";
import { htmlLang, type StudyLang } from "@/lib/studyLang";
import { useUser } from "@/lib/localUser";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";

const langAttr = (l?: QuizLang) => (!l || l === "en" ? undefined : htmlLang(l));

const Confetti: React.FC = () => {
  const colors = ["#5e81ac", "#a3be8c", "#ebcb8b", "#bf616a", "#b48ead", "#88c0d0"];
  return (
    <div className="pointer-events-none fixed inset-0 z-[90] overflow-hidden">
      <style>{`
        @keyframes qzFall {0%{transform:translateY(-12vh) rotate(0deg);opacity:1}100%{transform:translateY(112vh) rotate(720deg);opacity:.85}}
        .qz-confetti{position:absolute;top:-12vh;border-radius:2px;animation-name:qzFall;animation-timing-function:linear;animation-fill-mode:forwards}
      `}</style>
      {Array.from({ length: 70 }).map((_, i) => (
        <span
          key={i}
          className="qz-confetti"
          style={{
            left: `${Math.random() * 100}%`,
            width: `${6 + Math.random() * 8}px`,
            height: `${6 + Math.random() * 8}px`,
            background: colors[i % colors.length],
            animationDelay: `${Math.random() * 0.4}s`,
            animationDuration: `${2 + Math.random() * 1.6}s`,
          }}
        />
      ))}
    </div>
  );
};

interface ResultsScreenProps {
  results: SessionResult[];
  sessionXP: number;
  /** Exam sessions get a percent score and a 合格/不合格 verdict (pass ≥ 60%). */
  exam?: boolean;
  onRetryMisses: () => void;
  onNewRound: () => void;
  onBackToSetup: () => void;
  /** Logged-in only: push missed items into the user's SRS flashcards. */
  onSendMisses?: () => Promise<void>;
  /** How the session ended (time-out / left early) - shown as a note. */
  info?: SessionEndInfo;
  /** The dictionary word a question tests (null for non-word items such as
   *  grammar). With it, signed-in learners see each missed word's state dot
   *  and tap the word into its dossier. */
  wordOf?: (question: QuizQuestion) => string | null;
  /** The study language of `wordOf` words. */
  lang?: StudyLang;
}

/** A missed item's word and language, when the page can name it. */
type MissWord = { word: string; lang: StudyLang } | null;

const EXAM_PASS_PCT = 60;

const ResultsScreen: React.FC<ResultsScreenProps> = ({
  results,
  sessionXP,
  exam = false,
  onRetryMisses,
  onNewRound,
  onBackToSetup,
  onSendMisses,
  info,
  wordOf,
  lang = "ja",
}) => {
  const { user } = useUser();
  // Missed words open the dossier: send the answers just logged first, so it
  // shows this round's quiz evidence.
  const wordMode = !!(wordOf && user);
  useEffect(() => {
    if (wordMode) void vocabularyActivityLogger.flush();
  }, [wordMode]);
  const missWord = (r: SessionResult): MissWord => {
    if (!wordMode || !wordOf) return null;
    const w = wordOf(r.question);
    return w ? { word: w, lang } : null;
  };
  const [sendState, setSendState] = useState<"idle" | "sending" | "sent">("idle");
  const [shareOpen, setShareOpen] = useState(false);
  const correct = results.filter((r) => r.firstTryCorrect).length;
  const total = results.length;
  // A clean sweep is only a sweep of a finished round - not 1/1 then quit.
  const perfect = total > 0 && correct === total && !info?.endedEarly;
  const misses = results.filter((r) => !r.firstTryCorrect);
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const passed = pct >= EXAM_PASS_PCT;
  const headingRef = useRef<HTMLParagraphElement>(null);
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    setCalm(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  }, []);
  // Accuracy per question type - only worth showing when the round mixed them.
  const byMode = (() => {
    const m = new Map<string, { right: number; total: number }>();
    for (const r of results) {
      const row = m.get(r.question.modeLabel) ?? { right: 0, total: 0 };
      row.total++;
      if (r.firstTryCorrect) row.right++;
      m.set(r.question.modeLabel, row);
    }
    return [...m.entries()].sort((a, b) => a[1].right / a[1].total - b[1].right / b[1].total);
  })();

  // W6.3 personal best + W6.2 achievement check, once per results mount.
  // No stable quiz id reaches this screen (level/deck live in the pages), so
  // the best is keyed by route + practice/exam + mode (or "mix") + round size.
  const [newBest, setNewBest] = useState(false);
  const { showToast } = useToast();
  const endChecked = useRef(false);
  useEffect(() => {
    if (endChecked.current || total === 0) return;
    endChecked.current = true;
    try {
      const modes = Array.from(new Set(results.map((r) => r.question.modeLabel)));
      const key = `quizBest:${window.location.pathname}|${exam ? "exam" : "practice"}|${
        modes.length === 1 ? modes[0] : "mix"
      }|n${total}`;
      const prev = localStorage.getItem(key);
      if (prev === null) {
        // First-ever result: store silently, no ribbon.
        localStorage.setItem(key, String(pct));
      } else if (pct > parseInt(prev, 10)) {
        localStorage.setItem(key, String(pct));
        setNewBest(true);
        let sfxEnabled = true;
        try {
          const raw = localStorage.getItem("hanabira_quiz_settings_v1");
          if (raw) sfxEnabled = JSON.parse(raw).sfxEnabled !== false;
        } catch {}
        // Delayed so the fanfare lands after the engine's round-complete chime.
        if (sfxEnabled) setTimeout(() => sfx.complete(), 600);
      }
    } catch {}
    // Quiz end is an achievement trigger point (no-op for anonymous users).
    notifyNewAchievements(showToast);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSend = async () => {
    if (!onSendMisses || sendState !== "idle") return;
    setSendState("sending");
    try {
      await onSendMisses();
      setSendState("sent");
    } catch {
      setSendState("idle");
    }
  };

  const quietBtn =
    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors disabled:cursor-default disabled:hover:bg-transparent";
  const RADIUS = 34;
  const CIRC = 2 * Math.PI * RADIUS;

  return (
    <div className="space-y-4">
      {perfect && !calm && <Confetti />}

      {(info?.timedOut || info?.endedEarly) && (
        <p className="rounded-xl px-4 py-2.5 text-sm bg-yellow-50 dark:bg-[#ebcb8b]/20 text-gray-700 dark:text-[#eceff4]">
          {info.timedOut
            ? `Time's up - ${results.filter((r) => !r.firstTryCorrect && !r.picked).length} unanswered counted as wrong.`
            : "Ended early - here is how the questions you answered went."}
        </p>
      )}

      {/* Summary: score, then the one next step */}
      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-6 sm:px-6">
        <div className="flex items-center justify-center gap-5">
          <div className="relative w-24 h-24 flex-shrink-0">
            <svg viewBox="0 0 80 80" className="w-24 h-24 -rotate-90" aria-hidden>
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
                className={`transition-[stroke-dashoffset] duration-700 ${
                  perfect || (exam && passed)
                    ? "stroke-emerald-500 dark:stroke-[#a3be8c]"
                    : "stroke-indigo-500 dark:stroke-[#88c0d0]"
                }`}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-xl font-bold text-gray-900 dark:text-[#eceff4]">
              {pct}%
            </span>
          </div>
          <div className="min-w-0">
            <p ref={headingRef} tabIndex={-1} className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] focus:outline-none">
              {perfect ? <span lang="ja">全問正解！</span> : `${correct} / ${total} correct`}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {exam && (
                <span
                  lang="ja"
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-sm font-semibold ${
                    passed
                      ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
                      : "bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]"
                  }`}
                >
                  {passed ? "合格" : "不合格"}
                </span>
              )}
              {newBest && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]">
                  <TrophyIcon className="w-3.5 h-3.5" aria-hidden />
                  Personal best
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                <BoltIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />+{sessionXP} XP
              </span>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row gap-2">
          {misses.length > 0 && (
            <button
              type="button"
              onClick={onRetryMisses}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-medium bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-md transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            >
              <ArrowUturnLeftIcon className="w-4 h-4" />
              Retry {misses.length} {misses.length === 1 ? "miss" : "misses"}
            </button>
          )}
          <button
            type="button"
            onClick={onNewRound}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
              misses.length > 0
                ? "border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                : "bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-md"
            }`}
          >
            <ArrowPathIcon className="w-4 h-4" />
            New round
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-1">
          {misses.length > 0 && onSendMisses && (
            <button type="button" onClick={handleSend} disabled={sendState !== "idle"} className={quietBtn}>
              {sendState === "sent" ? (
                <CheckIcon className="w-4 h-4 text-emerald-500 dark:text-[#a3be8c]" />
              ) : (
                <RectangleStackIcon className="w-4 h-4" />
              )}
              {sendState === "sent" ? "In your flashcards" : sendState === "sending" ? "Sending…" : "Save misses to flashcards"}
            </button>
          )}
          <button type="button" onClick={onBackToSetup} className={quietBtn}>
            <Cog6ToothIcon className="w-4 h-4" />
            Change setup
          </button>
          <button type="button" onClick={() => setShareOpen(true)} className={quietBtn}>
            <ShareIcon className="w-4 h-4" />
            Share
          </button>
        </div>
      </div>

      {byMode.length > 1 && (
        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-3">
          <p className="pb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1]">By question type</p>
          <ul className="space-y-1.5">
            {byMode.map(([label, { right, total: n }], i) => (
              <li key={label} className="flex items-center gap-3 text-xs">
                <span
                  lang="ja"
                  className={`w-20 flex-shrink-0 ${i === 0 && right < n ? "text-red-600 dark:text-[#bf616a] font-medium" : "text-gray-600 dark:text-[#d8dee9]"}`}
                >
                  {label}
                </span>
                <span className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden">
                  <span className="block h-full rounded-full bg-indigo-400 dark:bg-[#88c0d0]" style={{ width: `${(right / n) * 100}%` }} />
                </span>
                <span className="w-8 text-right tabular-nums text-gray-500 dark:text-[#81a1c1]">
                  {right}/{n}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Misses stay open - they are what this screen is for */}
      {misses.length > 0 && (
        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] overflow-hidden">
          <p className="px-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1]">
            To review · {misses.length}
          </p>
          <div className="divide-y divide-gray-100 dark:divide-[#4c566a]">
            {misses.map((r) => (
              <ResultRow key={r.question.id} r={r} word={missWord(r)} />
            ))}
          </div>
        </div>
      )}

      {correct > 0 && (
        <details className="group bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] overflow-hidden">
          <summary className="flex items-center justify-between px-4 py-3 cursor-pointer select-none list-none text-sm text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              <CheckIcon className="w-4 h-4 text-emerald-500 dark:text-[#a3be8c]" />
              {correct} correct
            </span>
            <ChevronDownIcon className="w-4 h-4 text-gray-400 dark:text-[#81a1c1] transition-transform group-open:rotate-180" />
          </summary>
          <div className="divide-y divide-gray-100 dark:divide-[#4c566a] border-t border-gray-100 dark:border-[#4c566a]">
            {results
              .filter((r) => r.firstTryCorrect)
              .map((r) => (
                <ResultRow key={r.question.id} r={r} />
              ))}
          </div>
        </details>
      )}

      {shareOpen && (
        <ShareCardModal
          cards={[{ type: "quiz", score: correct, total, exam, best: newBest }]}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
};

const ResultRow: React.FC<{ r: SessionResult; word?: MissWord }> = ({ r, word }) => {
  const dossier = useDossier();
  // One template for every mode: the item (feedback title) · its reading · its
  // meaning. The prompt is not repeated - a definition sentence or an English
  // gloss would crowd out the word being reviewed.
  const fb = r.question.feedback;
  const lang = fb.lang ?? (r.question.prompt.mainLang === "en" ? undefined : r.question.prompt.mainLang);
  return (
    <div className="px-4 py-3 flex items-center gap-3">
      {word && <WordStateDot word={word.word} lang={word.lang} dossier />}
      <div className="flex-1 min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        {word ? (
          <button
            type="button"
            onClick={() => {
              // at most a moment for the evidence to land, then open regardless
              const sent = Promise.race([
                vocabularyActivityLogger.flush().catch(() => false),
                new Promise((done) => setTimeout(done, 1200)),
              ]);
              void sent.then(() => dossier.open(word.word, word.lang));
            }}
            lang={langAttr(lang)}
            title="Word details"
            className="font-semibold text-gray-900 dark:text-[#eceff4] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            {fb.title}
          </button>
        ) : (
          <span lang={langAttr(lang)} className="font-semibold text-gray-900 dark:text-[#eceff4]">
            {fb.title}
          </span>
        )}
        {fb.titleSub && (
          <span lang={langAttr(lang)} className="text-xs text-gray-500 dark:text-[#81a1c1]">
            {fb.titleSub}
          </span>
        )}
        {fb.meaning && (
          <span className="text-xs text-gray-500 dark:text-[#81a1c1] truncate max-w-full">{fb.meaning}</span>
        )}
        {!r.firstTryCorrect && r.picked && (
          <span className="basis-full min-w-0 truncate text-xs text-gray-500 dark:text-[#81a1c1]">
            You:{" "}
            <span lang={langAttr(r.question.choices[0]?.lang)} className="line-through decoration-red-400 dark:decoration-[#bf616a]">
              {r.picked}
            </span>
          </span>
        )}
      </div>
      <span
        lang="ja"
        className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium flex-shrink-0 bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1]"
      >
        {r.question.modeLabel}
      </span>
      {r.question.feedback.audioSrc && (
        <AudioButton src={r.question.feedback.audioSrc} size="sm" label={`Play ${r.question.feedback.title}`} />
      )}
    </div>
  );
};

export default ResultsScreen;

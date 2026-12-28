"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { ArrowPathIcon, ArrowRightIcon, XMarkIcon } from "@heroicons/react/24/outline";
import BottomSheet from "@/components-parser/phone/BottomSheet";
import { useParserStore } from "@/features/parser/store";
import type { StudyLang } from "@/lib/studyLang";
import NextAtYourLevel from "@/components-parser/NextAtYourLevel";
import { getSessionWords } from "@/features/knowledge/watchedLineEncounters";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { blendComprehensibility } from "@/features/knowledge/comprehensibility";

interface SessionEndCardProps {
  isOpen: boolean;
  onClose: () => void;
  onWatchAgain: () => void;
  isPhone: boolean;
  lang: StudyLang;
  minutes: number;
  lookups: number;
  /** false when opened mid-video from the menu: "Keep watching" closes it. */
  ended?: boolean;
}

/**
 * The moment at the end of a video: what this session added up to (time,
 * lookups, cards saved, coverage before -> after) and where to go next.
 * Phone gets a bottom sheet, desktop a centered dialog above the stage.
 */
export default function SessionEndCard(props: SessionEndCardProps) {
  const { isOpen, onClose, isPhone } = props;
  if (!isOpen) return null;
  if (isPhone) {
    return (
      <BottomSheet isOpen onClose={onClose} title="Session recap">
        <div className="px-4 pb-4">
          <SessionEndBody {...props} />
        </div>
      </BottomSheet>
    );
  }
  return <SessionEndDialog {...props} />;
}

function SessionEndDialog(props: SessionEndCardProps) {
  const { onClose } = props;
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const restore = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      restore?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Session recap">
      <div className="absolute inset-0 bg-black/40 dark:bg-black/60" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#3b4252] dark:border dark:border-[#4c566a] shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between pl-5 pr-2 pt-3">
          <h2 className="text-base font-semibold text-gray-900 dark:text-[#eceff4]">Session recap</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
        <div className="px-5 pb-5">
          <SessionEndBody {...props} />
        </div>
      </div>
    </div>
  );
}

/** Where a recap sends each language: its own deck and its own library. */
const DECK_HREF: Record<StudyLang, string> = {
  ja: "/japanese/flashcards",
};

function SessionEndBody({ onClose, onWatchAgain, lang, minutes, lookups, ended = true }: SessionEndCardProps) {
  const finalInputUrl = useParserStore((s) => s.finalInputUrl);
  const mined = useParserStore((s) => s.sessionMined);
  const coverage = useParserStore((s) => s.videoCoverage?.url === s.finalInputUrl ? s.videoCoverage : null);
  const grammarCount = useParserStore((s) => s.videoGrammar?.url === s.finalInputUrl ? s.videoGrammar.count : 0);

  // The words heard in this video (signed in): how many are being learned,
  // and how many of those are due - the recap's one sentence.
  const heard = useMemo(() => Array.from(getSessionWords(finalInputUrl).keys()), [finalInputUrl]);
  const states = useLexemeStates(heard, lang, { flags: true });
  let learning = 0;
  let due = 0;
  if (states.ready) {
    for (const w of heard) {
      const st = states.get(w);
      if (!st || !(st.tier === "learning" || st.due)) continue;
      learning++;
      if (st.due) due++;
    }
  }

  // Same blend as the header chip, so both read the same number.
  const pct = coverage ? Math.round(blendComprehensibility(coverage.pct, grammarCount, "video")) : 0;
  const startPct = coverage ? Math.round(blendComprehensibility(coverage.startPct, grammarCount, "video")) : 0;
  const delta = pct - startPct;
  const deckHref = DECK_HREF[lang];
  const stats = [
    { value: minutes < 1 ? "<1" : Math.round(minutes), label: "min watched" },
    { value: lookups, label: lookups === 1 ? "word looked up" : "words looked up" },
    { value: mined, label: mined === 1 ? "card saved" : "cards saved" },
  ];

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-3 gap-2 pt-1">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col-reverse text-center">
            <dt className="text-xs text-gray-500 dark:text-[#81a1c1]">{s.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-gray-900 dark:text-[#eceff4]">{s.value}</dd>
          </div>
        ))}
      </dl>

      {coverage && (
        <div>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-gray-700 dark:text-[#d8dee9]">
              You know <span className="font-semibold text-gray-900 dark:text-[#eceff4]">{pct}%</span> of this video
            </span>
            {delta > 0 && (
              <span className="text-xs font-medium text-green-700 dark:text-[#a3be8c]">+{delta} since you started</span>
            )}
          </div>
          <div
            className="mt-2 h-1.5 w-full rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden flex"
            role="img"
            aria-label={`Coverage ${startPct}% at the start, ${pct}% now`}
          >
            <div className="h-full bg-indigo-400 dark:bg-[#5e81ac]" style={{ width: `${Math.min(100, startPct)}%` }} />
            {delta > 0 && <div className="h-full bg-green-400 dark:bg-[#a3be8c]" style={{ width: `${delta}%` }} />}
          </div>
        </div>
      )}

      {learning > 0 && (
        <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
          You heard {learning} {learning === 1 ? "word" : "words"} you are learning
          {due > 0 ? `, ${due} of them due` : ""}.
        </p>
      )}

      <NextAtYourLevel lang={lang} excludeUrl={finalInputUrl} layout="list" onNavigate={onClose} />

      <div className="space-y-2">
        {/* Reviewing what you just saved closes the loop - the main action
            whenever this session saved cards; else the due words you heard. */}
        {mined > 0 ? (
          <Link
            href={deckHref}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-sm font-semibold text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
          >
            Review your {mined} new {mined === 1 ? "card" : "cards"} <ArrowRightIcon className="w-4 h-4" />
          </Link>
        ) : due > 0 ? (
          <Link
            href={deckHref}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-sm font-semibold text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
          >
            Review the {due} you just heard <ArrowRightIcon className="w-4 h-4" />
          </Link>
        ) : null}
        <button
          type="button"
          onClick={ended ? onWatchAgain : onClose}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
        >
          {ended ? <><ArrowPathIcon className="w-4 h-4" /> Watch again</> : "Keep watching"}
        </button>
      </div>
    </div>
  );
}

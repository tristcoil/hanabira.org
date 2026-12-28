"use client";

import { useEffect } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import {
  AcademicCapIcon,
  BookmarkIcon,
  LanguageIcon,
  SparklesIcon,
  Squares2X2Icon,
} from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";
import { useLineGrammar } from "@/features/parser/lineGrammar";
import { grammarLessonHref, grammarLevel } from "@/components-parser/LineGrammar";
import type { StudyLang } from "@/lib/studyLang";
import BottomSheet, { SheetSection } from "./BottomSheet";

interface PhoneLineToolsProps {
  /** The line on screen (live cue or preview). */
  text: string;
  /** Its English, when a track has one. */
  en?: string;
  lang: StudyLang;
  /** A live cue is on screen - the actions have a line to act on. */
  enabled: boolean;
  saved: boolean;
  saving: boolean;
  onSave: () => void;
  explaining: boolean;
  explanation: string | null;
  onExplain: () => void;
  translating: boolean;
  translation: string | null;
  /** Offered only when no English line is on screen. */
  onTranslate?: () => void;
  /** Japanese only: the full word-by-word analysis. */
  onBreakdown?: () => void;
  /** Open the "This line" sheet (PhoneLineSheet). */
  onOpenSheet: () => void;
}

const spinner = (
  <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" aria-hidden="true">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
  </svg>
);

// #6b7280 = gray-500 spelled out: text-parser.css brightens .text-gray-500 to
// nord4 in dark mode, and these stay muted.
const idle = "text-[#6b7280] dark:text-[#81a1c1] hover:text-gray-800 dark:hover:text-[#eceff4] hover:bg-gray-100 dark:hover:bg-[#434c5e]";
// max-[379px]: a 360px-wide phone fits the four buttons only without side padding.
const btn = "inline-flex items-center justify-center gap-1 min-h-[36px] px-2 max-[379px]:px-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors active:scale-95 touch-manipulation disabled:opacity-40 disabled:pointer-events-none";

/**
 * The current line's tools on a phone: one fixed row under the caption,
 * inside the pinned player. Every button keeps its place on every cue - the
 * row never wraps or changes height - and anything that takes room to read
 * (grammar notes, the AI explanation, a translation) opens in a sheet, so
 * nothing under the player ever moves. They used to live in the transcript's
 * current row, which changed height on every cue.
 */
export default function PhoneLineTools({
  text, lang, enabled, saved, saving, onSave, explaining, explanation, onExplain,
  translating, translation, onTranslate, onBreakdown, onOpenSheet,
}: Omit<PhoneLineToolsProps, "en">) {
  const points = useLineGrammar(text, lang) ?? [];

  return (
      <div className="h-9 flex items-center justify-between overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="This line">
        <button
          type="button"
          onClick={() => onOpenSheet()}
          disabled={points.length === 0}
          className={`${btn} ${points.length > 0 ? "text-purple-700 dark:text-[#b48ead] hover:bg-purple-50 dark:hover:bg-[#b48ead]/20" : idle}`}
          aria-label={points.length > 0 ? `${points.length} grammar point${points.length !== 1 ? "s" : ""} in this line` : "No grammar points found in this line"}
        >
          <AcademicCapIcon className="w-3.5 h-3.5" />
          <span>Grammar</span>
          {/* Fixed width: a count arriving must not nudge the other buttons */}
          <span className="w-3 text-left tabular-nums">{points.length > 0 ? points.length : ""}</span>
        </button>
        <button
          type="button"
          onClick={onSave}
          disabled={!enabled || saving}
          aria-pressed={saved}
          className={`${btn} ${saved ? "text-indigo-600 dark:text-[#88c0d0]" : idle}`}
        >
          {saved ? <BookmarkSolidIcon className="w-3.5 h-3.5" /> : <BookmarkIcon className="w-3.5 h-3.5" />}
          {/* One width for all three states */}
          <span className="min-w-[3.25rem] text-left">{saving ? "Saving…" : saved ? "Saved" : "Save line"}</span>
        </button>
        <button
          type="button"
          // onExplain toggles (a second call clears the answer): ask only
          // when there is nothing to show yet, then open the sheet either way.
          onClick={() => { if (!explanation && !explaining) onExplain(); onOpenSheet(); }}
          disabled={!enabled}
          className={`${btn} ${explanation ? "text-violet-700 dark:text-[#b48ead]" : idle}`}
        >
          {explaining ? spinner : <SparklesIcon className="w-3.5 h-3.5" />}
          <span>Explain</span>
        </button>
        {onBreakdown && (
          <button type="button" onClick={onBreakdown} disabled={!enabled} className={`${btn} ${idle}`}>
            <Squares2X2Icon className="w-3.5 h-3.5" />
            <span>Breakdown</span>
          </button>
        )}
        {onTranslate && (
          <button
            type="button"
            onClick={() => { if (!translation && !translating) onTranslate(); onOpenSheet(); }}
            disabled={!enabled}
            className={`${btn} ${translation ? "text-sky-700 dark:text-[#88c0d0]" : idle}`}
          >
            {translating ? spinner : <LanguageIcon className="w-3.5 h-3.5" />}
            <span>Translate</span>
          </button>
        )}
      </div>
  );
}

interface PhoneLineSheetProps extends Pick<PhoneLineToolsProps, "text" | "en" | "lang" | "enabled" | "explaining" | "explanation" | "onExplain" | "translating" | "translation"> {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * "This line": what takes room to read about the line on screen - its grammar
 * points, the AI explanation, a translation. Rendered beside the player's
 * other sheets, not inside the pinned player (a stacking context of its own,
 * under the control bar).
 */
export function PhoneLineSheet({
  isOpen, onClose, text, en, lang, enabled, explaining, explanation, onExplain, translating, translation,
}: PhoneLineSheetProps) {
  const points = useLineGrammar(text, lang, isOpen) ?? [];
  // No line on screen any more (video changed, subtitles gone): nothing to show.
  useEffect(() => {
    if (isOpen && !text.trim()) onClose();
  }, [text, isOpen, onClose]);
  const htmlLang = lang;

  return (
      <BottomSheet isOpen={isOpen} onClose={onClose} title="This line" fixedHeight>
        <p className="subtitle-cjk text-lg leading-relaxed text-gray-900 dark:text-[#eceff4]" lang={htmlLang}>{text}</p>
        {(translation || en) && (
          <p className="mt-0.5 text-sm leading-snug text-gray-500 dark:text-[#81a1c1]">{translation || en}</p>
        )}
        {translating && !translation && (
          <p className="mt-0.5 text-sm text-blue-500 dark:text-[#88c0d0]">Translating…</p>
        )}

        {points.length > 0 && (
          <SheetSection label="Grammar in this line">
            <ul className="divide-y divide-gray-200 dark:divide-[#4c566a]">
              {points.map((p, i) => (
                <li key={`${p.title}-${i}`} className="py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead] subtitle-cjk" lang={htmlLang}>
                      {p.label ?? p.title}
                    </span>
                    {grammarLevel(p, lang) && (
                      <span className="text-[11px] text-gray-400 dark:text-[#81a1c1]">{grammarLevel(p, lang)}</span>
                    )}
                    <span className="flex-1" />
                    <Link
                      href={grammarLessonHref(p.title, lang)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] whitespace-nowrap"
                    >
                      Lesson →
                    </Link>
                  </div>
                  {p.en && <p className="mt-1 text-xs font-medium text-gray-500 dark:text-[#81a1c1]">{p.en}</p>}
                  <p className="mt-0.5 text-sm leading-snug text-gray-700 dark:text-[#d8dee9]">{p.short_explanation}</p>
                </li>
              ))}
            </ul>
          </SheetSection>
        )}

        <SheetSection label="AI explanation">
          {explanation ? (
            <div className="text-sm text-gray-700 dark:text-[#d8dee9] leading-relaxed prose prose-sm dark:prose-invert max-w-none prose-headings:text-base prose-headings:font-semibold prose-headings:mt-3 prose-headings:mb-1 prose-p:my-1 prose-ul:my-1 prose-li:my-0.5">
              <ReactMarkdown>{explanation}</ReactMarkdown>
            </div>
          ) : explaining ? (
            <p className="py-2 text-sm text-blue-500 dark:text-[#88c0d0]">Explaining this line…</p>
          ) : (
            <button
              type="button"
              onClick={onExplain}
              disabled={!enabled}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-sm text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] disabled:opacity-50 transition-colors"
            >
              <SparklesIcon className="w-4 h-4" />
              Explain this line
            </button>
          )}
        </SheetSection>
      </BottomSheet>
  );
}

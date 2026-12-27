"use client";

/**
 * "7 of 9 known" - one muted caption for a word list (Knowledge Everywhere
 * P1). Renders nothing while loading or without data (a guest with no local
 * marks), so it never shows a misleading 0. With onToggleHideKnown it is a
 * button that hides / shows the known words.
 */
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import type { StudyLang } from "@/lib/studyLang";

/** "7 of 9 known" / "7 of 9 words known". */
export function knownCaptionText(known: number, total: number, noun?: string): string {
  return `${known} of ${total}${noun ? ` ${noun}` : ""} known`;
}

export default function KnownWordsCaption({
  words,
  lang,
  noun,
  hideKnown = false,
  onToggleHideKnown,
  className = "",
}: {
  words: readonly string[];
  lang: StudyLang;
  noun?: string;
  hideKnown?: boolean;
  onToggleHideKnown?: () => void;
  className?: string;
}) {
  const { counts, ready } = useLexemeStates(words, lang);
  if (!ready || counts.total === 0) return null;
  const text = knownCaptionText(counts.known, counts.total, noun);
  const base = `text-xs text-gray-500 dark:text-[#81a1c1] ${className}`;
  if (!onToggleHideKnown) return <span className={base}>{text}</span>;
  const Icon = hideKnown ? EyeIcon : EyeSlashIcon;
  return (
    <button
      type="button"
      onClick={onToggleHideKnown}
      aria-pressed={hideKnown}
      title={hideKnown ? "Show known words" : "Hide known words"}
      className={`inline-flex items-center gap-1 rounded transition-colors hover:text-indigo-600 dark:hover:text-[#88c0d0] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${base}`}
    >
      {text}
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useLineGrammar } from "@/features/parser/lineGrammar";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import { grammarChipTone, grammarDeckLine, type GrammarChipTone } from "@/features/grammarpoint/grammarCaption";

interface LineGrammarProps {
  /** The line on screen (live cue or preview). */
  text: string;
  lang: "ja";
  className?: string;
  /** Centre the chips (desktop, under the centred line). */
  center?: boolean;
  /** Rendered after the chips in the same row (desktop: the line actions);
      the row shows even when the line has no grammar points. */
  trailing?: React.ReactNode;
}

type GrammarLang = "ja";

/** Level label of a grammar point: "N4". */
export function grammarLevel(p: { jlpt_level?: string; level?: string }, lang: GrammarLang): string {
  const raw = p.jlpt_level || p.level || "";
  
  return raw.replace("JLPT_", "");
}

// Same slug as the grammar lists, the sitemap and the canonical tag
// ("/" becomes "-"), or titles like 〜たり/〜たりする link to a dead URL.
export function grammarLessonHref(title: string, lang: GrammarLang): string {
  return `${"/japanese"}/grammarpoint/${encodeURIComponent(title.replace(/\//g, "-"))}`;
}

const ACCENT_CHIP = {
  open: "bg-purple-100 dark:bg-[#b48ead]/40 text-purple-800 dark:text-[#eceff4]",
  rest: "bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead] hover:bg-purple-100 dark:hover:bg-[#b48ead]/40",
};
// Known points recede to the muted chip; learning / due keep the accent (and
// carry the state dot); unseen points are unchanged.
const CHIP_TONE: Record<GrammarChipTone, { open: string; rest: string }> = {
  plain: ACCENT_CHIP,
  learning: ACCENT_CHIP,
  known: {
    open: "bg-gray-200 dark:bg-[#4c566a] text-gray-700 dark:text-[#eceff4]",
    rest: "bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#d8dee9] hover:bg-gray-200 dark:hover:bg-[#4c566a]",
  },
};

/**
 * Grammar in the current line, always visible as chips (title + level) -
 * tap one for its explanation and lesson. One component for every engine,
 * desktop and phone; it replaced a collapsed accordion and a "Patterns"
 * button that showed the same data twice.
 */
export default function LineGrammar({ text, lang, className = "", center = false, trailing }: LineGrammarProps) {
  const points = useLineGrammar(text, lang) ?? [];
  // One shared grammar-status request however many lines render; none signed out.
  const grammar = useGrammarStatus(lang);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => { setOpen(null); }, [text]);

  if (points.length === 0 && !trailing) return null;
  const level = (p: (typeof points)[number]) => grammarLevel(p, lang);
  const lessonHref = (title: string) => grammarLessonHref(title, lang);
  const htmlLangOf = lang;
  const active = open !== null ? points[open] : null;
  // Tint only: the chip's box never changes with the learner's state.
  const toneOf = (p: (typeof points)[number]): GrammarChipTone => grammarChipTone(grammar.get(p.title));
  const chip = (p: (typeof points)[number], i: number) => {
    const tone = toneOf(p);
    return (
      <button
        key={`${p.title}-${i}`}
        type="button"
        onClick={() => setOpen(open === i ? null : i)}
        aria-expanded={open === i}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium transition-colors ${
          open === i ? CHIP_TONE[tone].open : CHIP_TONE[tone].rest
        }`}
      >
        {tone === "learning" ? (
          <GrammarStateDot title={p.title} lang={lang} point={grammar.get(p.title) ?? null} />
        ) : (
          // the dot's slot stays reserved, so the chip keeps its width when status arrives
          <span className="inline-block w-1.5 h-1.5 shrink-0" aria-hidden="true" />
        )}
        <span className="subtitle-cjk" lang={htmlLangOf}>{p.label ?? p.title}</span>
        {level(p) && <span className="text-[10px] font-normal opacity-70">{level(p)}</span>}
      </button>
    );
  };

  return (
    <div className={className}>
      {center && trailing ? (
        // Centred with actions: the actions hold the middle of the row and the
        // chips line up to their left on one row, so the buttons stay exactly
        // where they are whether this line has no grammar point or five.
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3">
          <div className="min-w-0 flex items-center gap-1.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Grammar in this line">
            {points.map((p, i) => (
              <span key={`${p.title}-${i}`} className={`flex-shrink-0 ${i === 0 ? "ml-auto" : ""}`}>{chip(p, i)}</span>
            ))}
          </div>
          {trailing}
          <div />
        </div>
      ) : (
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${center ? "justify-center" : ""}`}>
      {points.length > 0 && (
      <div className={`flex flex-wrap items-center gap-1.5 ${center ? "justify-center" : ""}`} role="group" aria-label="Grammar in this line">
        {points.map((p, i) => chip(p, i))}
      </div>
      )}
      {trailing}
      </div>
      )}
      {active && (
        <div className={`mt-1.5 pl-2.5 border-l-2 border-purple-300 dark:border-[#b48ead]/60 ${center ? "max-w-2xl mx-auto" : ""}`}>
          {active.en && <p className="text-xs font-medium text-gray-500 dark:text-[#81a1c1]">{active.en}</p>}
          <p className="text-sm leading-snug text-gray-700 dark:text-[#d8dee9]">{active.short_explanation}</p>
          {grammar.ready && !grammar.guest && (
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">{grammarDeckLine(grammar.get(active.title))}</p>
          )}
          <Link
            href={lessonHref(active.title)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 inline-block text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
          >
            Open lesson →
          </Link>
        </div>
      )}
    </div>
  );
}

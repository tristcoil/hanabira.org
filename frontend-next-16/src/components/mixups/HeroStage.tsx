"use client";

// One stage, several ways to look: Strokes (the drawn diff), Blink (the
// comparator) and Typefaces for kanji; Words (pitch) and Typefaces for the
// word families. A quiet switch underneath; the last choice is remembered.

import { useEffect, useState, type ReactNode } from "react";
import StrokeDiff, { type StrokeDiffMember } from "./StrokeDiff";
import Comparator from "./Comparator";
import TypefaceTriad from "./TypefaceTriad";

type View = "strokes" | "blink" | "type" | "words";

const VIEW_KEY = "hanabira_mixups_view_v1";

const LABEL: Record<View, { glyph: string; text: string }> = {
  strokes: { glyph: "筆", text: "Strokes" },
  blink: { glyph: "比", text: "Blink" },
  type: { glyph: "書", text: "Typefaces" },
  words: { glyph: "言", text: "Words" },
};

interface Props {
  kind: "kanji" | "word";
  members: StrokeDiffMember[];
  /** The word-family hero (server-rendered WordHero) */
  children?: ReactNode;
}

export default function HeroStage({ kind, members, children }: Props) {
  const views: View[] = kind === "kanji" ? ["strokes", "blink", "type"] : ["words", "type"];
  const [view, setView] = useState<View>(views[0]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY) as View | null;
      if (saved && views.includes(saved)) setView(saved);
    } catch {}
    // views is derived from `kind`, which never changes on a page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
  };

  const texts = members.map((m) => m.text);
  const uniqueTexts = [...new Set(texts)];

  return (
    <div>
      <div className="min-h-[12rem] flex flex-col justify-center">
        {view === "strokes" && <StrokeDiff members={members} />}
        {view === "blink" && <Comparator members={members} />}
        {view === "words" && children}
        {view === "type" && <TypefaceTriad texts={uniqueTexts} words={kind === "word"} />}
      </div>
      <div className="mt-5 flex justify-center gap-1" role="tablist" aria-label="How to look at them">
        {views.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={v === view}
            onClick={() => pick(v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs transition-colors ${
              v === view
                ? "bg-white dark:bg-[#3b4252] text-gray-900 dark:text-[#eceff4] shadow-sm"
                : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
            }`}
          >
            <span lang="ja" className="text-sm">
              {LABEL[v].glyph}
            </span>
            {LABEL[v].text}
          </button>
        ))}
      </div>
    </div>
  );
}

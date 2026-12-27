"use client";

import React from "react";

// Renders bracket ruby - "日本人[にほんじん]は" → 日本人 with にほんじん above.
//
// Deliberately data-free: the guided-path sentence map lives in
// features/lesson-engine/furigana and is imported only by the code that
// *produces* annotated strings, so the shared quiz pages (kanji, vocab, JLPT
// drills) don't carry 44 KB of lesson data they never render.

const RUBY_RE = /([一-龯々]+)\[([^\]]+)\]/g;

/** Strip ruby annotations back to plain text. */
export const stripRuby = (text: string): string => text.replace(/\[[^\]]*\]/g, "");

interface FuriProps {
  /** Bracket-annotated text; plain text renders unchanged. */
  text: string;
  /** When false, readings are hidden (the learner's toggle). */
  show?: boolean;
  className?: string;
}

export const Furi: React.FC<FuriProps> = ({ text, show = true, className }) => {
  if (!show) return <span className={className}>{stripRuby(text)}</span>;

  const nodes: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(RUBY_RE)) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    nodes.push(
      <ruby key={key++}>
        {m[1]}
        <rp>(</rp>
        <rt className="text-[0.6em] font-normal text-gray-600 dark:text-[#d8dee9]">{m[2]}</rt>
        <rp>)</rp>
      </ruby>
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));

  return <span className={className}>{nodes}</span>;
};


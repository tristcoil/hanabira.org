"use client";

import { useState } from "react";

/** Click-to-reveal spoiler (``||hidden||`` in markdown). Used on the forum so
 *  people can post answers/translations without spoiling them for others. */
export default function SpoilerText({ children }: { children: React.ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={revealed ? "Spoiler revealed" : "Reveal spoiler"}
      aria-expanded={revealed}
      onClick={() => setRevealed(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setRevealed(true);
        }
      }}
      className={
        revealed
          ? "rounded px-1 bg-gray-100 dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4]"
          : "rounded px-1 bg-gray-800 dark:bg-[#2e3440] text-transparent cursor-pointer select-none hover:bg-gray-700 dark:hover:bg-[#434c5e] transition-colors"
      }
      title={revealed ? undefined : "Click to reveal"}
    >
      {children}
    </span>
  );
}

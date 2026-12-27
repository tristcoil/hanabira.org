"use client";

// "Any number": the wheel's rule applied beyond ten. The last number word
// decides, and the reader says which slice of the wheel the number behaves
// like - one tap turns the wheel there.

import { useEffect, useState } from "react";
import { MINCHO } from "@/features/sound-families/ComponentGlyph";
import { countRange, numberKanji, readCount, type Counter } from "./counters";
import CountVisual from "./CountVisual";

const SUGGEST: Record<string, number[]> = {
  en: [108, 350, 1000, 4800],
  nen: [2026, 1964, 20],
  ji: [14, 17, 24],
  fun: [15, 30, 45],
  nichi: [14, 20, 24, 31],
  sai: [20, 21, 88],
};

export default function NumberReader({ counter, start, onLike, inkOf }: { counter: Counter; start: number; onLike: (n: number) => void; inkOf: (like: number | null) => string }) {
  const [lo, hi] = countRange(counter);
  const [raw, setRaw] = useState(String(start));
  useEffect(() => setRaw(String(start)), [start, counter.id]);
  const n = Number(raw.replace(/[,\s]/g, ""));
  const r = raw && Number.isInteger(n) ? readCount(counter, n) : null;
  const suggest = SUGGEST[counter.id] ?? [11, 20, 100, 300, 1000, 8000];

  return (
    <div className="mt-6 rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white/80 dark:bg-[#3b4252]/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">Any number</p>
        <div className="flex flex-wrap gap-1">
          {suggest.filter((x) => x >= lo && x <= hi).map((x) => (
            <button key={x} type="button" onClick={() => setRaw(String(x))} className="px-2 py-0.5 rounded-md text-xs border border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#88c0d0]">
              {x.toLocaleString()}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          inputMode="numeric"
          value={raw}
          onChange={(e) => setRaw(e.target.value.replace(/[^\d,]/g, "").slice(0, 10))}
          aria-label={`A number to count with ${counter.glyph}`}
          className="w-32 rounded-md px-3 py-1.5 text-lg tabular-nums border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
        />
        <span lang="ja" className="text-2xl text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
          {counter.glyph}
        </span>
        <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
          {lo.toLocaleString()}-{hi.toLocaleString()}
        </span>
      </div>
      {r ? (
        <div className="mt-3 space-y-2" aria-live="polite">
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span lang="ja" className="text-2xl text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
              {counter.native && n === 10 ? "十" : `${numberKanji(n)}${counter.native ? "つ" : counter.glyph}`}
            </span>
            <span lang="ja" className="text-xl text-gray-800 dark:text-[#d8dee9]">
              {r.span ? (
                <>
                  {r.kana.slice(0, r.span[0])}
                  <span className={`font-medium ${inkOf(r.like)}`}>{r.kana.slice(r.span[0], r.span[1])}</span>
                  {r.kana.slice(r.span[1])}
                </>
              ) : (
                r.kana
              )}
            </span>
          </p>
          <p className="text-sm text-gray-600 dark:text-[#d8dee9]" lang="en">
            {r.rule}{" "}
            {r.like !== null && r.like !== n && (
              <button type="button" onClick={() => onLike(r.like!)} className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                See slice {r.like} →
              </button>
            )}
          </p>
          <CountVisual counter={counter} n={n} />
        </div>
      ) : (
        <p className="mt-3 text-sm italic text-gray-500 dark:text-[#81a1c1]">
          {raw ? `${counter.glyph} counts from ${lo} to ${hi.toLocaleString()}.` : "Type a number."}
        </p>
      )}
    </div>
  );
}

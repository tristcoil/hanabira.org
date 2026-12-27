// Readings, each with the words that use it - the core of a kanji page.
// Server component: the overflow of each group sits in a native <details>.
// The learner's state (a dot per word, "k of N known" per group) comes from
// client islands that render the server markup until a signed-in learner's
// knowledge loads.

import Link from "next/link";
import AudioButton from "@/components/flashcards/AudioButton";
import type { KpEntry, KpWord } from "./types";
import { readingGroups, splitReading } from "./data";
import { KanjiWordDot, KnownOfCount } from "./KanjiWordsKnowledge";

const SHOWN = 3;

function WordRow({ w, ch }: { w: KpWord; ch: string }) {
  const word = (
    <span lang="ja" className="text-lg text-gray-900 dark:text-[#eceff4]">
      {[...w.w].map((c, i) => (
        <span key={i} className={c === ch ? "text-indigo-600 dark:text-[#88c0d0]" : undefined}>
          {c}
        </span>
      ))}
    </span>
  );
  return (
    <li className="py-2 flex items-center gap-3">
      <KanjiWordDot word={w.w} />
      <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
        <span className="flex items-baseline gap-2 shrink-0">
          {w.p ? (
            <Link href={`/japanese/vocabulary/${encodeURIComponent(w.w)}`} className="hover:underline decoration-gray-300 dark:decoration-[#4c566a] underline-offset-4">
              {word}
            </Link>
          ) : (
            word
          )}
          <span lang="ja" className="text-sm text-gray-500 dark:text-[#81a1c1]">
            {w.r.slice(0, w.s[0])}
            <span className="text-indigo-600 dark:text-[#88c0d0]">{w.r.slice(w.s[0], w.s[1])}</span>
            {w.r.slice(w.s[1])}
          </span>
        </span>
        <span className="min-w-0 truncate text-sm text-gray-600 dark:text-[#d8dee9]">{w.e}</span>
      </div>
      {w.l && <span className="text-[10px] text-gray-400 dark:text-[#81a1c1] tabular-nums">{w.l}</span>}
      {w.a ? <AudioButton src={w.a} size="sm" label={`Hear ${w.w}`} /> : <span className="w-8 shrink-0" aria-hidden="true" />}
    </li>
  );
}

function WordList({ words, ch }: { words: KpWord[]; ch: string }) {
  const head = words.slice(0, SHOWN);
  const rest = words.slice(SHOWN);
  return (
    <>
      <ul className="divide-y divide-gray-100 dark:divide-[#4c566a]/60">
        {head.map((w) => (
          <WordRow key={`${w.w}|${w.r}`} w={w} ch={ch} />
        ))}
      </ul>
      {rest.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer list-none py-1.5 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">
              {rest.length} more {rest.length === 1 ? "word" : "words"}
            </span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ul className="divide-y divide-gray-100 dark:divide-[#4c566a]/60 border-t border-gray-100 dark:border-[#4c566a]/60">
            {rest.map((w) => (
              <WordRow key={`${w.w}|${w.r}`} w={w} ch={ch} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function ReadingLabel({ v, t }: { v: string; t: "on" | "kun" }) {
  const [stem, okuri] = splitReading(v);
  return (
    <span className="flex items-baseline gap-2">
      <span lang="ja" className="text-xl font-medium text-gray-900 dark:text-[#eceff4]">
        {stem}
        {okuri && <span className="text-gray-400 dark:text-[#81a1c1]">{okuri}</span>}
      </span>
      <span
        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${
          t === "on"
            ? "bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]"
            : "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
        }`}
        title={t === "on" ? "On'yomi - the Chinese-derived reading, mostly in compounds" : "Kun'yomi - the native Japanese reading, often with okurigana"}
      >
        {t === "on" ? "on" : "kun"}
      </span>
    </span>
  );
}

export default function KanjiWords({ ch, entry }: { ch: string; entry: KpEntry }) {
  const { used, special, rare } = readingGroups(entry);
  return (
    <div className="space-y-5">
      {used.map(({ reading, words }) => (
        <div key={`${reading.t}${reading.v}`}>
          <div className="flex items-baseline justify-between gap-3 border-b border-gray-200 dark:border-[#4c566a] pb-1">
            <ReadingLabel v={reading.v} t={reading.t} />
            <KnownOfCount words={words.map((w) => w.w)} />
          </div>
          <WordList words={words} ch={ch} />
        </div>
      ))}
      {special.length > 0 && (
        <div>
          <div className="flex items-baseline justify-between gap-3 border-b border-gray-200 dark:border-[#4c566a] pb-1">
            <span className="text-sm font-medium text-gray-700 dark:text-[#d8dee9]" title="These words take a reading of their own, read as a whole (jukujikun) or with a sound no single reading explains">
              Special readings
            </span>
            <KnownOfCount words={special.map((w) => w.w)} />
          </div>
          <WordList words={special} ch={ch} />
        </div>
      )}
      {rare.length > 0 && (
        <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
          Also in dictionaries, rarely in everyday words:{" "}
          <span lang="ja">
            {rare.map((r, i) => {
              const [stem, okuri] = splitReading(r.v);
              return (
                <span key={r.v}>
                  {i > 0 && "、"}
                  {stem}
                  {okuri && <span className="opacity-70">{okuri}</span>}
                </span>
              );
            })}
          </span>
        </p>
      )}
    </div>
  );
}

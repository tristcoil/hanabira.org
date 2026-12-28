"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AcademicCapIcon, ArrowDownTrayIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import { KANJI_NEUTRAL, KANJI_STATE_META, kanjiStateLabel, kanjiStatusOf } from "@/features/coverage/kanjiState";
import KanjiKnownDot from "@/features/coverage/KanjiKnownDot";
import LearnKanjiHere from "@/features/coverage/LearnKanjiHere";
import { kanjiWordCounts } from "@/features/coverage/kanjiWordCounts";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { commitKana } from "@/utils/kana/kanaInput";
import { getLevelBgColor, getLevelDescription } from "./levelMeta";

export interface IndexKanji {
  /** the character */
  c: string;
  /** JLPT level ("" = jōyō outside the lists) */
  l: string;
  /** up to three meanings */
  m: string[];
  /** first on'yomi / kun'yomi, for the reading label and search */
  on: string[];
  kun: string[];
  /** stroke count */
  s: number;
  /** 1 = a jōyō supplement kanji: searchable, not in the level grids */
  x?: 1;
}

const LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;
type Level = (typeof LEVELS)[number];
type Sort = "common" | "strokes" | "foryou";
type Label = "meaning" | "reading";

const hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const bareReading = (r: string) => hira(r.replace(/[.-]/g, ""));
const KANJI_RE = /[一-龯㐀-䶿]/g;

/** Kanji matching a query: pasted Japanese → its kanji in text order;
 *  kana or romaji → readings; English → meanings (whole words first). */
function search(all: IndexKanji[], raw: string): { hits: IndexKanji[]; missing: string[]; pasted: boolean } {
  const q = raw.trim();
  const byChar = new Map(all.map((k) => [k.c, k]));
  const kanji = q.match(KANJI_RE);
  if (kanji) {
    const uniq = [...new Set(kanji)];
    return { hits: uniq.map((c) => byChar.get(c)).filter((k): k is IndexKanji => !!k), missing: uniq.filter((c) => !byChar.has(c)), pasted: true };
  }
  const lower = q.toLowerCase();
  const kana = /^[a-z' -]+$/.test(lower) ? hira(commitKana(lower.replace(/[ -]/g, ""), "hiragana")) : hira(lower);
  const isKana = /^[ぁ-ゖー]+$/.test(kana);
  const scored: { k: IndexKanji; score: number }[] = [];
  for (const k of all) {
    let score = 0;
    if (/^[a-z]/.test(lower)) {
      for (const m of k.m) {
        const ml = m.toLowerCase();
        if (ml === lower) score = Math.max(score, 4);
        else if (ml.split(/[\s,/()-]+/).includes(lower)) score = Math.max(score, 3);
        else if (lower.length >= 3 && (ml.startsWith(lower) || ml.split(/[\s,/()-]+/).some((w) => w.startsWith(lower)))) score = Math.max(score, 2);
      }
    }
    if (isKana) {
      for (const r of [...k.on, ...k.kun]) {
        const b = bareReading(r);
        if (b === kana) score = Math.max(score, 3.5);
        else if (kana.length >= 2 && b.startsWith(kana)) score = Math.max(score, 1);
      }
    }
    if (score) scored.push({ k, score });
  }
  scored.sort((a, b) => b.score - a.score || levelOrder(a.k.l) - levelOrder(b.k.l));
  return { hits: scored.slice(0, 120).map((s) => s.k), missing: [], pasted: false };
}
const levelOrder = (l: string) => {
  const i = LEVELS.indexOf(l as Level);
  return i < 0 ? 5 : i;
};

export default function KanjiIndex({ kanji }: { kanji: IndexKanji[] }) {
  const [level, setLevel] = useState<Level>("N5");
  const [sort, setSort] = useState<Sort>("common");
  const [label, setLabel] = useState<Label>("meaning");
  const [query, setQuery] = useState("");
  // Personal layer (signed-in only): flashcards + drawing
  // knowledge, live - a kanji queued from the paste line gets its dot here.
  const kk = useKnownKanji();
  const kw = useWordKnowledge("ja");
  const inputRef = useRef<HTMLInputElement>(null);

  // Level from the URL hash (/kanji#N3, linked from kanji pages); remembered
  // view preferences from the last visit.
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1).toUpperCase();
      if (LEVELS.includes(h as Level)) setLevel(h as Level);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    try {
      const prefs = JSON.parse(localStorage.getItem("kanjiIndexPrefs") || "{}");
      if (prefs.sort === "strokes" || prefs.sort === "foryou") setSort(prefs.sort);
      if (prefs.label === "reading") setLabel("reading");
    } catch {
      /* storage unavailable */
    }
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("kanjiIndexPrefs", JSON.stringify({ sort, label }));
    } catch {
      /* storage unavailable */
    }
  }, [sort, label]);

  // "/" focuses the search, like most premium dictionaries.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // How many of the learner's words use each kanji ("in 12 of your words").
  const wordCounts = useMemo(() => (kk && kw ? kanjiWordCounts(kw) : null), [kk, kw]);

  const byLevel = useMemo(() => {
    const out = Object.fromEntries(LEVELS.map((l) => [l, [] as IndexKanji[]])) as Record<Level, IndexKanji[]>;
    for (const k of kanji) if (!k.x && out[k.l as Level]) out[k.l as Level].push(k);
    return out;
  }, [kanji]);

  const progress = useMemo(() => {
    if (!kk) return null;
    const per = {} as Record<Level, { known: number; learning: number; total: number }>;
    let known = 0;
    let learning = 0;
    let total = 0;
    for (const l of LEVELS) {
      let k = 0;
      let n = 0;
      for (const item of byLevel[l]) {
        if (kk.known.has(item.c)) k += 1;
        else if (kk.learning.has(item.c)) n += 1;
      }
      per[l] = { known: k, learning: n, total: byLevel[l].length };
      known += k;
      learning += n;
      total += byLevel[l].length;
    }
    return { per, known, learning, total };
  }, [kk, byLevel]);
  const active = !!progress && progress.known + progress.learning > 0;
  const pct = (part: number, total: number) => (part > 0 ? Math.max(1, Math.round((part / total) * 100)) : 0);

  const results = useMemo(() => (query.trim() ? search(kanji, query) : null), [kanji, query]);

  const pick = (l: Level) => {
    setLevel(l);
    setQuery("");
    history.replaceState(null, "", `#${l}`);
  };

  const statusOf = (c: string) => kanjiStatusOf(kk, c);

  // "For you" (signed-in): kanji not yet studied, the ones in most of the
  // learner's words first (ties keep the frequency order), then the rest.
  const forYou = (list: IndexKanji[]) => {
    const open = list.filter((k) => !statusOf(k.c));
    const studied = list.filter((k) => statusOf(k.c));
    open.sort((a, b) => (wordCounts?.get(b.c) ?? 0) - (wordCounts?.get(a.c) ?? 0));
    return [...open, ...studied];
  };
  // A remembered "For you" falls back to the common order until signed in.
  const sortBy: Sort = sort === "foryou" && !kk ? "common" : sort;
  const sorted = (list: IndexKanji[]) =>
    sortBy === "strokes" ? [...list].sort((a, b) => a.s - b.s) : sortBy === "foryou" ? forYou(list) : list;

  const tile = (k: IndexKanji, showLevel = false) => {
    const status = statusOf(k.c);
    // Same label as the kanji page pill.
    const suffix = kanjiStateLabel(kk, k.c);
    const inWords = wordCounts?.get(k.c) ?? 0;
    const reading = k.on[0] ?? k.kun[0]?.replace(/\..*$/, "") ?? "";
    const caption = label === "reading" ? reading.replace(/^-|-$/g, "") : k.m[0] ?? "";
    const tip = [
      k.m.join(", "),
      [...k.on.slice(0, 2), ...k.kun.slice(0, 2)].join("・"),
      suffix,
      inWords > 0 ? `in ${inWords} of your ${inWords === 1 ? "word" : "words"}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <Link
        key={k.c}
        href={`/kanji/${encodeURIComponent(k.c)}`}
        title={tip}
        className={`group relative flex flex-col items-center justify-center rounded-md px-1 py-2 transition-colors ${
          status === "known" || status === "learning" ? KANJI_STATE_META[status].tile : KANJI_NEUTRAL.tile
        }`}
      >
        {/* Queued kanji carry a quiet corner dot instead of a tint. */}
        {status === "queued" && <KanjiKnownDot char={k.c} kk={kk} className="top-1 left-1" />}
        <span lang="ja" className="text-2xl md:text-[1.7rem] leading-none text-gray-800 dark:text-[#d8dee9] group-hover:text-indigo-600 dark:group-hover:text-[#88c0d0] transition-colors">
          {k.c}
        </span>
        <span lang={label === "reading" ? "ja" : undefined} className="mt-1 max-w-full truncate text-center text-[10px] leading-tight text-gray-400 dark:text-[#81a1c1]">
          {caption}
        </span>
        {showLevel && (
          <span className="absolute top-0.5 right-1 text-[8px] text-gray-300 dark:text-[#4c566a]">{k.l || "J"}</span>
        )}
      </Link>
    );
  };

  const chip = (on: boolean) =>
    `px-2.5 py-1 rounded-md text-xs transition-colors ${
      on
        ? "bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] shadow-sm"
        : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
    }`;

  const levelList = sorted(byLevel[level]);
  const lp = progress?.per[level];

  return (
    <>
      {/* Personal progression strip - only once known-kanji data is in */}
      {active && progress && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <AcademicCapIcon className="w-5 h-5 text-purple-700 dark:text-[#b48ead] shrink-0" aria-hidden="true" />
          <span className="text-gray-900 dark:text-[#eceff4]">
            <strong className="font-semibold">{pct(progress.known, progress.total)}%</strong>{" "}
            <span className="text-gray-600 dark:text-[#d8dee9]">
              · {progress.known.toLocaleString()} of {progress.total.toLocaleString()} JLPT kanji known
            </span>
          </span>
          {progress.learning > 0 && <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{progress.learning.toLocaleString()} in training</span>}
          <Link
            href="/japanese/flashcards"
            className="ml-auto inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead] hover:bg-purple-100 dark:hover:bg-[#b48ead]/40 transition-colors"
          >
            Study in flashcards →
          </Link>
        </div>
      )}

      {/* Controls: search, level, view */}
      <div className="md:sticky md:top-2 z-30 rounded-xl bg-white/95 dark:bg-[#3b4252]/95 md:backdrop-blur shadow-sm border border-gray-200 dark:border-[#4c566a] p-3 sm:p-4">
        <div className="relative rounded-md shadow-sm">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <MagnifyingGlassIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
          </div>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Meaning, reading or romaji - or paste text"
            aria-label="Search kanji"
            className="block w-full rounded-md py-2.5 pl-10 pr-10 text-base sm:text-sm border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0] [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
            >
              <XMarkIcon className="h-4 w-4" />
            </button>
          ) : (
            <kbd className="hidden md:flex absolute inset-y-0 right-0 pr-3 items-center text-xs text-gray-300 dark:text-[#4c566a] pointer-events-none">/</kbd>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="-mx-1 px-1 flex gap-1 overflow-x-auto" role="group" aria-label="JLPT level">
            {LEVELS.map((l) => {
              const p = progress?.per[l];
              const on = !results && level === l;
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => pick(l)}
                  aria-pressed={on}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-sm transition-colors ${
                    on
                      ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] font-medium"
                      : "text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e]"
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${getLevelBgColor(l)}`} aria-hidden="true" />
                  {l}
                  <span className="hidden sm:inline text-xs text-gray-400 dark:text-[#81a1c1] tabular-nums">
                    {active && p ? `${pct(p.known, p.total)}%` : byLevel[l].length.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-gray-100 dark:bg-[#2e3440] p-0.5" role="group" aria-label="Sort">
              <button type="button" onClick={() => setSort("common")} aria-pressed={sortBy === "common"} className={chip(sortBy === "common")}>
                Common
              </button>
              <button type="button" onClick={() => setSort("strokes")} aria-pressed={sortBy === "strokes"} className={chip(sortBy === "strokes")}>
                Strokes
              </button>
              {kk && (
                <button
                  type="button"
                  onClick={() => setSort("foryou")}
                  aria-pressed={sortBy === "foryou"}
                  title="Kanji you have not studied yet, the ones in most of your words first"
                  className={chip(sortBy === "foryou")}
                >
                  For you
                </button>
              )}
            </div>
            <div className="inline-flex rounded-lg bg-gray-100 dark:bg-[#2e3440] p-0.5" role="group" aria-label="Tile label">
              <button type="button" onClick={() => setLabel("meaning")} aria-pressed={label === "meaning"} className={chip(label === "meaning")}>
                Meaning
              </button>
              <button type="button" onClick={() => setLabel("reading")} aria-pressed={label === "reading"} className={chip(label === "reading")}>
                <span lang="ja">読み</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Search results */}
      {results && (
        <section aria-live="polite" className="mt-6">
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
              {results.pasted
                ? `${results.hits.length} ${results.hits.length === 1 ? "kanji" : "kanji"} in your text`
                : results.hits.length
                  ? `${results.hits.length}${results.hits.length === 120 ? "+" : ""} kanji match “${query.trim()}”`
                  : `Nothing matches “${query.trim()}” - try a meaning like “water”, a reading like “mizu”, or paste a sentence.`}
              {results.missing.length > 0 && (
                <span className="ml-2 text-xs text-gray-500 dark:text-[#81a1c1]">
                  (not in the lists: <span lang="ja">{results.missing.join(" ")}</span>)
                </span>
              )}
            </p>
            {/* Signed-in only: offer the pasted kanji not studied yet as one batch. */}
            {results.pasted && <LearnKanjiHere text={query} label="in your text" compact />}
          </div>
          {results.hits.length > 0 && (
            <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm dark:border dark:border-[#4c566a] p-3 sm:p-4">
              <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12 gap-1">{results.hits.map((k) => tile(k, true))}</div>
            </div>
          )}
        </section>
      )}

      {/* Level grids: every level is in the HTML (crawlable), one is shown */}
      {LEVELS.map((l) => {
        const list = l === level ? levelList : byLevel[l];
        const hidden = !!results || l !== level;
        return (
          <section key={l} id={l} aria-labelledby={`h-${l}`} hidden={hidden} className="mt-6 scroll-mt-24">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id={`h-${l}`} className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                JLPT {l} kanji
                <span className="ml-2 text-sm font-normal text-gray-500 dark:text-[#81a1c1]">
                  {byLevel[l].length.toLocaleString()}
                  <span className="hidden sm:inline"> · {getLevelDescription(l).split(" - ")[1]}</span>
                </span>
              </h2>
              <span className="flex items-center gap-4 text-xs">
                {active && lp && l === level && (
                  <span className="text-gray-500 dark:text-[#81a1c1] tabular-nums">
                    <span className="text-green-700 dark:text-[#a3be8c] font-medium">{lp.known} known</span>
                    {lp.learning > 0 && <> · {lp.learning} learning</>}
                  </span>
                )}
                <a
                  href={`/downloads/pdf/hanabira_jlpt_${l.toLowerCase()}_kanji_writing.pdf`}
                  download
                  className="inline-flex items-center gap-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                >
                  <ArrowDownTrayIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  Writing sheets
                </a>
              </span>
            </div>
            <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm dark:border dark:border-[#4c566a] p-3 sm:p-4">
              <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12 gap-1">{list.map((k) => tile(k))}</div>
            </div>
          </section>
        );
      })}
    </>
  );
}

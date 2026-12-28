"use client";

import Link from "next/link";
import React, { useRef } from "react";
import { useState, useEffect, useCallback } from "react";
import { useKnownKanji, type KnownKanji } from "@/features/coverage/useKnownKanji";
import { kanjiStatusOf } from "@/features/coverage/kanjiState";
import KanjiKnownDot from "@/features/coverage/KanjiKnownDot";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";
import { bumpGlobalClicks } from "@/app/japanese/quick_vocab/helpers";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import {
  BoltIcon,
  SpeakerWaveIcon,
  ChevronDownIcon,
  ArrowTopRightOnSquareIcon,
  BookOpenIcon,
  InformationCircleIcon,
} from "@heroicons/react/24/outline";
import AddKanjiButton from "@/features/coverage/AddKanjiButton";

//http://localhost:3000/japanese/kanji_overview

const LEVELS = [
  { label: "JLPT N5", p_tag: "JLPT_N5" },
  { label: "JLPT N4", p_tag: "JLPT_N4" },
  { label: "JLPT N3", p_tag: "JLPT_N3" },
];

type MeaningCache = { [k: string]: string };

interface HiraganaCardProps {
  kanji: string;
  reading: string;
  k_audio: string;
  meaning?: string;
  /** the learner's kanji plane (null for guests) */
  kk: KnownKanji | null;
  p_tag: string;
}

const HiraganaCard: React.FC<HiraganaCardProps> = ({ kanji, reading, k_audio, meaning, kk, p_tag }) => {
  // Multi-character entries (若い) are cards for their first kanji.
  const char = kanji[0];
  const playAudio = () => {
    const audioElement = new Audio(k_audio);
    audioElement.play();
  };

  // The reading is revealed on hover, which is far too cheap a signal to log
  // (one mouse sweep would mint hundreds of events, and it never fires on
  // touch at all). The tap is the deliberate action - and on a phone it is
  // what opens the card - so that is what counts, once per character per
  // visit. Tagged "quick_kanji" so it feeds totalFlips/XP without polluting
  // the leaderboard's Quick Vocab board, and subject "kanji" so the flip is
  // kanji evidence, never a word event under the bare character.
  const counted = useRef(false);
  const handleCardClick = () => {
    playAudio();
    if (!counted.current) {
      counted.current = true;
      bumpGlobalClicks();
      vocabularyActivityLogger.logCardFlip(char, p_tag, { source: "quick_kanji", subject: "kanji", lang: "ja" });
    }
  };

  return (
    <div className="aspect-square cursor-pointer group" onClick={handleCardClick}>
      <div className="relative w-full h-full">
        {/* Front: kanji + meaning */}
        <div className="absolute inset-0 rounded-xl bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-sm flex flex-col items-center justify-center p-2 transition-all group-hover:opacity-0">
          <KanjiKnownDot char={char} kk={kk} className="top-1.5 right-1.5" />
          <h5 className="text-3xl sm:text-4xl text-gray-900 dark:text-[#eceff4] leading-none mb-1.5">{kanji}</h5>
          <p className="text-[10px] text-gray-500 dark:text-[#81a1c1] text-center leading-snug line-clamp-2 min-h-[2.6em] px-0.5">
            {meaning || " "}
          </p>
          <SpeakerWaveIcon className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 text-gray-300 dark:text-[#4c566a]" />
        </div>
        {/* Back: reading + audio + dictionary link */}
        <div className="absolute inset-0 rounded-xl bg-indigo-50 dark:bg-[#5e81ac]/30 border border-indigo-200 dark:border-[#5e81ac] shadow-md flex flex-col items-center justify-center p-2 opacity-0 group-hover:opacity-100 transition-all text-center">
          {kanjiJlptLevel(char) !== null && (
            <Link
              href={`/kanji/${encodeURIComponent(char)}`}
              className="absolute top-1.5 right-1.5 p-1 rounded-full pointer-events-none group-hover:pointer-events-auto text-indigo-400 dark:text-[#81a1c1] hover:text-indigo-700 dark:hover:text-[#88c0d0] hover:bg-white/70 dark:hover:bg-[#4c566a] transition-colors"
              aria-label={`${char} kanji page`}
              title="Kanji page"
              onClick={(e) => e.stopPropagation()}
            >
              <BookOpenIcon className="w-3.5 h-3.5" />
            </Link>
          )}
          <span className="text-[10px] uppercase tracking-wide text-indigo-400 dark:text-[#81a1c1] mb-0.5">Reading</span>
          <h5 className="text-base font-semibold text-indigo-700 dark:text-[#88c0d0] leading-tight">{reading}</h5>
          <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-indigo-500 dark:text-[#88c0d0]">
            <SpeakerWaveIcon className="w-3.5 h-3.5" />
            Tap to play
          </span>
          <AddKanjiButton
            character={char}
            status={kanjiStatusOf(kk, char)}
            variant="link"
            className="mt-1"
          />
          <Link
            href={`https://www.japandict.com/kanji/?s=${encodeURIComponent(kanji)}`}
            passHref
            className="absolute bottom-1.5 right-1.5 p-1 rounded-full text-indigo-400 dark:text-[#81a1c1] hover:text-indigo-700 dark:hover:text-[#88c0d0] hover:bg-white/70 dark:hover:bg-[#4c566a] transition-colors"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Look up ${kanji} in dictionary`}
            onClick={(e) => e.stopPropagation()}
          >
            <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
};

const SkeletonGrid = () => (
  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
    {Array.from({ length: 16 }).map((_, i) => (
      <div key={i} className="aspect-square rounded-xl bg-gray-100 dark:bg-[#3b4252] animate-pulse" />
    ))}
  </div>
);

// Define the type for a single item of Kanji data
interface KanjiItem { kanji: string; reading: string; k_audio: string; }
interface KanjiTableProps {
  p_tag: string;
  label: string;
  meaningCache: MeaningCache;
  setMeaningCache: React.Dispatch<React.SetStateAction<MeaningCache>>;
}

const KanjiTable: React.FC<KanjiTableProps> = ({ p_tag, label, meaningCache, setMeaningCache }) => {
  const [kanjiData, setKanjiData] = useState<KanjiItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMeanings, setLoadingMeanings] = useState(false);
  // The learner's kanji plane (flashcards, drawing declarations),
  // live: known / learning / queued decide each card's dot and whether it
  // still offers "+ Flashcards". Null for guests.
  const kk = useKnownKanji();
  const knownHere = kk ? kanjiData.filter((k) => kanjiStatusOf(kk, k.kanji[0]) === "known").length : 0;
  const meaningCacheRef = useRef(meaningCache);
  useEffect(() => {
    meaningCacheRef.current = meaningCache;
  });
  const abortRef = useRef<AbortController | null>(null);

  // Fetch kanji list for the tab
  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      if (!p_tag) return;
      setLoading(true);
      try {
        let apiUrl;
          apiUrl = process.env.REACT_APP_HOST_IP
            ? `http://${process.env.REACT_APP_HOST_IP}:8000/e-api/v1/kanji?p_tag=${p_tag}`
            : `/e-api/v1/kanji?p_tag=${p_tag}`;
        const response = await fetch(apiUrl);
        if (!response.ok) throw new Error(`Error: ${response.status}`);
        const data: KanjiItem[] = await response.json();
        if (!cancelled) setKanjiData(data);
      } catch (e: any) {
        if (!cancelled) setError(e.message || 'Failed to load');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchData();
    return () => { cancelled = true; abortRef.current?.abort(); };
  }, [p_tag]);

  // Optimized meaning fetch with shared cache + limited concurrency
  const fetchMissingMeanings = useCallback(async (chars: string[]) => {
    if (chars.length === 0) return;
    setLoadingMeanings(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const snapshot = meaningCacheRef.current;
    const toFetch = chars.filter(c => !snapshot[c]);
    if (toFetch.length === 0) { setLoadingMeanings(false); return; }

    const concurrency = 6; // tune based on backend capacity
    let index = 0;
    const results: { char: string; meanings: string[] }[] = [];

    const worker = async () => {
      while (index < toFetch.length) {
        const current = index++;
        const char = toFetch[current];
        try {
          const resp = await fetch(`/d-api/v1/kanji/${encodeURIComponent(char)}`, { signal: controller.signal });
          if (!resp.ok) continue;
          const data = await resp.json();
          if (data?.meanings?.length) {
            results.push({ char, meanings: data.meanings });
          }
        } catch (_) {
          // ignore individual failures
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, toFetch.length) }, () => worker());
    await Promise.race([
      Promise.all(workers),
      new Promise<void>((resolve) => controller.signal.addEventListener('abort', () => resolve()))
    ]);

    if (!controller.signal.aborted && results.length) {
      setMeaningCache(prev => {
        const next = { ...prev };
          results.forEach(r => { next[r.char] = r.meanings.join(', '); });
        return next; });
    }
    setLoadingMeanings(false);
  }, [setMeaningCache]);

  useEffect(() => {
    if (kanjiData.length === 0) return;
    // Use only the first kanji character for multi-character entries (e.g., 若い -> 若)
    const baseChars = Array.from(new Set(kanjiData.map(k => k.kanji[0])));
    fetchMissingMeanings(baseChars);
  }, [kanjiData, fetchMissingMeanings]);

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <BoltIcon className="w-5 h-5 mr-2 text-indigo-600 dark:text-[#88c0d0]" />
          {label}
          {loadingMeanings && (
            <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading meanings…</span>
          )}
        </h3>
        {!loading && !error && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]">
            {kk ? `${knownHere} / ${kanjiData.length} known` : `${kanjiData.length} kanji`}
          </span>
        )}
      </div>
      <div className="px-4 py-5 sm:p-6">
        {loading ? (
          <SkeletonGrid />
        ) : error ? (
          <div className="rounded-md bg-red-50 dark:bg-[#bf616a]/20 p-4 text-sm text-red-600 dark:text-[#bf616a]">
            Could not load kanji: {error}
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
            {kanjiData.map((item) => (
              <HiraganaCard
                key={item.kanji}
                kanji={item.kanji}
                reading={item.reading}
                k_audio={item.k_audio}
                // If whole word (e.g., 若い), show meaning of first kanji
                meaning={meaningCache[item.kanji] || meaningCache[item.kanji[0]]}
                kk={kk}
                p_tag={p_tag}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default function Home() {
  const [meaningCache, setMeaningCache] = useState<MeaningCache>({}); // shared across tabs
  const [activeTab, setActiveTab] = useState("JLPT_N3");
  const [showAbout, setShowAbout] = useState(false);

  const active = LEVELS.find(l => l.p_tag === activeTab) ?? LEVELS[2];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Header bar */}
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">Quick Kanji</h1>
            <p className="text-sm text-gray-500 dark:text-[#81a1c1] mt-0.5">
              One dominant reading per kanji - anchor your reading fast
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Collapsible about panel */}
        <div className="mb-6 rounded-md bg-blue-50 dark:bg-[#5e81ac]/30 overflow-hidden">
          <button
            onClick={() => setShowAbout(v => !v)}
            className="w-full flex justify-between items-center px-4 py-3 text-left transition-colors hover:bg-blue-100/60 dark:hover:bg-[#5e81ac]/40"
            aria-expanded={showAbout}
          >
            <span className="flex items-center text-sm font-semibold text-blue-700 dark:text-[#88c0d0]">
              <InformationCircleIcon className="w-4 h-4 mr-2" />
              How Quick Kanji works
            </span>
            <ChevronDownIcon
              className={`w-4 h-4 text-blue-500 dark:text-[#88c0d0] transform transition-transform ${showAbout ? "rotate-180" : ""}`}
            />
          </button>
          {showAbout && (
            <p className="px-4 pb-4 text-sm text-gray-700 dark:text-[#d8dee9] leading-relaxed">
              We pick a subset of kanji for each JLPT level that has one dominant reading. While these
              kanji generally have multiple readings, the chosen reading should be sufficient for the given
              JLPT level. This section treats specific kanji more like an alphabet, so you can anchor your
              reading around them. Once you master these sets, reading Japanese texts becomes significantly
              easier. Note this is NOT the full JLPT kanji list, and even the chosen readings are partial.
              Hover a card to reveal its reading; tap to hear the pronunciation.
            </p>
          )}
        </div>

        {/* Level pills */}
        <div className="flex flex-wrap gap-2 mb-6" role="tablist" aria-label="JLPT level">
          {LEVELS.map((level) => {
            const isActive = activeTab === level.p_tag;
            return (
              <button
                key={level.p_tag}
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(level.p_tag)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                  isActive
                    ? "bg-indigo-600 dark:bg-[#5e81ac] text-white border-indigo-600 dark:border-[#5e81ac] shadow-sm"
                    : "bg-white dark:bg-[#3b4252] text-gray-600 dark:text-[#d8dee9] border-gray-300 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#434c5e]"
                }`}
              >
                {level.label}
              </button>
            );
          })}
        </div>

        <KanjiTable
          key={active.p_tag}
          p_tag={active.p_tag}
          label={`${active.label} quick kanji`}
          meaningCache={meaningCache}
          setMeaningCache={setMeaningCache}
        />
      </main>
    </div>
  );
}

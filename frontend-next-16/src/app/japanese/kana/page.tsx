"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  MagnifyingGlassIcon,
  XMarkIcon,
  ChevronDownIcon,
  EyeIcon,
  EyeSlashIcon,
  AcademicCapIcon,
  TableCellsIcon,
  ArrowDownTrayIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";

import {
  basicRows,
  dakutenRows,
  compoundRows,
  smallKana,
  foreignCombos,
  commonHiraganaWords,
  commonKatakanaWords,
  kanaMnemonics,
  kanaLookalikes,
  kanaReadingChallenges,
  kanaAudioUrl,
  VOWEL_HEADERS,
  YOON_HEADERS,
  KanaGridRow,
} from "@/data/kana";

import CharTile from "@/components/scripts/CharTile";
import ScriptGrid, { GridRow } from "@/components/scripts/ScriptGrid";
import SectionNav from "@/components/scripts/SectionNav";
import QuizPanel, { QuizGroup, QuizGroupItem } from "@/components/scripts/QuizPanel";
import StrokeOrderModal from "@/components/scripts/StrokeOrderModal";
import NameConverter from "@/components/scripts/NameConverter";
import LookalikeSection from "@/components/scripts/LookalikeSection";
import ReadingChallenge from "@/components/scripts/ReadingChallenge";
import KanaBuilder from "@/components/scripts/KanaBuilder";
import { useScriptProgress } from "@/components/scripts/useScriptProgress";
import { getProgress } from "@/lib/path-progress";
import { pathKana } from "./stage0";

type Script = "hiragana" | "katakana";

const dApiAudio = (word: string) => `/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`;

const pronunciationRules = [
  {
    rule: "Double Consonants (Sokuon)",
    explanation: "The small 'tsu' (っ/ッ) creates a brief pause, doubling the following consonant",
    example: "がっこう (gakkō) - school",
  },
  {
    rule: "Long Vowels",
    explanation: "In hiragana, vowels are lengthened by adding another vowel. In katakana, a dash (ー) is used",
    example: "おかあさん (okāsan) - mother / カレー (karē) - curry",
  },
  {
    rule: "Particles は/へ/を",
    explanation: "When used as particles, は is pronounced 'wa', へ as 'e', and を as 'o'",
    example: "わたしは (watashi wa) - I am",
  },
  {
    rule: "Vowel Devoicing",
    explanation:
      "The vowels 'i' and 'u' are often devoiced (whispered) between voiceless consonants or at the end of words",
    example: "です (desu) is often pronounced close to 'des'",
  },
];

const SECTIONS = [
  { id: "charts", label: "Charts" },
  { id: "practice", label: "Practice" },
  { id: "write", label: "Your name" },
  { id: "lookalikes", label: "Lookalikes" },
  { id: "builder", label: "Builder" },
  { id: "words", label: "Words" },
  { id: "read", label: "Read!" },
  { id: "rules", label: "Rules & tips" },
];

const CollapsibleSection: React.FC<{ title: string; children: React.ReactNode; defaultOpen?: boolean }> = ({
  title,
  children,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="mb-3">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex justify-between items-center p-4 rounded-lg transition-all bg-gray-100 hover:bg-gray-200 dark:bg-[#3b4252] dark:hover:bg-[#434c5e] dark:border dark:border-[#4c566a]"
      >
        <span className="text-base font-semibold text-gray-900 dark:text-[#eceff4]">{title}</span>
        <ChevronDownIcon
          className={`w-5 h-5 text-gray-400 dark:text-[#81a1c1] transform transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
};

const ProgressBar: React.FC<{ label: string; count: number; total: number }> = ({ label, count, total }) => (
  <div className="w-full max-w-[16rem]">
    <div className="flex justify-between text-xs mb-1">
      <span className="font-medium text-gray-700 dark:text-[#d8dee9]">{label}</span>
      <span className="text-gray-500 dark:text-[#81a1c1]">
        {count}/{total}
      </span>
    </div>
    <div className="h-2 rounded-full bg-gray-200 dark:bg-[#434c5e] overflow-hidden">
      <div
        className="h-full rounded-full bg-indigo-500 dark:bg-[#88c0d0] transition-all"
        style={{ width: `${total ? Math.round((100 * count) / total) : 0}%` }}
      />
    </div>
  </div>
);

export default function KanaPage() {
  const [script, setScript] = useState<Script>("hiragana");
  const [revealed, setRevealed] = useState(true);
  const [searchFilter, setSearchFilter] = useState("");
  const [strokeChar, setStrokeChar] = useState<{ char: string; romaji: string } | null>(null);
  const [drill, setDrill] = useState<{ label: string; items: QuizGroupItem[]; nonce: number } | null>(null);

  const hiraProgress = useScriptProgress("hiragana");
  const kataProgress = useScriptProgress("katakana");
  // Kana known = the ones ticked on the chart plus the ones met in completed
  // Stage 0 path units. Path progress is read after mount (localStorage).
  const [taught, setTaught] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setTaught(pathKana(getProgress("ja")));
  }, []);
  const hiraKnownSet = useMemo(() => new Set([...hiraProgress.known, ...taught]), [hiraProgress.known, taught]);
  const kataKnownSet = useMemo(() => new Set([...kataProgress.known, ...taught]), [kataProgress.known, taught]);
  const progress = script === "hiragana" ? hiraProgress : kataProgress;
  const known = script === "hiragana" ? hiraKnownSet : kataKnownSet;

  // char → romaji across every kana we know about (for lookalikes / drills)
  const romajiMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of [...basicRows, ...dakutenRows, ...compoundRows]) {
      for (const cell of row.cells) {
        if (cell) {
          map[cell.h] = cell.romaji;
          map[cell.k] = cell.romaji;
        }
      }
    }
    for (const s of smallKana) {
      map[s.h] = s.romaji;
      map[s.k] = s.romaji;
    }
    for (const f of foreignCombos) map[f.k] = f.romaji;
    return map;
  }, []);

  const toGridRows = (rows: KanaGridRow[]): GridRow[] =>
    rows.map((row) => ({
      label: row.label,
      cells: row.cells.map((cell) =>
        cell
          ? {
              char: script === "hiragana" ? cell.h : cell.k,
              romaji: cell.romaji,
              mnemonic: kanaMnemonics[script === "hiragana" ? cell.h : cell.k],
              audioUrl: kanaAudioUrl(script === "hiragana" ? cell.h : cell.k),
            }
          : null
      ),
    }));

  const basicGrid = useMemo(() => toGridRows(basicRows), [script]); // eslint-disable-line react-hooks/exhaustive-deps
  const dakutenGrid = useMemo(() => toGridRows(dakutenRows), [script]); // eslint-disable-line react-hooks/exhaustive-deps
  const compoundGrid = useMemo(() => toGridRows(compoundRows), [script]); // eslint-disable-line react-hooks/exhaustive-deps

  const quizGroups: QuizGroup[] = useMemo(() => {
    const pick = (cell: { h: string; k: string; romaji: string }) => ({
      char: script === "hiragana" ? cell.h : cell.k,
      romaji: cell.romaji,
    });
    const rowGroups = [...basicRows, ...dakutenRows].map((row, i) => {
      const items = row.cells.filter(Boolean).map((c) => pick(c!));
      const first = items[0];
      return {
        id: `row-${i}`,
        label: first ? `${first.char} ${row.label !== "–" ? `· ${row.label}` : ""}`.trim() : row.label,
        items,
      };
    });
    const compoundItems = compoundRows.flatMap((r) => r.cells.filter(Boolean).map((c) => pick(c!)));
    const groups: QuizGroup[] = [...rowGroups, { id: "compound", label: "Compounds (きゃ…)", items: compoundItems }];
    if (script === "katakana") {
      groups.push({
        id: "foreign",
        label: "Foreign (ファ…)",
        items: foreignCombos.map((f) => ({ char: f.k, romaji: f.romaji })),
      });
    }
    return groups;
  }, [script]);

  const hiraBasicChars = useMemo(() => basicRows.flatMap((r) => r.cells.filter(Boolean).map((c) => c!.h)), []);
  const kataBasicChars = useMemo(() => basicRows.flatMap((r) => r.cells.filter(Boolean).map((c) => c!.k)), []);
  const hiraKnown = hiraBasicChars.filter((ch) => hiraKnownSet.has(ch)).length;
  const kataKnown = kataBasicChars.filter((ch) => kataKnownSet.has(ch)).length;

  const startDrill = (chars: string[]) => {
    const items = chars.filter((ch) => romajiMap[ch]).map((ch) => ({ char: ch, romaji: romajiMap[ch] }));
    if (!items.length) return;
    setDrill({ label: chars.join(" · "), items, nonce: (drill?.nonce ?? 0) + 1 });
    document.getElementById("practice")?.scrollIntoView({ behavior: "smooth" });
  };

  const openStrokes = (char: string) => setStrokeChar({ char, romaji: romajiMap[char] || "" });

  // The drawing page opens on the script the chart is showing.
  const writingHref = `/japanese/drawing?script=${script}`;

  const wordFilter = (w: { word: string; romaji: string; meaning: string }) =>
    !searchFilter ||
    w.word.includes(searchFilter) ||
    w.romaji.toLowerCase().includes(searchFilter.toLowerCase()) ||
    w.meaning.toLowerCase().includes(searchFilter.toLowerCase());

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Hero */}
        <div className="text-center mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-[#eceff4]">Learn Japanese Kana</h1>
          <p className="mt-2 text-sm text-gray-500 dark:text-[#81a1c1] max-w-xl mx-auto">
            Hiragana and katakana are the two Japanese phonetic scripts - they write the same sounds with
            different symbols. Learn to read them here: listen, quiz yourself, trace strokes, track progress.
          </p>
          <div className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-8">
            <ProgressBar label="Hiragana known" count={hiraKnown} total={hiraBasicChars.length} />
            <ProgressBar label="Katakana known" count={kataKnown} total={kataBasicChars.length} />
          </div>
          <div className="mt-4 flex items-center justify-center gap-3">
            <a
              href="#practice"
              className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            >
              <AcademicCapIcon className="w-4 h-4 mr-1.5" />
              Start practicing
            </a>
            <Link
              href={writingHref}
              className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
            >
              <PencilSquareIcon className="w-4 h-4 mr-1.5" />
              Practice writing
            </Link>
            <a
              href="/downloads/pdf/hanabira_kana_chart.pdf"
              download
              className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
            >
              <ArrowDownTrayIcon className="w-4 h-4 mr-1.5" />
              Print chart (PDF)
            </a>
          </div>
        </div>

        <SectionNav sections={SECTIONS} />

        {/* Charts */}
        <section id="charts" className="scroll-mt-14 pt-6">
          <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
            <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center flex-wrap gap-3">
              <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
                <TableCellsIcon className="w-5 h-5 mr-2" />
                Kana Chart
              </h2>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-md border border-gray-200 dark:border-[#4c566a] overflow-hidden text-sm">
                  {(["hiragana", "katakana"] as Script[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setScript(s)}
                      className={`px-3 py-1.5 font-medium transition-colors ${
                        script === s
                          ? s === "hiragana"
                            ? "bg-red-50 dark:bg-[#bf616a]/30 text-red-700 dark:text-[#eceff4]"
                            : "bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]"
                          : "bg-white dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                      }`}
                    >
                      {s === "hiragana" ? "ひらがな" : "カタカナ"}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setRevealed(!revealed)}
                  title={revealed ? "Hide romaji (test yourself)" : "Show romaji"}
                  className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                >
                  {revealed ? <EyeSlashIcon className="w-4 h-4 mr-1.5" /> : <EyeIcon className="w-4 h-4 mr-1.5" />}
                  {revealed ? "Hide romaji" : "Show romaji"}
                </button>
              </div>
            </div>

            <div className="px-4 py-5 sm:p-6">
              {/* Search */}
              <div className="relative rounded-md shadow-sm mb-4 max-w-md">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <MagnifyingGlassIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
                </div>
                <input
                  type="text"
                  placeholder="Search by character or romaji…"
                  className="block w-full pl-10 pr-10 py-2 rounded-md border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0] text-sm"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                />
                {searchFilter && (
                  <button
                    onClick={() => setSearchFilter("")}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center"
                    aria-label="Clear search"
                  >
                    <XMarkIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]" />
                  </button>
                )}
              </div>

              <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-4">
                Tap a tile to hear it. ✓ marks it known; ✎ shows the stroke order and lets you write it.
              </p>

              <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] mb-1">Basic {script}</h3>
              <ScriptGrid
                colHeaders={VOWEL_HEADERS}
                rows={basicGrid}
                revealed={revealed}
                known={known}
                onToggleKnown={progress.toggle}
                onStrokes={openStrokes}
                searchFilter={searchFilter}
              />

              <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] mb-1 mt-8">
                Dakuten ゛ &amp; Handakuten ゜
              </h3>
              <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-2">
                Two small marks turn k→g, s→z, t→d, h→b and h→p. Same shapes, voiced sounds.
              </p>
              <ScriptGrid
                colHeaders={VOWEL_HEADERS}
                rows={dakutenGrid}
                revealed={revealed}
                known={known}
                onToggleKnown={progress.toggle}
                onStrokes={openStrokes}
                searchFilter={searchFilter}
              />

              <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] mb-1 mt-8">
                Compound sounds (yōon)
              </h3>
              <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-2">
                An i-column kana + small ゃ/ゅ/ょ merge into one syllable: き + ゃ = きゃ (kya).
              </p>
              <ScriptGrid
                colHeaders={YOON_HEADERS}
                rows={compoundGrid}
                revealed={revealed}
                known={known}
                onToggleKnown={progress.toggle}
                searchFilter={searchFilter}
              />

              <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] mb-1 mt-8">Small kana</h3>
              <div className="flex flex-wrap gap-2 pt-2">
                {smallKana.map((s) => {
                  const ch = script === "hiragana" ? s.h : s.k;
                  return (
                    <CharTile
                      key={ch}
                      char={ch}
                      romaji={s.romaji}
                      sub={s.note}
                      audioUrl={kanaAudioUrl(ch)}
                      revealed={revealed}
                      known={known.has(ch)}
                      onToggleKnown={() => progress.toggle(ch)}
                      dimmed={
                        searchFilter !== "" &&
                        !ch.includes(searchFilter) &&
                        !s.romaji.includes(searchFilter.toLowerCase()) &&
                        !s.note.includes(searchFilter.toLowerCase())
                      }
                    />
                  );
                })}
              </div>

              {script === "katakana" && (
                <>
                  <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] mb-1 mt-8">
                    Foreign sound combinations
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-2">
                    Katakana-only combos for sounds Japanese doesn&apos;t natively have - fa, va, ti, che…
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    {foreignCombos.map((f) => (
                      <CharTile
                        key={f.k}
                        char={f.k}
                        romaji={f.romaji}
                        sub={f.comp}
                        audioUrl={kanaAudioUrl(f.k)}
                        revealed={revealed}
                        known={known.has(f.k)}
                        onToggleKnown={() => progress.toggle(f.k)}
                        dimmed={
                          searchFilter !== "" &&
                          !f.k.includes(searchFilter) &&
                          !f.romaji.includes(searchFilter.toLowerCase())
                        }
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Practice */}
        <section id="practice" className="scroll-mt-14 pt-6">
          <QuizPanel
            storageKey={`kana-${script}`}
            groups={quizGroups}
            audioUrlFor={(ch) => kanaAudioUrl(ch)}
            drill={drill}
          />
        </section>

        {/* Name converter */}
        <section id="write" className="scroll-mt-14 pt-6">
          <NameConverter mode="kana" />
        </section>

        {/* Lookalikes */}
        <section id="lookalikes" className="scroll-mt-14 pt-6">
          <LookalikeSection
            groups={kanaLookalikes}
            romajiFor={(ch) => romajiMap[ch] || ""}
            audioUrlFor={(ch) => kanaAudioUrl(ch)}
            onDrill={startDrill}
          />
        </section>

        {/* Builder */}
        <section id="builder" className="scroll-mt-14 pt-6">
          <KanaBuilder />
        </section>

        {/* Common words */}
        <section id="words" className="scroll-mt-14 pt-6">
          <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
            <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
              <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">Common words</h2>
            </div>
            <div className="px-4 py-5 sm:p-6">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">
                Hiragana - everyday phrases
              </h3>
              <div className="flex flex-wrap gap-2 pt-1">
                {commonHiraganaWords.filter(wordFilter).map((w) => (
                  <CharTile
                    key={w.word}
                    char={w.word}
                    romaji={w.romaji}
                    sub={w.meaning}
                    audioUrl={kanaAudioUrl(w.word)}
                    audioFallbackUrl={dApiAudio(w.word)}
                    revealed={revealed}
                    wide
                  />
                ))}
              </div>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2 mt-6">
                Katakana - loanwords you already know
              </h3>
              <div className="flex flex-wrap gap-2 pt-1">
                {commonKatakanaWords.filter(wordFilter).map((w) => (
                  <CharTile
                    key={w.word}
                    char={w.word}
                    romaji={w.romaji}
                    sub={w.meaning}
                    audioUrl={kanaAudioUrl(w.word)}
                    audioFallbackUrl={dApiAudio(w.word)}
                    revealed={revealed}
                    wide
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Reading challenge */}
        <section id="read" className="scroll-mt-14 pt-6">
          <ReadingChallenge
            levels={kanaReadingChallenges}
            audioUrlFor={(key) => `/audio/japanese/kana/v_${encodeURIComponent(key)}.mp3`}
            intro="Cover the romaji and read each item out loud, then tap to check yourself. If you can finish Level 4 you can officially read Japanese!"
          />
        </section>

        {/* Rules & tips */}
        <section id="rules" className="scroll-mt-14 pt-6">
          <CollapsibleSection title="When to use hiragana vs katakana">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-[#3b4252] p-5 rounded-lg border border-gray-200 dark:border-[#4c566a] shadow-sm">
                <h4 className="text-sm font-semibold mb-2 text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-red-400 dark:bg-[#bf616a]" />
                  Hiragana
                </h4>
                <ul className="list-disc pl-5 text-sm space-y-1 text-gray-600 dark:text-[#d8dee9]">
                  <li>Native Japanese words</li>
                  <li>Grammar: particles, verb endings</li>
                  <li>Words with rare or complex kanji</li>
                  <li>Children&apos;s books and beginner material</li>
                  <li>Furigana (reading aids above kanji)</li>
                </ul>
              </div>
              <div className="bg-white dark:bg-[#3b4252] p-5 rounded-lg border border-gray-200 dark:border-[#4c566a] shadow-sm">
                <h4 className="text-sm font-semibold mb-2 text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-blue-400 dark:bg-[#88c0d0]" />
                  Katakana
                </h4>
                <ul className="list-disc pl-5 text-sm space-y-1 text-gray-600 dark:text-[#d8dee9]">
                  <li>Foreign loanwords and names</li>
                  <li>Scientific and technical terms</li>
                  <li>Brand names and foreign places</li>
                  <li>Emphasis (like italics in English)</li>
                  <li>Sound effects and onomatopoeia</li>
                </ul>
              </div>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Key pronunciation rules">
            <div className="space-y-2">
              {pronunciationRules.map((item) => (
                <div
                  key={item.rule}
                  className="bg-white dark:bg-[#3b4252] p-3 rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a]"
                >
                  <p className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">{item.rule}</p>
                  <p className="text-sm text-gray-700 dark:text-[#d8dee9]">{item.explanation}</p>
                  <p className="text-sm italic text-gray-500 dark:text-[#81a1c1]">Example: {item.example}</p>
                </div>
              ))}
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Learning tips">
            <div className="bg-yellow-50 dark:bg-[#ebcb8b]/30 p-5 rounded-lg">
              <ul className="list-disc pl-5 text-sm space-y-2 text-gray-700 dark:text-[#d8dee9]">
                <li>Learn hiragana first, then katakana - they represent the same sounds</li>
                <li>Study row by row (か き く け こ), then quiz yourself above before moving on</li>
                <li>Tap ✎ on any tile and trace the strokes - writing cements reading</li>
                <li>Use the mnemonics (shown in the stroke view) to anchor tricky shapes</li>
                <li>Mark characters known with ✓ - aim for a full green chart</li>
                <li>Read the katakana loanwords out loud: you already know these words!</li>
              </ul>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="About Japanese pronunciation">
            <div className="bg-white dark:bg-[#3b4252] p-5 rounded-lg border border-gray-200 dark:border-[#4c566a] shadow-sm">
              <ul className="list-disc pl-5 text-sm text-gray-600 dark:text-[#d8dee9] space-y-1">
                <li>Each kana is one mora - a timing unit - rather than a syllable</li>
                <li>Vowels are pure and consistent; length only changes when marked</li>
                <li>Stress is even, with a subtle pitch accent</li>
                <li>The Japanese &apos;r&apos; sits between English &apos;r&apos; and &apos;l&apos;</li>
              </ul>
            </div>
          </CollapsibleSection>
        </section>

        {/* Next steps */}
        <div className="mt-8 bg-indigo-50 dark:bg-[#5e81ac]/30 rounded-lg p-5 text-center">
          <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4] mb-3">
            Can read kana? You&apos;re ready for real Japanese.
          </p>
          <div className="flex flex-wrap justify-center gap-4 text-sm">
            <Link
              href="/learn/kana/0.1"
              className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium"
            >
              Guided kana lessons →
            </Link>
            <Link
              href={writingHref}
              className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium"
            >
              Practice writing →
            </Link>
            <Link
              href="/japanese/flashcards"
              className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium"
            >
              Start vocabulary flashcards →
            </Link>
          </div>
        </div>
      </div>

      <StrokeOrderModal
        char={strokeChar?.char ?? null}
        romaji={strokeChar?.romaji}
        mnemonic={strokeChar ? kanaMnemonics[strokeChar.char] : undefined}
        audioUrl={strokeChar ? kanaAudioUrl(strokeChar.char) : undefined}
        practiceHref={strokeChar ? `/japanese/drawing?kana=${encodeURIComponent(strokeChar.char)}` : writingHref}
        onClose={() => setStrokeChar(null)}
      />
    </div>
  );
}

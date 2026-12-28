'use client';

// "Vocabulary in this volume" - the panel tab that turns a volume's OCR into a
// study list. The ranking lives in volumeVocab.ts; this renders it, enriches
// the rows that are actually on screen, and hands each one to the same mining
// actions the bubble panel uses.

import { useEffect, useMemo, useState } from 'react';
import {
  SparklesIcon,
  LightBulbIcon,
  SpeakerWaveIcon,
  PlusIcon,
  BookmarkIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/outline';
import { getLexemeStates, type LexState } from '@/features/knowledge/lexemeStates';
import { isVocabularyWord, isSoundEffect } from './vocabTokenize';
import {
  bucketRows,
  pickResidue,
  toVocabFile,
  type RawVocabEntry,
  type VocabNotes,
  type VocabRow,
} from './volumeVocab';
import { playWord } from './speech';

interface Props {
  entries: RawVocabEntry[];
  /** Pages already folded into `entries`, and pages that have OCR to fold in. */
  analysedPages: number;
  ocrPages: number;
  analysing: { done: number; total: number; phase: 'pages' | 'dictionary' } | null;
  onAnalyse: () => void;
  onStopAnalyse: () => void;
  onJump: (page: number) => void;
  onMine: (row: VocabRow) => void;
  onMineAll: (rows: VocabRow[]) => void;
  onMarkKnown: (row: VocabRow) => void;
  /** Progress of a batch save, or null when none is running. */
  batchSaving: { done: number; total: number } | null;
  /** Words already sent to flashcards this session. */
  savedWords: Set<string>;
  /** States the reader changed in this session, layered over the fetched ones. */
  stateOverrides: Record<string, { s: LexState }>;
  /** Tier 2: what the LLM said about the strings a dictionary could not explain. */
  notes: VocabNotes;
  explaining: boolean;
  onExplain: (words: string[]) => void;
  idToken: string;
}

const SECTION_LABEL =
  'px-4 pt-4 pb-1 text-[10px] font-semibold tracking-widest text-gray-500 dark:text-[#81a1c1] uppercase';

/** Explainer verdicts that make a word worth ranking with the real vocabulary. */
const PROMOTABLE_KINDS = new Set(['contraction', 'dialect', 'slang', 'archaic']);
/** …and the verdicts that mean it is not vocabulary at all. */
const DISCARDED_KINDS = new Set(['ocr-noise', 'sfx', 'name']);

const JLPT_CHIP: Record<string, string> = {
  JLPT_N5: 'bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]',
  JLPT_N4: 'bg-sky-50 dark:bg-[#5e81ac]/30 text-sky-700 dark:text-[#88c0d0]',
  JLPT_N3: 'bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]',
  JLPT_N2: 'bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]',
  JLPT_N1: 'bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]',
};

/** The note's "what it is" label - the reason this row was unexplainable. */
const KIND_CHIP: Record<string, string> = {
  contraction: 'bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]',
  dialect: 'bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]',
  slang: 'bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]',
  sfx: 'bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]',
  name: 'bg-gray-100 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9]',
  archaic: 'bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]',
  standard: 'bg-gray-100 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9]',
};


/** One line per word: the whole list at a glance, which is what a study list
 *  of two hundred words needs to be. */
function CompactRow({
  row, note, saved, onJump, onMine, onMarkKnown,
}: {
  row: VocabRow;
  note?: VocabNotes[string];
  saved?: boolean;
  onJump: (page: number) => void;
  onMine: (row: VocabRow) => void;
  onMarkKnown: (row: VocabRow) => void;
}) {
  const level = row.j ? row.j.replace('JLPT_', '') : null;
  return (
    <div className="px-3 py-1.5 border-b border-gray-100 dark:border-[#434c5e] flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => row.p.length && onJump(row.p[0])}
        title={row.p.length ? `First appears on page ${row.p[0] + 1}` : undefined}
        className="flex items-baseline gap-1 min-w-0 flex-shrink-0 max-w-[45%] text-left"
      >
        <span lang="ja" className="text-[13px] font-medium text-gray-900 dark:text-[#eceff4] truncate">{row.w}</span>
        {row.r && row.r !== row.w && (
          <span lang="ja" className="text-[10px] text-gray-400 dark:text-[#81a1c1] truncate">{row.r}</span>
        )}
      </button>
      {/* The explainer's verdict is the reason a word like しゃあない is in the
          list at all; losing it to the compact layout would waste the call. */}
      {note && note.kind !== 'standard' && (
        <span className={`px-1 rounded text-[9px] font-medium flex-shrink-0 ${KIND_CHIP[note.kind] ?? KIND_CHIP.standard}`}>
          {note.kind}
        </span>
      )}
      <span className="flex-1 min-w-0 text-[11px] text-gray-600 dark:text-[#d8dee9] truncate">
        {row.g || note?.note || ''}
      </span>
      {level && (
        <span className={`px-1 rounded text-[9px] font-medium flex-shrink-0 ${JLPT_CHIP[row.j!] ?? ''}`}>{level}</span>
      )}
      <span className="text-[10px] tabular-nums text-gray-400 dark:text-[#81a1c1] flex-shrink-0">×{row.n}</span>
      <span className="flex items-center flex-shrink-0">
        <button
          type="button"
          onClick={() => playWord(row.w)}
          aria-label={`Play ${row.w}`}
          className="p-0.5 rounded text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0]"
        >
          <SpeakerWaveIcon className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onMine(row)}
          aria-label={saved ? `${row.w} is already in your flashcards` : `Make a flashcard for ${row.w}`}
          title="Make a flashcard"
          className={`p-0.5 rounded ${saved ? 'text-green-600 dark:text-[#a3be8c]' : 'text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0]'}`}
        >
          {saved ? <BookmarkIcon className="h-3.5 w-3.5" /> : <PlusIcon className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onMarkKnown(row)}
          aria-label={`Mark ${row.w} as known`}
          className="p-0.5 rounded text-gray-400 dark:text-[#81a1c1] hover:text-green-600 dark:hover:text-[#a3be8c]"
        >
          <CheckIcon className="h-3.5 w-3.5" />
        </button>
      </span>
    </div>
  );
}

function Row({
  row,
  note,
  onJump,
  onMine,
  onMarkKnown,
  saved,
}: {
  row: VocabRow;
  note?: VocabNotes[string];
  saved?: boolean;
  onJump: (page: number) => void;
  onMine: (row: VocabRow) => void;
  onMarkKnown: (row: VocabRow) => void;
}) {
  const level = row.j ? row.j.replace('JLPT_', '') : null;
  return (
    <div className="px-4 py-2.5 border-b border-gray-100 dark:border-[#434c5e]">
      <div className="flex items-baseline gap-2">
        <span lang="ja" className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">{row.w}</span>
        {row.r && row.r !== row.w && (
          <span lang="ja" className="text-[11px] text-gray-500 dark:text-[#81a1c1]">{row.r}</span>
        )}
        <span className="ml-auto flex items-center gap-1.5 flex-shrink-0">
          {level && (
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${JLPT_CHIP[row.j!] ?? ''}`}>
              {level}
            </span>
          )}
          <span className="text-[10px] tabular-nums text-gray-400 dark:text-[#81a1c1]" title={`Appears ${row.n} times in this volume`}>
            ×{row.n}
          </span>
        </span>
      </div>
      {row.g && (
        <p className="mt-0.5 text-[11px] leading-snug text-gray-600 dark:text-[#d8dee9] line-clamp-2">{row.g}</p>
      )}
      {note && (note.note || note.base) && (
        <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] leading-snug text-gray-500 dark:text-[#81a1c1]">
          <span className={`px-1.5 py-0.5 rounded font-medium ${KIND_CHIP[note.kind] ?? KIND_CHIP.standard}`}>
            {note.kind}
          </span>
          {note.note}
          {/* The note usually names the base form already ("Kansai for しかたない");
              printing it again beside it just reads as a stutter. */}
          {note.base && !note.note?.includes(note.base) && (
            <span lang="ja" className="text-gray-400 dark:text-[#81a1c1]">· {note.base}</span>
          )}
        </p>
      )}
      <div className="mt-1.5 flex items-center gap-1">
        {row.p.slice(0, 3).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onJump(p)}
            title={`Go to page ${p + 1}`}
            className="px-1.5 py-0.5 rounded text-[10px] tabular-nums bg-gray-50 dark:bg-[#2e3440] text-gray-500 dark:text-[#81a1c1] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30 hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            p.{p + 1}
          </button>
        ))}
        {row.p.length > 3 && (
          <span className="text-[10px] text-gray-400 dark:text-[#81a1c1]">+{row.p.length - 3}</span>
        )}
        <span className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => playWord(row.w)}
            aria-label={`Play ${row.w}`}
            title="Play audio"
            className="p-1 rounded text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
          >
            <SpeakerWaveIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onMine(row)}
            aria-label={saved ? `${row.w} is already in your flashcards` : `Make a flashcard for ${row.w}`}
            title={
              saved
                ? 'Already in your flashcards this session - click to make another'
                : 'Make a flashcard, with the panel it appears in'
            }
            className={`p-1 rounded transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e] ${
              saved
                ? 'text-green-600 dark:text-[#a3be8c]'
                : 'text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0]'
            }`}
          >
            {saved ? <BookmarkIcon className="h-3.5 w-3.5" /> : <PlusIcon className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onMarkKnown(row)}
            aria-label={`Mark ${row.w} as known`}
            title="I already know this one"
            className="p-1 rounded text-gray-400 dark:text-[#81a1c1] hover:text-green-600 dark:hover:text-[#a3be8c] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
          >
            <CheckIcon className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
    </div>
  );
}

export default function VolumeVocabPanel({
  entries,
  analysedPages,
  ocrPages,
  analysing,
  onAnalyse,
  onStopAnalyse,
  onJump,
  onMine,
  onMineAll,
  onMarkKnown,
  batchSaving,
  savedWords,
  stateOverrides,
  notes,
  explaining,
  onExplain,
  idToken,
}: Props) {
  const [states, setStates] = useState<Record<string, LexState>>({});
  const [showUnknown, setShowUnknown] = useState(false);
  const [showLoanwords, setShowLoanwords] = useState(false);
  /** One line per word, or three. A study list of 200 words wants the ribbon. */
  const [compact, setCompact] = useState(true);
  useEffect(() => {
    try {
      const stored = localStorage.getItem('mangaVocabDensity.v1');
      if (stored) setCompact(stored === 'compact');
    } catch { /* private mode */ }
  }, []);
  const setDensity = (next: boolean) => {
    setCompact(next);
    try { localStorage.setItem('mangaVocabDensity.v1', next ? 'compact' : 'detailed'); } catch { /* ignore */ }
  };
  /** Words shown per ranked bucket; a volume can yield hundreds. */
  const [shown, setShown] = useState(30);

  const words = useMemo(() => entries.map((e) => e.w), [entries]);

  // Readings, glosses and levels are written into the record by the analysis
  // pass, so the panel fetches nothing to render. Only what the reader KNOWS
  // changes underneath it.
  useEffect(() => {
    if (!words.length || !idToken) return;
    let cancelled = false;
    void getLexemeStates(words, idToken)
      .then((map) => {
        if (cancelled) return;
        const flat: Record<string, LexState> = {};
        for (const [w, v] of Object.entries(map)) flat[w] = v.s;
        setStates(flat);
      })
      .catch(() => { /* anonymous ranking: everything counts as new */ });
    return () => { cancelled = true; };
  }, [words, idToken]);

  const rows: VocabRow[] = useMemo(
    () =>
      entries
        // Once the explainer has identified something as broken OCR, a sound
        // effect or a character name, it is not a word to study - counted in
        // the header, gone from the list.
        .filter((e) => !DISCARDED_KINDS.has(notes[e.w]?.kind ?? ''))
        // Nor is grammar. The extraction filters too, but a list stored by an
        // older build - or a particle the explainer politely labelled
        // "standard" and thereby promoted - must never reach the screen.
        .filter((e) => isVocabularyWord(e.w))
        // ピカピカ, ドキドキ, ゴゴゴ: manga's sound layer.
        .filter((e) => !isSoundEffect(e.w, e.j))
        .map((e) => {
          const note = notes[e.w];
          return {
            ...e,
            state: stateOverrides[e.w]?.s ?? states[e.w],
            g: e.g ?? note?.gloss,
            kind: note?.kind,
            // Only the classes that are genuinely worth knowing rejoin the
            // ranked list. "standard" and "name" are what the model returns for
            // OCR fragments it has politely invented a meaning for (ノカラー =
            // "of color"), and promoting those put garbage back on top.
            f: note && PROMOTABLE_KINDS.has(note.kind) ? true : e.f,
          };
        }),
    [entries, states, stateOverrides, notes]
  );

  const noiseCount = useMemo(
    () => entries.filter((e) => DISCARDED_KINDS.has(notes[e.w]?.kind ?? '')).length,
    [entries, notes]
  );
  const buckets = useMemo(() => bucketRows(rows, shown), [rows, shown]);

  const residue = useMemo(() => pickResidue(rows, notes), [rows, notes]);

  const renderRow = (row: VocabRow) =>
    compact ? (
      <CompactRow
        key={row.w}
        row={row}
        note={notes[row.w]}
        saved={savedWords.has(row.w)}
        onJump={onJump}
        onMine={onMine}
        onMarkKnown={onMarkKnown}
      />
    ) : (
      <Row
        key={row.w}
        row={row}
        note={notes[row.w]}
        saved={savedWords.has(row.w)}
        onJump={onJump}
        onMine={onMine}
        onMarkKnown={onMarkKnown}
      />
    );

  const section = (title: string, hint: string, list: VocabRow[], action?: React.ReactNode) =>
    list.length > 0 && (
      <>
        <div className={`${SECTION_LABEL} flex items-baseline justify-between gap-2`}>
          <span>
            {title}
            <span className="ml-1.5 normal-case tracking-normal font-normal text-gray-400 dark:text-[#81a1c1]">
              {hint}
            </span>
          </span>
          {action}
        </div>
        {list.map((row) => renderRow(row))}
      </>
    );

  const pagesLeft = Math.max(0, ocrPages - analysedPages);

  return (
    <div className="flex-1 overflow-y-auto select-text">
      {/* What this list is built from, and how to extend it */}
      <div className="px-4 py-3 border-b border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]/60">
        <p className="text-[11px] text-gray-600 dark:text-[#d8dee9]">
          {analysedPages > 0
            ? `${entries.length} words from ${analysedPages} page${analysedPages === 1 ? '' : 's'}`
            : 'Nothing analysed yet'}
          {buckets.knownCount > 0 && (
            <span className="text-gray-400 dark:text-[#81a1c1]"> · {buckets.knownCount} you already know</span>
          )}
          <button
            type="button"
            onClick={() => setDensity(!compact)}
            className="ml-2 text-[10px] font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
            title={compact ? 'Show readings, glosses and page chips in full' : 'One line per word'}
          >
            {compact ? 'expand' : 'compact'}
          </button>
          {noiseCount > 0 && (
            <span className="text-gray-400 dark:text-[#81a1c1]" title="Sound effects, character names and broken OCR the explainer identified">
              {' '}· {noiseCount} dropped as noise
            </span>
          )}
        </p>

        {/* Tier 2: the strings a dictionary had nothing for - contractions,
            dialect, sound effects, names. One batched call for the volume, kept
            on the record afterwards, so it is never paid for twice. */}
        {rows.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const list = [...buckets.main, ...buckets.notInDictionary];
              const blob = new Blob([toVocabFile(list, 'csv')], { type: 'text/csv;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'manga-vocabulary.csv';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
            title="Download this list as a spreadsheet - it is yours, whatever happens to this browser"
            className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
          >
            <ArrowDownTrayIcon className="h-3.5 w-3.5" />
            Export the list (CSV)
          </button>
        )}

        {residue.length > 0 && (
          <button
            type="button"
            onClick={() => onExplain(residue.map((r) => r.w))}
            disabled={explaining}
            title="Ask about the words the dictionary had nothing for: contractions, dialect, sound effects, names"
            className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] disabled:opacity-50 transition-colors"
          >
            <LightBulbIcon className="h-3.5 w-3.5" />
            {explaining ? 'Explaining…' : `Explain ${residue.length} the dictionary missed`}
          </button>
        )}
        {analysing ? (
          <div className="mt-2">
            <div className="flex items-center justify-between text-[10px] text-gray-500 dark:text-[#81a1c1]">
              <span>
                {analysing.phase === 'dictionary'
                  ? `Looking up ${analysing.done} of ${analysing.total} in the dictionary…`
                  : `Reading page ${analysing.done} of ${analysing.total}…`}
              </span>
              <button type="button" onClick={onStopAnalyse} className="underline hover:text-red-600 dark:hover:text-[#bf616a]">
                stop
              </button>
            </div>
            <div className="mt-1 h-1 w-full rounded-full bg-gray-200 dark:bg-[#4c566a] overflow-hidden">
              <div
                className="h-full bg-indigo-500 dark:bg-[#5e81ac] transition-all"
                style={{ width: `${Math.round((analysing.done / Math.max(1, analysing.total)) * 100)}%` }}
              />
            </div>
          </div>
        ) : pagesLeft > 0 ? (
          <button
            type="button"
            onClick={onAnalyse}
            className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
          >
            <SparklesIcon className="h-3.5 w-3.5" />
            {analysedPages > 0 ? `Add ${pagesLeft} more page${pagesLeft === 1 ? '' : 's'}` : `Build the list from ${pagesLeft} page${pagesLeft === 1 ? '' : 's'}`}
          </button>
        ) : ocrPages === 0 ? (
          <p className="mt-2 text-[11px] text-gray-500 dark:text-[#81a1c1] italic">
            Read some pages&apos; text first - the list is built from it.
          </p>
        ) : (
          <p className="mt-2 text-[11px] text-gray-400 dark:text-[#81a1c1] italic">
            Every page with text is in the list.
          </p>
        )}
      </div>

      {rows.length === 0 && !analysing && (
        <p className="px-4 py-6 text-center text-xs text-gray-500 dark:text-[#81a1c1] italic">
          No vocabulary yet.
        </p>
      )}

      {section(
        'Words worth studying',
        buckets.moreCount > 0 ? `${buckets.moreCount} more below` : 'kanji first, hardest first',
        buckets.main,
        buckets.main.length > 0 ? (
          <button
            type="button"
            onClick={() => onMineAll(buckets.main.slice(0, 20))}
            disabled={Boolean(batchSaving)}
            title="Save the top of this list to your flashcards, with the line each word appears in"
            className="normal-case tracking-normal font-medium text-[10px] text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] disabled:opacity-50 transition-colors flex-shrink-0"
          >
            {batchSaving ? `Saving ${batchSaving.done}/${batchSaving.total}…` : `+ top ${Math.min(20, buckets.main.length)}`}
          </button>
        ) : undefined
      )}

      {buckets.moreCount > 0 && (
        <button
          type="button"
          onClick={() => setShown((n) => n + 50)}
          className="w-full px-4 py-2 text-[11px] font-medium text-indigo-600 dark:text-[#88c0d0] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
        >
          Show {Math.min(50, buckets.moreCount)} more ({buckets.moreCount} left)
        </button>
      )}

      {/* Katakana is excluded, not filed away: it is off by default and this is
          the switch for anyone who wants it back. */}
      {buckets.katakana.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowLoanwords((v) => !v)}
            className={`${SECTION_LABEL} w-full text-left flex items-center gap-1 hover:text-gray-700 dark:hover:text-[#88c0d0] transition-colors`}
            title="Loanwords and character names are excluded from the list above"
          >
            {showLoanwords ? <ChevronDownIcon className="h-3 w-3" /> : <ChevronRightIcon className="h-3 w-3" />}
            Katakana and names ({buckets.katakana.length}) - excluded
          </button>
          {showLoanwords && buckets.katakana.slice(0, 80).map((row) => renderRow(row))}
        </>
      )}

      {/* Words JMdict has never heard of: contractions, dialect, names, OCR
          damage. Held apart rather than ranked as the rarest thing in the book,
          and this is exactly the set the explainer is for. */}
      {buckets.notInDictionary.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowUnknown((v) => !v)}
            className={`${SECTION_LABEL} w-full text-left flex items-center gap-1 hover:text-gray-700 dark:hover:text-[#88c0d0] transition-colors`}
          >
            {showUnknown ? <ChevronDownIcon className="h-3 w-3" /> : <ChevronRightIcon className="h-3 w-3" />}
            Not in the dictionary ({buckets.notInDictionary.length})
          </button>
          {showUnknown && (
            <>
              <p className="px-4 pb-2 text-[10px] leading-snug text-gray-400 dark:text-[#81a1c1]">
                Contractions, dialect, sound effects, names - or OCR damage.
                {residue.length > 0 ? ' The explainer above can tell you which.' : ''}
              </p>
              {buckets.notInDictionary.map((row) => renderRow(row))}
            </>
          )}
        </>
      )}


    </div>
  );
}

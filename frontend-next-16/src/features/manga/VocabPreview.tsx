'use client';

// The prep list: a volume's - or a whole series' - vocabulary, reachable from
// the shelf without opening anything.
//
// This is the half of the study loop the reader could not reach before. The
// vocabulary panel only existed inside a volume, so the only order was read →
// mine. With this you can learn the twelve words that carry the book first,
// then read it, then mine what is left.

import { useMemo, useState } from 'react';
import { XMarkIcon, SpeakerWaveIcon, PlusIcon, CheckIcon, BookmarkIcon } from '@heroicons/react/24/outline';
import {
  bucketRows,
  type RawVocabEntry,
  type VocabNotes,
  type VocabRow,
} from './volumeVocab';
import { playWord } from './speech';
import { isVocabularyWord, isSoundEffect } from './vocabTokenize';

interface Props {
  title: string;
  /** Merged across the volumes this covers; page numbers are dropped. */
  entries: RawVocabEntry[];
  notes: VocabNotes;
  savedWords: Set<string>;
  onClose: () => void;
  onSave: (row: VocabRow) => void;
  onMarkKnown: (row: VocabRow) => void;
}

/** Merge the same word across volumes: counts add, the best gloss wins. */
export function mergeVocab(lists: RawVocabEntry[][]): RawVocabEntry[] {
  const merged = new Map<string, RawVocabEntry>();
  for (const list of lists) {
    for (const entry of list) {
      const existing = merged.get(entry.w);
      if (!existing) {
        merged.set(entry.w, { ...entry, p: [] });
        continue;
      }
      existing.n += entry.n;
      existing.r ??= entry.r;
      existing.g ??= entry.g;
      existing.j ??= entry.j;
      existing.s ??= entry.s;
      if (existing.f === undefined) existing.f = entry.f;
    }
  }
  return Array.from(merged.values()).sort((a, b) => b.n - a.n);
}

const JLPT_CHIP: Record<string, string> = {
  JLPT_N5: 'bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]',
  JLPT_N4: 'bg-sky-50 dark:bg-[#5e81ac]/30 text-sky-700 dark:text-[#88c0d0]',
  JLPT_N3: 'bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]',
  JLPT_N2: 'bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]',
  JLPT_N1: 'bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]',
};


export default function VocabPreview({
  title, entries, notes, savedWords, onClose, onSave, onMarkKnown,
}: Props) {
  const [shown, setShown] = useState(20);

  const rows = useMemo(
    () =>
      entries
        .filter((e) => notes[e.w]?.kind !== 'ocr-noise')
        .filter((e) => isVocabularyWord(e.w))
        .filter((e) => !isSoundEffect(e.w, e.j))
        .map((e) => ({ ...e, g: e.g ?? notes[e.w]?.gloss })),
    [entries, notes]
  );
  const buckets = useMemo(() => bucketRows(rows, shown), [rows, shown]);
  const list = useMemo(() => buckets.main, [buckets]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg max-h-[85vh] rounded-xl bg-white dark:bg-[#3b4252] border border-gray-300 dark:border-[#4c566a] shadow-2xl flex flex-col overflow-hidden">
        <div className="flex-shrink-0 flex items-center justify-between px-5 py-3 border-b border-gray-200 dark:border-[#4c566a]">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] truncate">{title}</h2>
            <p className="text-[11px] text-gray-500 dark:text-[#81a1c1]">
              {rows.length} words worth learning before you read
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {list.length === 0 && (
            <p className="px-5 py-8 text-center text-xs text-gray-500 dark:text-[#81a1c1] italic">
              Nothing analysed yet - open the volume and run the analysis once.
            </p>
          )}
          {list.map((row) => {
            const level = row.j ? row.j.replace('JLPT_', '') : null;
            const saved = savedWords.has(row.w);
            return (
              <div key={row.w} className="px-5 py-2.5 border-b border-gray-100 dark:border-[#434c5e]">
                <div className="flex items-baseline gap-2">
                  <span lang="ja" className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">{row.w}</span>
                  {row.r && row.r !== row.w && (
                    <span lang="ja" className="text-[11px] text-gray-500 dark:text-[#81a1c1]">{row.r}</span>
                  )}
                  <span className="ml-auto flex items-center gap-1.5 flex-shrink-0">
                    {level && (
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${JLPT_CHIP[row.j!] ?? ''}`}>{level}</span>
                    )}
                    <span className="text-[10px] tabular-nums text-gray-400 dark:text-[#81a1c1]">×{row.n}</span>
                    <button
                      type="button"
                      onClick={() => playWord(row.w)}
                      aria-label={`Play ${row.w}`}
                      className="p-1 rounded text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                    >
                      <SpeakerWaveIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSave(row)}
                      aria-label={saved ? `${row.w} is already in your flashcards` : `Add ${row.w} to flashcards`}
                      title="Add to your flashcards"
                      className={`p-1 rounded transition-colors ${saved ? 'text-green-600 dark:text-[#a3be8c]' : 'text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0]'}`}
                    >
                      {saved ? <BookmarkIcon className="h-3.5 w-3.5" /> : <PlusIcon className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onMarkKnown(row)}
                      aria-label={`Mark ${row.w} as known`}
                      className="p-1 rounded text-gray-400 dark:text-[#81a1c1] hover:text-green-600 dark:hover:text-[#a3be8c] transition-colors"
                    >
                      <CheckIcon className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </div>
                {row.g && (
                  <p className="mt-0.5 text-[11px] leading-snug text-gray-600 dark:text-[#d8dee9] line-clamp-2">{row.g}</p>
                )}
              </div>
            );
          })}
          {list.length >= shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + 20)}
              className="w-full px-4 py-2 text-[11px] font-medium text-indigo-600 dark:text-[#88c0d0] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
            >
              Show more words
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

/**
 * "Learn the kanji in this" - reverse mining from any reading surface.
 *
 * "I just hit kanji I cannot read while reading, teach me these": drop this
 * beside any Japanese text and it offers the unstudied ones as a batch. They
 * join the learner's kanji flashcards at the front of the next learn session
 * (f-api modules/kanji_queue.py) - no curriculum levels to unlock first, the
 * mnemonic on every card.
 *
 * Renders nothing for anonymous visitors, for text with no unknown kanji, or
 * when the coverage service is unreachable: it is an offer, never a demand.
 */

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AcademicCapIcon } from '@heroicons/react/24/outline';
import { extractKanji } from './knownKanji';
import { FLASHCARDS_HREF, queueKanji, type KanjiQueueResult } from './kanjiQueue';
import { useKnownKanji } from './useKnownKanji';

interface Props {
  /** The Japanese text the reader is looking at. */
  text: string;
  /** Where this was offered, for the success line ("in this article"). */
  label?: string;
  className?: string;
  /**
   * Chip-sized offer that expands on click. Reading surfaces are governed by
   * typography and whitespace, so on those the offer stays a single chip in
   * the signals row until someone asks for it.
   */
  compact?: boolean;
  /** Pre-extracted characters, when the host already computed them. */
  characters?: string[];
}

export default function LearnKanjiHere({
  text,
  label = 'here',
  className = '',
  compact = false,
  characters,
}: Props) {
  const kk = useKnownKanji();
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<KanjiQueueResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(!compact);

  // Unknown = not known, not being learned, not already queued.
  const unknown = useMemo(() => {
    if (!kk) return [];
    const known = new Set([...(kk.known ?? []), ...(kk.learning ?? []), ...(kk.queued ?? [])]);
    const source = characters ?? extractKanji(text || '');
    return source.filter((c) => !known.has(c)).slice(0, 50);
  }, [text, characters, kk]);

  if (!kk || unknown.length === 0) return null;

  const add = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await queueKanji(unknown);
      if (!res) throw new Error('anonymous');
      setResults(res.results);
    } catch {
      setError('Could not add these right now - please try again.');
    } finally {
      setBusy(false);
    }
  };

  const added = results?.filter((r) => r.status === 'queued') ?? [];
  const missing = results?.filter((r) => r.status === 'not_in_deck') ?? [];

  // Collapsed: one chip that matches the signals row it sits in.
  if (compact && !open && !results) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Kanji here you have not studied: ${unknown.slice(0, 12).join('')}`}
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead] hover:bg-purple-100 dark:hover:bg-[#b48ead]/40 transition-colors ${className}`}
      >
        <AcademicCapIcon className="w-3.5 h-3.5" />
        Learn {unknown.length} new kanji
      </button>
    );
  }

  return (
    <div className={`rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] p-4 ${className}`}>
      {!results ? (
        <>
          <h3 className="text-sm font-medium text-gray-900 dark:text-[#eceff4] flex items-center mb-2">
            <AcademicCapIcon className="w-4 h-4 mr-1.5" />
            {unknown.length} kanji {label} you have not studied
          </h3>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {unknown.slice(0, 16).map((c) => (
              <span
                key={c}
                className="inline-flex items-center justify-center w-8 h-8 rounded-md text-lg bg-purple-50 dark:bg-[#b48ead]/30 text-gray-900 dark:text-[#eceff4]"
              >
                {c}
              </span>
            ))}
            {unknown.length > 16 && (
              <span className="inline-flex items-center text-xs text-gray-500 dark:text-[#81a1c1] px-1">
                +{unknown.length - 16}
              </span>
            )}
          </div>
          {error && <p className="text-sm text-red-600 dark:text-[#bf616a] mb-2">{error}</p>}
          <button
            onClick={add}
            disabled={busy}
            className={`inline-flex items-center px-3 py-1.5 rounded-md text-sm font-medium shadow-sm transition-colors ${
              busy
                ? 'bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed'
                : 'text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]'
            }`}
          >
            {busy ? 'Adding…' : 'Add to my flashcards'}
          </button>
        </>
      ) : (
        <>
          <h3 className="text-sm font-medium text-gray-900 dark:text-[#eceff4] mb-1">
            {added.length > 0
              ? `${added.length} kanji added to your flashcards`
              : 'Nothing new to add'}
          </h3>
          {added.length > 0 && (
            <p className="text-sm text-gray-600 dark:text-[#d8dee9] mb-2">
              They come first in your next learn session.{' '}
              <Link href={FLASHCARDS_HREF} className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                Open flashcards →
              </Link>
            </p>
          )}
          {missing.length > 0 && (
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              {missing.length} {missing.length === 1 ? 'is' : 'are'} outside the N5-N3 decks.
            </p>
          )}
        </>
      )}
    </div>
  );
}

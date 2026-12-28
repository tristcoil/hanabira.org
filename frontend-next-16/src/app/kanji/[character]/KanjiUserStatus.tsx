"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon } from "@heroicons/react/24/outline";
import { useKnownKanji, stageName } from "@/features/coverage/useKnownKanji";
import { FLASHCARDS_HREF, queueKanji } from "@/features/coverage/kanjiQueue";
import { kanjiStage } from "@/features/coverage/knownKanji";

// Every state is the same height, so the hero doesn't move when the
// learner's status arrives after the static page painted.
const PILL = "w-full min-h-[3.25rem] inline-flex flex-col items-center justify-center px-3 py-2 rounded-lg text-sm font-medium transition-colors";

/**
 * The hero's one call to action. Until the kanji is in the learner's
 * knowledge plane it is "Add 語 to my flashcards" - the card goes to the
 * front of their next learn session, with this page's mnemonic on its back.
 * Afterwards it shows where they stand: up next, learning, known.
 */
export function KanjiSelfStatusPill({
  character,
  inDeck,
}: {
  character: string;
  /** the kanji is in the N5-N3 flashcard decks */
  inDeck: boolean;
}) {
  const kk = useKnownKanji();
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [failed, setFailed] = useState(false);
  // the kanji flashcards' stage
  const stage = kanjiStage(kk, character);

  if (kk?.known.has(character)) {
    return (
      <span className={`${PILL} bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]`}>
        <span className="inline-flex items-center gap-1.5">
          <CheckIcon className="w-4 h-4" aria-hidden="true" />
          {stage >= 5 ? `Known · ${stageName(stage)}` : "Known"}
        </span>
      </span>
    );
  }
  if (kk?.learning.has(character)) {
    return (
      <Link
        href={FLASHCARDS_HREF}
        className={`${PILL} bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-800 dark:text-[#ebcb8b] hover:bg-yellow-100 dark:hover:bg-[#ebcb8b]/40`}
      >
        {stage >= 1 ? "Learning · Apprentice" : "Learning"}
      </Link>
    );
  }
  if (added || kk?.queued.has(character)) {
    return (
      <Link
        href={FLASHCARDS_HREF}
        className={`${PILL} bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/40`}
      >
        <span className="inline-flex items-center gap-1.5">
          <CheckIcon className="w-4 h-4" aria-hidden="true" />
          In your flashcards
        </span>
        <span className="text-[11px] font-normal opacity-80">Up next in your learn session</span>
      </Link>
    );
  }
  if (!inDeck) return null;

  const add = async () => {
    if (adding) return;
    setAdding(true);
    setFailed(false);
    try {
      const res = await queueKanji(character);
      if (!res) {
        setFailed(true);
        return;
      }
      const status = res.results.find((r) => r.character === character)?.status;
      if (status && status !== "not_in_deck") setAdded(true);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setAdding(false);
    }
  };

  return (
    <button
      type="button"
      onClick={add}
      disabled={adding}
      className={`${PILL} shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] disabled:cursor-wait disabled:opacity-80`}
    >
      <span>
        {adding ? "Adding…" : (
          <>
            Add <span lang="ja">{character}</span> to my flashcards
          </>
        )}
      </span>
      <span className="text-[11px] font-normal text-white/75">
        {failed ? "Couldn't add it just now - try again" : "Spaced repetition · free"}
      </span>
    </button>
  );
}

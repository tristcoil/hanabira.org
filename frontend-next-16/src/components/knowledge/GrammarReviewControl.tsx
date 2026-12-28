"use client";

/**
 * The one review action for a grammar point (Knowledge Everywhere P4).
 *
 *  - not in the deck: a secondary "Add to review" button. It is add-only: it
 *    puts an unrated card in the deck and never re-rates a card the learner
 *    already has (POST /f-api/v1/flashcard with addOnly).
 *  - due: a muted "Due · review" link into the grammar review.
 *  - leech: a quiet "leech" note.
 *  - in the deck and not due: nothing (the row height stays reserved).
 *  - signed out: the device-local "learned" toggle.
 */
import { useState } from "react";
import Link from "next/link";
import { CheckIcon, PlusIcon } from "@heroicons/react/24/outline";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import type { StudyLang } from "@/lib/studyLang";
import { LEECH_TEXT } from "@/features/knowledge/stateStyles";
import {
  invalidateGrammarStatus,
  readLocalLearnedGrammar,
  setLocalLearnedGrammar,
} from "@/features/knowledge/grammarStatus";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";

export type GrammarReviewTarget = { title: string; p_tag: string; s_tag?: string };

const SECONDARY =
  "inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] disabled:cursor-not-allowed disabled:opacity-60";
const MUTED_LINK =
  "text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors";

/** Add a grammar point to the review deck without ever re-rating it. */
export async function addGrammarToReview(target: GrammarReviewTarget): Promise<boolean> {
  let token = "";
  try {
    token = pickBestToken(await fetchTokensCached());
  } catch {
    return false;
  }
  if (!token) return false;
  try {
    await makeAuthenticatedRequest("POST", "/f-api/v1/flashcard", token, {
      collectionName: "grammars",
      addOnly: true,
      title: target.title,
      p_tag: target.p_tag,
      s_tag: target.s_tag ?? "",
    });
  } catch {
    return false;
  }
  invalidateGrammarStatus();
  return true;
}

function GuestToggle({ title }: { title: string }) {
  const [learned, setLearned] = useState(() => readLocalLearnedGrammar().has(title));
  return (
    <button
      type="button"
      onClick={() => setLearned(setLocalLearnedGrammar(title, !learned).has(title))}
      aria-pressed={learned}
      className={
        learned
          ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c] transition-colors"
          : SECONDARY
      }
    >
      <CheckIcon className="w-4 h-4" aria-hidden="true" />
      {learned ? "Learned" : "Mark as learned"}
    </button>
  );
}

export default function GrammarReviewControl({
  target,
  lang,
  className = "",
}: {
  target: GrammarReviewTarget;
  lang: StudyLang;
  className?: string;
}) {
  const { get, ready, guest } = useGrammarStatus(lang);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState(false);
  const point = get(target.title);
  const shell = `min-h-[2rem] flex items-center ${className}`;

  if (!ready) return <div className={shell} aria-hidden="true" />;
  if (guest) {
    return (
      <div className={shell}>
        <GuestToggle title={target.title} />
      </div>
    );
  }

  // In the deck: a card is any state but "practiced" (2, quiz answers only).
  if (point && point.s !== 2) {
    if (point.due) {
      return (
        <div className={shell}>
          <Link href={`/japanese/flashcards?lang=${lang}&open=grammar`} className={MUTED_LINK}>
            Due · review
            {point.leech && <span className={`ml-1.5 ${LEECH_TEXT}`}>leech</span>}
          </Link>
        </div>
      );
    }
    if (point.leech) {
      return (
        <div className={shell}>
          <span className={`text-xs ${LEECH_TEXT}`}>leech</span>
        </div>
      );
    }
    return <div className={shell} aria-hidden="true" />;
  }

  if (added) {
    // until the refetched status shows the new card
    return (
      <div className={shell}>
        <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-[#81a1c1]">
          <CheckIcon className="w-3.5 h-3.5" aria-hidden="true" />
          In review
        </span>
      </div>
    );
  }

  const add = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const ok = await addGrammarToReview(target);
    if (ok) setAdded(true);
    else setFailed(true);
    setBusy(false);
  };

  return (
    <div className={`${shell} gap-2`}>
      <button type="button" onClick={add} disabled={busy} className={SECONDARY}>
        <PlusIcon className="w-4 h-4" aria-hidden="true" />
        {busy ? "Adding…" : "Add to review"}
      </button>
      {failed && <span className="text-xs text-red-600 dark:text-[#bf616a]">Could not add. Try again.</span>}
    </div>
  );
}

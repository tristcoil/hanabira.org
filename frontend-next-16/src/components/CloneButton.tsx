"use client";

import React, { useState } from "react";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { invalidateGrammarStatus } from "@/features/knowledge/grammarStatus";

interface CloneButtonProps {
  collection: string;
  level: string;
  userId: string;
  /** Button text; defaults to "Clone <level>". */
  label?: string;
  /** Called after a successful clone (e.g. to refresh deck counts). */
  onDone?: () => void;
}

const ENDPOINT: Record<string, string> = {
  kanji: "clone-static-collection-kanji",
  words: "clone-static-collection-words",
  grammars: "clone-static-collection-grammars",
};

// The clone endpoints are @token_required, so the request carries the JWT
// (a plain fetch was always rejected with 401).
const CloneButton: React.FC<CloneButtonProps> = ({ collection, level, userId, label, onDone }) => {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);

  const handleButtonClick = async () => {
    const endpoint = ENDPOINT[collection];
    if (!endpoint || busy) return;
    setBusy(true);
    try {
      const token = pickBestToken(await fetchTokensCached());
      if (!token) {
        showToast({ type: "info", message: "Not ready yet", description: "Please try again in a moment." });
        return;
      }
      const res = await makeAuthenticatedRequest("POST", `/f-api/v1/${endpoint}`, token, { userId, collection, p_tag: level });
      // dots, captions and decks everywhere pick up the new cards
      if (collection === "grammars") invalidateGrammarStatus();
      else notifyWordStatusWritten();
      showToast({ type: "success", message: "Added to your flashcards", description: res?.message || `${level} is ready to review.` });
      onDone?.();
    } catch {
      showToast({ type: "error", message: "Could not add the cards", description: `${level} - please try again.` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleButtonClick}
      disabled={busy}
      className="inline-flex items-center justify-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors disabled:opacity-60 disabled:cursor-wait focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
      aria-label={`Add ${collection} for ${level} to your flashcards`}
    >
      {busy ? "Adding…" : label ?? `Clone ${level}`}
    </button>
  );
};

export default CloneButton;

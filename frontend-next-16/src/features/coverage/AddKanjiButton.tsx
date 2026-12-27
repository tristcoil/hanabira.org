"use client";

import { useState } from "react";
import { queueKanji, type KanjiQueueStatus } from "./kanjiQueue";

type State = "idle" | "busy" | "error" | KanjiQueueStatus;

interface Props {
  character: string;
  /** what the learner's kanji plane already says about it */
  status?: "known" | "learning" | "queued" | null;
  /** "chip" = dashed chip (word panels), "link" = text link (dense grids) */
  variant?: "chip" | "link";
  className?: string;
}

const IDLE: Record<NonNullable<Props["variant"]>, string> = {
  chip: "inline-flex items-center px-1.5 py-0.5 rounded text-[0.65rem] font-medium border border-dashed border-gray-300 dark:border-[#4c566a] text-gray-500 dark:text-[#88c0d0] hover:border-indigo-400 dark:hover:border-[#5e81ac] hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors",
  link: "text-[0.65rem] font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors",
};

const DONE = "text-[0.65rem] font-medium text-indigo-700 dark:text-[#88c0d0]";
const KNOWN = "text-[0.65rem] font-medium text-green-700 dark:text-[#a3be8c]";
const MUTED = "text-[0.65rem] text-gray-400 dark:text-[#81a1c1]";

/**
 * "+ Flashcards" for one kanji: queues it at the front of the learner's kanji
 * flashcards, no levels to unlock first. Click events stop here, so it can sit inside clickable cards.
 */
export default function AddKanjiButton({ character, status = null, variant = "chip", className = "" }: Props) {
  const [state, setState] = useState<State>("idle");
  const shown: State = state !== "idle" ? state : status === "learning" ? "studying" : status ?? "idle";

  const add = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (state === "busy") return;
    setState("busy");
    try {
      const res = await queueKanji(character);
      if (!res) {
        setState("error");
        return;
      }
      setState(res.results.find((r) => r.character === character)?.status ?? "error");
    } catch {
      setState("error");
    }
  };

  if (shown === "known") {
    return <span className={`${KNOWN} ${className}`}>✓ Known</span>;
  }
  if (shown === "queued" || shown === "studying") {
    return (
      <span className={`${DONE} ${className}`} title="In your kanji flashcards">
        ✓ In flashcards
      </span>
    );
  }
  if (shown === "not_in_deck") {
    return (
      <span className={`${MUTED} ${className}`} title="The kanji flashcards cover JLPT N5-N3">
        not in the N5-N3 decks
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={add}
      disabled={shown === "busy"}
      className={`${IDLE[variant]} ${shown === "busy" ? "opacity-60 cursor-wait" : ""} ${className}`}
      title="Add this kanji to your flashcards - first in your next learn session"
    >
      {shown === "busy" ? "Adding…" : shown === "error" ? "Try again" : "+ Flashcards"}
    </button>
  );
}

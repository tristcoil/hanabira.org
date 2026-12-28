"use client";

/**
 * A word's state as one quiet 6px dot (Knowledge Everywhere P1). The slot is
 * always rendered - empty for a new word, while loading and for a guest with
 * no data - so nothing shifts when the state arrives. A due card adds an
 * accent ring, a leech a danger ring. With `dossier`, the dot is a button
 * that opens the word dossier.
 */
import { useLexemeStates, type WordState } from "@/features/knowledge/useLexemeStates";
import { TIER_META } from "@/features/knowledge/stateStyles";
import { useDossier } from "@/components/knowledge/DossierProvider";
import type { StudyLang } from "@/lib/studyLang";

const NO_WORDS: string[] = [];

/** "Learning, due" - the dot's accessible name and tooltip. */
export function wordStateLabel(state: WordState): string {
  return [TIER_META[state.tier].label, state.due ? "due" : "", state.leech ? "leech" : ""]
    .filter(Boolean)
    .join(", ");
}

function ringOf(state: WordState): string {
  if (state.leech) return "ring-1 ring-red-400 dark:ring-[#bf616a]";
  if (state.due) return "ring-1 ring-indigo-400 dark:ring-[#88c0d0]";
  return "";
}

export default function WordStateDot({
  word,
  lang,
  state: given,
  dossier = false,
  className = "",
}: {
  word: string;
  lang: StudyLang;
  /** A state the parent already holds (from its own useLexemeStates). */
  state?: WordState;
  dossier?: boolean;
  className?: string;
}) {
  const { get } = useLexemeStates(given ? NO_WORDS : [word], lang, { flags: !given });
  const { open } = useDossier();
  const state = given ?? get(word);
  const visible = state && (state.tier !== "new" || state.due || state.leech);

  if (!visible) {
    return <span className={`inline-block w-1.5 h-1.5 shrink-0 ${className}`} aria-hidden="true" />;
  }
  const label = wordStateLabel(state);
  const fill = state.tier === "new" ? "" : TIER_META[state.tier].dot;
  const dot = (
    <span
      className={`inline-block w-1.5 h-1.5 shrink-0 rounded-full ${fill} ${ringOf(state)} ${dossier ? "" : className}`}
      role={dossier ? undefined : "img"}
      aria-label={dossier ? undefined : label}
      aria-hidden={dossier ? true : undefined}
      title={dossier ? undefined : label}
    />
  );
  if (!dossier) return dot;
  // The padding is cancelled by the negative margin: a comfortable tap
  // target that still occupies only the 6px slot.
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        open(word, lang);
      }}
      aria-label={`${word}: ${label}. Word details`}
      title={label}
      className={`inline-flex items-center justify-center p-1.5 -m-1.5 rounded-full transition-colors hover:bg-gray-100 dark:hover:bg-[#4c566a] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${className}`}
    >
      {dot}
    </button>
  );
}

"use client";

/**
 * A grammar point's state as one quiet 6px dot (Knowledge Everywhere P4),
 * the grammar twin of WordStateDot. The slot is always reserved, so nothing
 * shifts when the state arrives; it stays empty for a point with no card,
 * while loading and for guests. Due adds an accent ring, a leech a danger
 * ring. Every dot on a page shares one grammar-status request.
 */
import type { StudyLang } from "@/lib/studyLang";
import type { LexState } from "@/features/knowledge/lexemeStates";
import { LEX_STATE_META } from "@/features/knowledge/stateStyles";
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";

/** Grammar reads state 2 as quiz practice without a card. */
function stateLabel(s: number): string {
  if (s === 2) return "Practiced";
  return LEX_STATE_META[Math.max(0, Math.min(5, s)) as LexState].label;
}

/** "Learning · due now" - the dot's accessible name and tooltip. */
export function grammarStateLabel(p: GrammarPointStatus): string {
  return [stateLabel(p.s), p.due ? "due now" : "", p.leech ? "leech" : "", p.weak ? "weak in quizzes" : ""]
    .filter(Boolean)
    .join(" · ");
}

function GivenDot({ point, className }: { point: GrammarPointStatus | undefined; className: string }) {
  if (!point || point.s < 1) {
    return <span className={`inline-block w-1.5 h-1.5 shrink-0 ${className}`} aria-hidden="true" />;
  }
  const ring = point.leech
    ? "ring-1 ring-red-400 dark:ring-[#bf616a]"
    : point.due
      ? "ring-1 ring-indigo-400 dark:ring-[#88c0d0]"
      : "";
  const fill = LEX_STATE_META[Math.min(5, point.s) as LexState].dot;
  const label = grammarStateLabel(point);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-block w-1.5 h-1.5 shrink-0 rounded-full ${fill} ${ring} ${className}`}
    />
  );
}

function OwnStatusDot({ title, lang, className }: { title: string; lang: StudyLang; className: string }) {
  const { get } = useGrammarStatus(lang);
  return <GivenDot point={get(title)} className={className} />;
}

export default function GrammarStateDot({
  title,
  lang,
  point,
  className = "",
}: {
  title: string;
  lang: StudyLang;
  /** The state the parent already holds (from its own useGrammarStatus); null = none. */
  point?: GrammarPointStatus | null;
  className?: string;
}) {
  if (point !== undefined) return <GivenDot point={point ?? undefined} className={className} />;
  return <OwnStatusDot title={title} lang={lang} className={className} />;
}

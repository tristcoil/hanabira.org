"use client";

/**
 * A linked grammar point's state, as a corner dot on the link (Knowledge
 * Everywhere T-GRAMMARPOINT, JG-12). Absolutely positioned (the link must be
 * `relative`) and rendered only once a card state has resolved, so the link
 * never shifts. Guests and points without a card render nothing. Every dot
 * on the page shares the one grammar-status request.
 */
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import { isCarded } from "./grammarCaption";

export default function GrammarLinkStateDot({ title, className = "top-1.5 right-1.5" }: { title: string; className?: string }) {
  const { get } = useGrammarStatus("ja");
  const point = get(title);
  if (!isCarded(point)) return null;
  return (
    <span className={`absolute flex ${className}`}>
      <GrammarStateDot title={title} lang="ja" point={point} />
    </span>
  );
}

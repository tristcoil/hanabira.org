"use client";

/**
 * Where a signed-in learner stands on each side of a grammar comparison
 * (Knowledge Everywhere T-GRAMMARCOMPARE). Client islands on a static page:
 * they render nothing on the server, while loading and for guests, so the
 * guest markup stays exactly the page's.
 *
 *  - SideStatus: floats in a side card's header - the grammar dot plus the
 *    add-only review control (never re-rates a card the learner has).
 *  - SideContrast: one muted line under the two cards, only when the two
 *    sides stand differently ("You know で, still learning に").
 */
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import GrammarReviewControl, { type GrammarReviewTarget } from "@/components/knowledge/GrammarReviewControl";
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";

export default function SideStatus({ title, target }: { title: string; target: GrammarReviewTarget | null }) {
  const { get, ready, guest } = useGrammarStatus("ja");
  if (!ready || guest) return null;
  return (
    <div className="float-right ml-3 flex items-center gap-2">
      <GrammarStateDot title={title} lang="ja" point={get(title) ?? null} />
      {target && <GrammarReviewControl target={target} lang="ja" />}
    </div>
  );
}

/** 2 = known, 1 = learning (a card or quiz practice), 0 = not started. */
function standing(p: GrammarPointStatus | undefined): 0 | 1 | 2 {
  if (!p || p.s < 1) return 0;
  return p.s >= 4 ? 2 : 1;
}

const LEAD: Record<1 | 2, string> = { 2: "You know", 1: "You are learning" };
const TRAIL: Record<0 | 1, string> = { 1: "still learning", 0: "not yet" };

type SideRef = { title: string; term: string };

export function SideContrast({ a, b }: { a: SideRef; b: SideRef }) {
  const { get, ready, guest } = useGrammarStatus("ja");
  if (!ready || guest) return null;
  const sa = standing(get(a.title));
  const sb = standing(get(b.title));
  if (sa === sb) return null;
  const [strong, weak] = sa > sb ? [a, b] : [b, a];
  const lead = LEAD[Math.max(sa, sb) as 1 | 2];
  const trail = TRAIL[Math.min(sa, sb) as 0 | 1];
  return (
    <p className="mt-3 text-xs text-gray-500 dark:text-[#81a1c1]">
      {lead} <span lang="ja">{strong.term}</span>, {trail} <span lang="ja">{weak.term}</span>
    </p>
  );
}

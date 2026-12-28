"use client";

// Study area of a group page: the visual (stroke diff or word hero) + the
// tell + the "Test yourself" drill, followed by the member panels (children).
// The drill REPLACES all of it while it runs - labelled glyphs and the
// panels' annotated sentences would otherwise sit next to the questions and
// give the answers away.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import MixupDrill from "@/components/mixups/MixupDrill";
import Seal from "@/components/mixups/Seal";
import Tell from "@/components/mixups/Tell";
import { useQuizStore } from "@/components/quiz/useQuizStore";
import { groupBySlug, isToldApart } from "@/features/mixups/data";
import { mergeConfusions, type ConfusionCount } from "@/features/mixups/mine";
import { findMixupPair } from "@/features/mixups/pairs";
import { useMixupSync } from "@/features/mixups/sync";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";

interface Props {
  slug: string;
  tell: string;
  /** The members' stroke paths (kanji groups) for tap-the-stroke questions. */
  strokes: Record<string, string[]>;
  visual: ReactNode;
  /** Everything below the hero (member panels, details) - hidden during the drill. */
  children: ReactNode;
}

/** The learner's cross-device wrong picks (signed in only; [] otherwise). */
function useServerConfusions(): ConfusionCount[] {
  const [pairs, setPairs] = useState<ConfusionCount[]>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        const res = await makeAuthenticatedRequest("GET", "/f-api/v1/my-confusions?min=1", token);
        if (!cancelled && Array.isArray(res?.pairs)) setPairs(res.pairs);
      } catch {
        /* the local half still works */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return pairs;
}

export default function GroupHero({ slug, tell, strokes, visual, children }: Props) {
  const store = useQuizStore();
  useMixupSync(store);
  const [active, setActive] = useState(false);
  const group = groupBySlug(slug);
  const mastered = store.mounted && isToldApart(store.stats.mastery, slug);
  const serverPairs = useServerConfusions();

  // The learner's own slips inside this group, most frequent first:
  // "You picked 熱い for 暑い 3x". Nothing when there are none.
  const slips = useMemo(
    () =>
      store.mounted
        ? mergeConfusions(store.stats.confusions ?? {}, serverPairs)
            .filter((c) => findMixupPair(c.word, c.picked)?.slug === slug)
            .sort((a, b) => b.count - a.count)
            .slice(0, 2)
        : [],
    [store.mounted, store.stats.confusions, serverPairs, slug],
  );

  if (active && group) {
    return (
      <section className="mt-5">
        <MixupDrill
          groups={[group]}
          size={5}
          store={store}
          strokes={strokes}
          onClose={() => setActive(false)}
        />
      </section>
    );
  }

  return (
    <>
      <section className="mt-5 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg p-4 sm:p-6">
        <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4 sm:p-6">
          {visual}
        </div>
        <Tell text={tell} className="mt-5 text-lg leading-relaxed text-gray-900 dark:text-[#eceff4]" />
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setActive(true)}
            className="inline-flex items-center px-5 py-2.5 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
          >
            Test yourself
          </button>
          {mastered ? (
            <span className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-[#d8dee9]">
              <Seal size="sm" />
              You can tell these apart
            </span>
          ) : (
            <span className="text-sm text-gray-500 dark:text-[#81a1c1]">
              5 quick questions
            </span>
          )}
          {slips.length > 0 && (
            <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
              You picked{" "}
              {slips.map((c, i) => (
                <span key={`${c.word}→${c.picked}`}>
                  {i > 0 && " · "}
                  <span lang="ja">{c.picked}</span> for <span lang="ja">{c.word}</span> {c.count}x
                </span>
              ))}
            </span>
          )}
        </div>
      </section>
      {children}
    </>
  );
}

"use client";

/**
 * P3.3 §6.6 - Leech clusters ("your leeches share these kanji: 過, 婚, 織").
 *
 * Fetches GET /f-api/v1/my-leeches, extracts the kanji from each leech word
 * client-side, and groups leeches that share a kanji. Top clusters render as
 * rows (shared kanji glyph + leech-word chips); leeches sharing no kanji with
 * any other leech fall into a muted "other" row. A word chip opens that
 * word's dossier, a kanji chip its kanji page; grammar titles stay plain.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { BugAntIcon } from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest } from "@/utils/api";
import { LEECH_CHIP } from "@/features/knowledge/stateStyles";
import { useDossier } from "@/components/knowledge/DossierProvider";

interface Leech {
  word: string;
  collection: string;
  lapses: number;
  stage: number;
  p_tag: string | null;
}

interface Cluster {
  kanji: string;
  words: Leech[];
}

interface LeechClustersProps {
  idToken: string;
}

const KANJI_RE = /[㐀-䶿一-鿿]/g;
const MAX_CLUSTERS = 5;
const MAX_OTHER_CHIPS = 8;

const CHIP = `inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${LEECH_CHIP}`;
const CHIP_DOOR = `${CHIP} underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]`;

/** One leech: a word opens its dossier, a kanji its page, a grammar title stays a label. */
function LeechChip({ leech }: { leech: Leech }) {
  const dossier = useDossier();
  const title = `${leech.lapses} lapses`;
  if (leech.collection === "kanji") {
    return (
      <Link href={`/kanji/${encodeURIComponent(leech.word)}`} title={title} lang="ja" className={CHIP_DOOR}>
        {leech.word}
      </Link>
    );
  }
  if (leech.collection === "grammars") {
    return (
      <span title={title} lang="ja" className={CHIP}>
        {leech.word}
      </span>
    );
  }
  return (
    <button type="button" title={title} lang="ja" onClick={() => dossier.open(leech.word, "ja")} className={CHIP_DOOR}>
      {leech.word}
    </button>
  );
}

/**
 * Greedy clustering: rank kanji by how many leech words contain them, then
 * assign each leech to the strongest cluster it belongs to (one cluster per
 * leech). Clusters need >= 2 words; everything unclustered goes to "other".
 */
function buildClusters(leeches: Leech[]): { clusters: Cluster[]; other: Leech[] } {
  const byKanji = new Map<string, Leech[]>();
  for (const leech of leeches) {
    const chars = new Set(leech.word.match(KANJI_RE) ?? []);
    for (const k of chars) {
      const list = byKanji.get(k);
      if (list) list.push(leech);
      else byKanji.set(k, [leech]);
    }
  }

  // Strongest kanji first: most shared words, then most total lapses.
  const ranked = [...byKanji.entries()]
    .filter(([, words]) => words.length >= 2)
    .sort(
      ([, a], [, b]) =>
        b.length - a.length ||
        b.reduce((s, l) => s + l.lapses, 0) - a.reduce((s, l) => s + l.lapses, 0)
    );

  const assigned = new Set<string>();
  const clusters: Cluster[] = [];
  for (const [kanji, words] of ranked) {
    if (clusters.length >= MAX_CLUSTERS) break;
    const free = words.filter((l) => !assigned.has(l.word));
    if (free.length < 2) continue;
    for (const l of free) assigned.add(l.word);
    clusters.push({ kanji, words: free });
  }

  const other = leeches.filter((l) => !assigned.has(l.word));
  return { clusters, other };
}

export default function LeechClusters({ idToken }: LeechClustersProps) {
  const [leeches, setLeeches] = useState<Leech[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!idToken) return;
    let cancelled = false;
    makeAuthenticatedRequest("GET", "/f-api/v1/my-leeches?limit=30", idToken)
      .then((data) => {
        if (!cancelled) setLeeches(Array.isArray(data?.leeches) ? data.leeches : []);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [idToken]);

  if (failed) return null;

  const loading = leeches === null;
  const { clusters, other } = loading
    ? { clusters: [], other: [] }
    : buildClusters(leeches);

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <BugAntIcon className="w-5 h-5 mr-2" />
          Leech clusters
          {loading && (
            <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading…</span>
          )}
        </h3>
        <Link
          href="/japanese/flashcards"
          className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
        >
          Train leeches →
        </Link>
      </div>
      <div className="px-4 py-5 sm:p-6">
        {!loading && leeches.length === 0 && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            No leeches - your reviews are healthy.
          </p>
        )}
        {clusters.length > 0 && (
          <ul className="space-y-4">
            {clusters.map((c) => (
              <li key={c.kanji} className="flex items-start gap-3">
                <span className="text-2xl font-bold shrink-0 dark:text-[#eceff4]">{c.kanji}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap gap-1.5">
                    {c.words.map((l) => (
                      <LeechChip key={`${l.collection}:${l.word}`} leech={l} />
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
                    {c.words.length} words struggle with {c.kanji}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {other.length > 0 && (
          <div className={clusters.length > 0 ? "mt-4 pt-4 border-t border-gray-100 dark:border-[#4c566a]" : ""}>
            <p className="mb-1.5 text-xs text-gray-400 dark:text-[#81a1c1]">Other leeches</p>
            <div className="flex flex-wrap gap-1.5">
              {other.slice(0, MAX_OTHER_CHIPS).map((l) => (
                <LeechChip key={`${l.collection}:${l.word}`} leech={l} />
              ))}
              {other.length > MAX_OTHER_CHIPS && (
                <span className="text-xs text-gray-400 dark:text-[#81a1c1] self-center">
                  +{other.length - MAX_OTHER_CHIPS} more
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

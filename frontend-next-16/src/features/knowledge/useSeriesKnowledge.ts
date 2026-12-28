"use client";

/**
 * Series knowledge for the content hub, selection grids and the flashcards
 * page (Knowledge Everywhere T-SERIES): "18/51 known" per series and lesson
 * before the learner opens it. Mount it for signed-in learners only - a
 * guest gets null and fetches nothing, so the "N/M done" progress stays.
 *
 * Word series read their headwords from the e-api projection
 * (GET /e-api/v1/words?p_tag=X&fields=vocabulary_original,s_tag, cached on
 * the server and once per tab here) against useWordKnowledge("ja"); grammar
 * series read one useGrammarStatus("ja"). Both refresh after knowledge
 * writes through their own hooks.
 */
import { useEffect, useMemo, useState } from "react";
import { useUser } from "@/lib/localUser";
import type { Series } from "@/data/courseCatalog";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import {
  headwordKey,
  headwordTags,
  seriesCoverage,
  type Headwords,
  type SeriesKnowledge,
} from "@/features/knowledge/seriesCoverage";

// One request per p_tag per tab: static content.
const headwordRequests = new Map<string, Promise<Headwords>>();

function fetchHeadwords(pTag: string): Promise<Headwords> {
  let p = headwordRequests.get(pTag);
  if (!p) {
    p = fetch(`/e-api/v1/words?p_tag=${encodeURIComponent(pTag)}&fields=vocabulary_original,s_tag`)
      .then((res) => res.ok ? res.json() : Promise.reject(new Error(`words ${res.status}`)))
      .then((data: { words?: { vocabulary_original?: string; s_tag?: string }[] }) => {
        const out: Record<string, string[]> = {};
        for (const w of data.words ?? []) {
          if (!w.vocabulary_original || !w.s_tag) continue;
          (out[headwordKey(pTag, w.s_tag)] ??= []).push(w.vocabulary_original);
        }
        return out;
      });
    p.catch(() => headwordRequests.delete(pTag)); // a failure retries next mount
    headwordRequests.set(pTag, p);
  }
  return p;
}

/** Knowledge per series id (null for a guest or while nothing has loaded). */
export function useSeriesKnowledge(catalog: readonly Series[]): Record<string, SeriesKnowledge> | null {
  useUser();
  const kw = useWordKnowledge("ja");
  const grammar = useGrammarStatus("ja");
  const [headwords, setHeadwords] = useState<Headwords>({});
  const tagKey = headwordTags(catalog).join(",");

  useEffect(() => {
    if (!tagKey) return;
    let live = true;
    for (const pTag of tagKey.split(",")) {
      fetchHeadwords(pTag)
        .then((words) => {
          if (live) setHeadwords((prev) => ({ ...prev, ...words }));
        })
        .catch(() => {
          /* e-api unreachable: the series keeps its done counts */
        });
    }
    return () => {
      live = false;
    };
  }, [tagKey]);

  return useMemo(() => {
    const out: Record<string, SeriesKnowledge> = {};
    for (const series of catalog) {
      const k = seriesCoverage(series, kw, headwords, grammar.status);
      if (k) out[series.id] = k;
    }
    return out;
  }, [catalog, kw, headwords, grammar.status]);
}

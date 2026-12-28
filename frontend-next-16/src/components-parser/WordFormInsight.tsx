"use client";

import React, { useEffect, useState } from "react";
import { analyzeIchiranWord, type IchiranWordAnalysis } from "@/features/parser/ichiranWordAnalysis";

/** "知る 【しる】" -> "知る" */
const bareLemma = (s?: string) => (s ? s.replace(/【.*?】/g, "").trim() : "");

/**
 * How the tapped word is built - conjugation, dictionary form, compound
 * parts, an alternative reading - from ichiran. This used to exist only
 * inside the Precise engine's inline card; the word card now shows it for a
 * Japanese word tapped in any engine. Renders nothing for plain dictionary
 * words (nothing to explain) or when ichiran is unreachable.
 */
export default function WordFormInsight({ word }: { word: string }) {
  const [analysis, setAnalysis] = useState<IchiranWordAnalysis | null>(null);
  useEffect(() => {
    setAnalysis(null);
    if (!word) return;
    let cancelled = false;
    analyzeIchiranWord(word)
      .then((a) => { if (!cancelled) setAnalysis(a); })
      .catch(() => { /* ichiran unreachable - the dictionary entry still shows */ });
    return () => { cancelled = true; };
  }, [word]);

  if (!analysis) return null;
  const lemma = bareLemma(analysis.lemma);
  const parts = analysis.compoundParts && analysis.compoundParts.length > 1 ? analysis.compoundParts : null;
  const alt = analysis.alternativeInterpretation;
  if (!analysis.conjugation && !(lemma && lemma !== analysis.word) && !parts && !alt) return null;

  return (
    <div className="mb-3 rounded-md bg-gray-50 dark:bg-[#2e3440] px-3 py-2 text-sm">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1]">Form</p>
      {(analysis.conjugation || (lemma && lemma !== analysis.word)) && (
        <p className="flex flex-wrap items-center gap-1.5 text-gray-700 dark:text-[#d8dee9]">
          {analysis.conjugation && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-800 dark:text-[#ebcb8b]">
              {analysis.conjugation}
            </span>
          )}
          {lemma && lemma !== analysis.word && (
            <span className="text-xs">
              of <span className="font-medium text-gray-900 dark:text-[#eceff4]" lang="ja">{lemma}</span>
            </span>
          )}
        </p>
      )}
      {parts && (
        <p className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-gray-600 dark:text-[#d8dee9]">
          {parts.map((p, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span className="text-gray-300 dark:text-[#4c566a]">+</span>}
              <span>
                <span className="text-sm text-gray-900 dark:text-[#eceff4]" lang="ja">{p.text}</span>
                {p.role && <span className="ml-0.5 text-gray-400 dark:text-[#81a1c1]">({p.role})</span>}
              </span>
            </React.Fragment>
          ))}
        </p>
      )}
      {alt && (
        <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
          Also: {alt.conjugation ? `${alt.conjugation} of ` : ""}
          <span className="text-gray-700 dark:text-[#d8dee9]" lang="ja">{bareLemma(alt.lemma)}</span>
          {alt.meanings.length > 0 && ` - ${alt.meanings.slice(0, 2).join("; ")}`}
        </p>
      )}
    </div>
  );
}

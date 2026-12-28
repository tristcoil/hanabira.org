"use client";

import { useState, useEffect } from "react";
import { XMarkIcon, ClipboardIcon, ArrowPathIcon, PlusIcon, CheckIcon } from "@heroicons/react/24/solid";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

// TypeScript interfaces for Ichiran API response
interface IchiranGloss {
  gloss: string;
  pos: string;
  info?: string;
  field?: string;
}

interface IchiranConjugation {
  gloss: IchiranGloss[];
  prop: Array<{
    pos: string;
    type: string;
  }>;
  reading: string;
  readok: boolean;
  via?: IchiranConjugation[];
}

interface IchiranComponent {
  text: string;
  reading: string;
  kana: string;
  gloss?: IchiranGloss[];
  conj?: IchiranConjugation[];
  seq?: number;
  score?: number;
  suffix?: string;
}

interface IchiranWord {
  text: string;
  reading: string;
  kana: string;
  score: number;
  seq: number;
  gloss: IchiranGloss[];
  conj: IchiranConjugation[];
  compound?: string[];
  components?: IchiranComponent[];
  suffix?: string;
  // Ambiguous slots wrap candidate parses in `alternative` instead of being a
  // word directly. We resolve to the best candidate when parsing.
  alternative?: IchiranWord[];
}

interface IchiranResponse {
  data: any[];
  format: string;
  text: string;
}

interface IchiranModalProps {
  isOpen: boolean;
  onClose: () => void;
  sentence: string;
  onAnalysisComplete?: (response: IchiranResponse) => void;
  // When provided, each word card shows an "Add to vocabulary" button that
  // calls this with the word. Should reject (throw) on failure so the card is
  // not marked as added. Parent handles auth and user feedback.
  onAddWord?: (word: { text: string; reading: string; kana: string }) => Promise<void>;
}

export default function IchiranModal({
  isOpen,
  onClose,
  sentence,
  onAnalysisComplete,
  onAddWord,
}: IchiranModalProps) {
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<IchiranResponse | null>(null);
  const [hoveredWordIndex, setHoveredWordIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addedWords, setAddedWords] = useState<Record<number, boolean>>({});
  const [addingWord, setAddingWord] = useState<number | null>(null);

  const handleAddWord = async (idx: number, word: IchiranWord) => {
    if (!onAddWord || addedWords[idx]) return;
    setAddingWord(idx);
    try {
      await onAddWord({ text: word.text, reading: word.reading, kana: word.kana });
      setAddedWords((prev) => ({ ...prev, [idx]: true }));
    } catch {
      // Parent surfaces the error; leave the card un-added so the user can retry.
    } finally {
      setAddingWord(null);
    }
  };

  // Auto-analyze when modal opens with a sentence
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (isOpen && sentence && !response) {
      analyzeSentence();
    }
  }, [isOpen, sentence]);

  // Reset when modal closes
  useEffect(() => {
    if (!isOpen) {
      setResponse(null);
      setError(null);
      setHoveredWordIndex(null);
      setAddedWords({});
      setAddingWord(null);
    }
  }, [isOpen]);

  const analyzeSentence = async () => {
    if (!sentence.trim()) {
      setError("No sentence provided");
      return;
    }

    setLoading(true);
    setError(null);
    
    try {
      const res = await fetch("/i-api/v1/ichiran", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: sentence,
          format: "full",
        }),
      });

      if (!res.ok) {
        throw new Error(`API error: ${res.status}`);
      }

      const data: IchiranResponse = await res.json();
      setResponse(data);
      
      if (onAnalysisComplete) {
        onAnalysisComplete(data);
      }
    } catch (error) {
      console.error("Analysis error:", error);
      setError("Failed to analyze sentence. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (content: string) => {
    navigator.clipboard.writeText(content);
  };

  const parseIchiranResponse = (data: IchiranResponse): IchiranWord[] => {
    const words: IchiranWord[] = [];

    if (!data.data || !Array.isArray(data.data)) return words;

    data.data.forEach((item) => {
      if (typeof item === "string") return;

      if (Array.isArray(item) && item.length > 0) {
        const wordData = item[0];
        if (Array.isArray(wordData) && wordData.length > 0) {
          const segments = wordData[0];
          if (Array.isArray(segments)) {
            segments.forEach((segment) => {
              if (Array.isArray(segment) && segment.length >= 2) {
                const [, wordInfo] = segment;
                if (wordInfo && typeof wordInfo === "object") {
                  const w = wordInfo as IchiranWord;
                  // Ambiguous slots carry candidates under `alternative` and no
                  // text/gloss of their own - resolve to the best candidate so
                  // the card isn't empty.
                  if (Array.isArray(w.alternative) && w.alternative.length > 0) {
                    words.push(w.alternative[0]);
                  } else {
                    words.push(w);
                  }
                }
              }
            });
          }
        }
      }
    });

    return words;
  };

  const getPosColor = (pos: string): string => {
    const posLower = pos.toLowerCase();
    if (posLower.includes("prt") || posLower.includes("particle")) {
      return "bg-[#88c0d0] dark:bg-[#88c0d0]/80 text-white";
    }
    if (posLower.includes("v") || posLower.includes("verb") || posLower.includes("aux-v")) {
      return "bg-[#a3be8c] dark:bg-[#a3be8c]/80 text-white";
    }
    if (posLower.includes("n") || posLower.includes("noun")) {
      return "bg-[#81a1c1] dark:bg-[#81a1c1]/80 text-white";
    }
    if (posLower.includes("adj")) {
      return "bg-[#b48ead] dark:bg-[#b48ead]/80 text-white";
    }
    if (posLower.includes("adv")) {
      return "bg-[#ebcb8b] dark:bg-[#ebcb8b]/80 text-gray-900";
    }
    return "bg-gray-400 dark:bg-gray-600 text-white";
  };

  // Find the first gloss within a conjugation chain. Multi-step conjugations
  // (e.g. passive + past) carry no gloss at the top level - it lives under
  // `via`, so we descend recursively.
  const conjGloss = (
    conjs?: IchiranConjugation[]
  ): IchiranGloss | undefined => {
    for (const c of conjs ?? []) {
      if (c.gloss?.[0]) return c.gloss[0];
      const viaGloss = conjGloss(c.via);
      if (viaGloss) return viaGloss;
    }
    return undefined;
  };

  // Best available gloss for a word: direct gloss, else conjugation gloss
  // (incl. `via` chains), else a component's gloss. Covers plain, conjugated,
  // and compound words so the card header shows a meaning whenever one exists.
  const firstGloss = (word: IchiranWord): IchiranGloss | undefined =>
    word.gloss?.[0] ||
    conjGloss(word.conj) ||
    conjGloss(word.components?.[0]?.conj) ||
    word.components?.[0]?.gloss?.[0];

  const words = response ? parseIchiranResponse(response) : [];

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 dark:bg-black/80 transition-opacity"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="relative bg-white dark:bg-[#3b4252] rounded-lg shadow-xl dark:shadow-2xl max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-[#4c566a]">
            <div>
              <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
                Ichiran Analysis
              </h2>
              <p className="text-sm text-gray-600 dark:text-[#81a1c1] mt-1">
                Morphological breakdown of: <span className="font-medium">{sentence}</span>
              </p>
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
              aria-label="Close modal"
            >
              <XMarkIcon className="h-6 w-6" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-6 py-4">
            {loading && (
              <div className="flex flex-col items-center justify-center py-12">
                <ArrowPathIcon className="h-12 w-12 text-[#88c0d0] dark:text-[#88c0d0] animate-spin" />
                <p className="mt-4 text-gray-600 dark:text-[#81a1c1]">Analyzing sentence...</p>
              </div>
            )}

            {error && (
              <div className="bg-red-50 dark:bg-[#bf616a]/20 border border-red-200 dark:border-[#bf616a] rounded-lg p-4">
                <p className="text-red-800 dark:text-[#bf616a]">{error}</p>
                <button
                  onClick={analyzeSentence}
                  className="mt-2 text-sm text-red-600 dark:text-[#bf616a] hover:underline"
                >
                  Try again
                </button>
              </div>
            )}

            {!loading && !error && response && words.length > 0 && (
              <div className="space-y-6">
                {/* Segmented Sentence */}
                <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-6 border border-gray-200 dark:border-[#4c566a]">
                  <div className="flex justify-between items-start mb-3">
                    <h3 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9]">
                      Word Segmentation ({words.length} words)
                    </h3>
                    <button
                      onClick={() => copyToClipboard(JSON.stringify(response, null, 2))}
                      className="inline-flex items-center px-2 py-1 text-xs border border-gray-300 dark:border-[#4c566a] rounded text-gray-600 dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
                    >
                      <ClipboardIcon className="h-3 w-3 mr-1" />
                      Copy JSON
                    </button>
                  </div>
                  <div className="text-2xl text-gray-900 dark:text-[#eceff4] font-medium leading-relaxed">
                    {words.map((word, idx) => (
                      <span
                        key={`${word.text}-${idx}`}
                        onMouseEnter={() => setHoveredWordIndex(idx)}
                        onMouseLeave={() => setHoveredWordIndex(null)}
                        onClick={() => {
                          const element = document.getElementById(`modal-word-${idx}`);
                          element?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }}
                        className={`cursor-pointer transition-all inline-block px-1 rounded ${
                          hoveredWordIndex === idx
                            ? "bg-[#88c0d0] dark:bg-[#88c0d0] text-white scale-105"
                            : "hover:bg-[#88c0d0]/20 dark:hover:bg-[#88c0d0]/20"
                        }`}
                      >
                        {word.text}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Word Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {words.map((word, idx) => (
                    <div
                      id={`modal-word-${idx}`}
                      key={`${word.text}-${idx}`}
                      onMouseEnter={() => setHoveredWordIndex(idx)}
                      onMouseLeave={() => setHoveredWordIndex(null)}
                      className={`bg-white dark:bg-[#434c5e] rounded-lg overflow-hidden border transition-all ${
                        hoveredWordIndex === idx
                          ? "border-[#88c0d0] dark:border-[#88c0d0] ring-2 ring-[#88c0d0] dark:ring-[#88c0d0] scale-105"
                          : "border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0] dark:hover:border-[#88c0d0]"
                      }`}
                    >
                      {/* Word Header */}
                      <div className="px-4 py-3 bg-gradient-to-br from-gray-50 to-white dark:from-[#2e3440] dark:to-[#3b4252] border-b border-gray-200 dark:border-[#4c566a]">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <span className="text-xl font-bold text-gray-900 dark:text-[#eceff4]">
                                {word.text}
                              </span>
                              <span className="text-xs text-gray-600 dark:text-[#81a1c1]">
                                {word.reading}
                              </span>
                            </div>
                          </div>
                          {/* POS badge from the best available gloss (plain, conjugated, or compound) */}
                          {(() => {
                            const g = firstGloss(word);
                            return g?.pos ? (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${getPosColor(
                                  g.pos
                                )}`}
                              >
                                {g.pos}
                              </span>
                            ) : null;
                          })()}
                        </div>
                        {/* First meaning from the best available gloss, falling back to compound parts */}
                        {(() => {
                          const g = firstGloss(word);
                          if (g?.gloss) {
                            return (
                              <p className="text-xs text-gray-700 dark:text-[#d8dee9] line-clamp-2">
                                {g.gloss}
                              </p>
                            );
                          }
                          if (word.compound) {
                            return (
                              <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic">
                                Compound: {word.compound.join(" + ")}
                              </p>
                            );
                          }
                          return null;
                        })()}

                        {/* Add to vocabulary */}
                        {onAddWord && (
                          <button
                            type="button"
                            disabled={addedWords[idx] || addingWord === idx}
                            onClick={() => handleAddWord(idx, word)}
                            className={`mt-2 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md transition-colors ${
                              addedWords[idx]
                                ? "bg-[#a3be8c]/20 text-[#5e7d4f] dark:text-[#a3be8c] cursor-default"
                                : "bg-[#5e81ac]/10 text-[#5e81ac] dark:text-[#88c0d0] hover:bg-[#5e81ac]/20 disabled:opacity-60"
                            }`}
                          >
                            {addedWords[idx] ? (
                              <>
                                <CheckIcon className="h-3.5 w-3.5" />
                                Added
                              </>
                            ) : addingWord === idx ? (
                              "Adding…"
                            ) : (
                              <>
                                <PlusIcon className="h-3.5 w-3.5" />
                                Add to vocabulary
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      {/* Expandable Details */}
                      <Accordion type="single" collapsible>
                        <AccordionItem value="details" className="border-0">
                          <AccordionTrigger className="px-4 py-2 hover:bg-gray-50 dark:hover:bg-[#3b4252] transition-colors text-xs text-gray-600 dark:text-[#81a1c1]">
                            View details
                          </AccordionTrigger>
                          <AccordionContent className="px-4 py-3 bg-gray-50 dark:bg-[#2e3440]">
                            <div className="space-y-3 text-xs">
                              {/* Kana */}
                              <div>
                                <span className="font-semibold text-gray-700 dark:text-[#d8dee9]">
                                  Kana:
                                </span>{" "}
                                <span className="text-gray-900 dark:text-[#eceff4]">
                                  {word.kana}
                                </span>
                              </div>

                              {/* All Meanings - for regular words */}
                              {word.gloss && word.gloss.length > 1 && (
                                <div>
                                  <div className="font-semibold text-gray-700 dark:text-[#d8dee9] mb-1">
                                    All Meanings:
                                  </div>
                                  <ul className="space-y-1">
                                    {word.gloss.map((g, gIdx) => (
                                      <li key={gIdx} className="flex items-start gap-1">
                                        <span className="text-gray-400 dark:text-[#81a1c1]">•</span>
                                        <span className="text-gray-900 dark:text-[#eceff4]">
                                          {g.gloss}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {/* Components - for compound words */}
                              {word.components && word.components.length > 0 && (
                                <div>
                                  <div className="font-semibold text-gray-700 dark:text-[#d8dee9] mb-1">
                                    Components:
                                  </div>
                                  <div className="space-y-2">
                                    {word.components.map((comp, compIdx) => (
                                      <div
                                        key={compIdx}
                                        className="p-2 bg-white dark:bg-[#434c5e] rounded border border-gray-200 dark:border-[#4c566a]"
                                      >
                                        <div className="flex items-baseline gap-2 mb-1">
                                          <span className="font-medium text-gray-900 dark:text-[#eceff4]">
                                            {comp.text}
                                          </span>
                                          <span className="text-gray-500 dark:text-[#81a1c1]">
                                            {comp.kana}
                                          </span>
                                        </div>
                                        {comp.suffix && (
                                          <div className="text-gray-500 dark:text-[#81a1c1] italic text-[10px] mb-1">
                                            {comp.suffix}
                                          </div>
                                        )}
                                        {comp.conj && comp.conj.length > 0 && comp.conj[0].gloss && (
                                          <ul className="space-y-0.5">
                                            {comp.conj[0].gloss.slice(0, 3).map((g, gIdx) => (
                                              <li key={gIdx} className="flex items-start gap-1 text-[10px]">
                                                <span className="text-gray-400 dark:text-[#81a1c1]">•</span>
                                                <span className="text-gray-700 dark:text-[#d8dee9]">
                                                  {g.gloss}
                                                </span>
                                              </li>
                                            ))}
                                          </ul>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Conjugation */}
                              {word.conj && word.conj.length > 0 && (
                                <div>
                                  <div className="font-semibold text-gray-700 dark:text-[#d8dee9] mb-1">
                                    Conjugation:
                                  </div>
                                  {word.conj.map((conj, cIdx) => (
                                    <div
                                      key={cIdx}
                                      className="p-2 bg-white dark:bg-[#434c5e] rounded border border-gray-200 dark:border-[#4c566a] mb-1"
                                    >
                                      <div className="font-medium text-gray-900 dark:text-[#eceff4]">
                                        {conj.reading}
                                      </div>
                                      {conj.gloss && conj.gloss.length > 0 && (
                                        <div className="text-gray-600 dark:text-[#81a1c1]">
                                          {conj.gloss[0].gloss}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]">
            <div className="flex justify-end">
              <button
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium rounded-md text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] border border-gray-300 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

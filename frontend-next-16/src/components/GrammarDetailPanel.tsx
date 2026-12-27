"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import parse from "html-react-parser";
import { makeAuthenticatedRequest } from "@/utils/api";
import { useFurigana } from "@/components/flashcards/useFurigana";
import { sanitizeFurigana } from "@/utils/sanitizeFurigana";
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";
import type { LexState } from "@/features/knowledge/lexemeStates";
import { LEECH_TEXT, LEX_STATE_META } from "@/features/knowledge/stateStyles";
import GrammarEncounters from "@/components/knowledge/GrammarEncounters";
import { addGrammarToReview } from "@/components/knowledge/GrammarReviewControl";
import { rateGrammarSrs } from "@/components/grammar-quiz/srsRating";

interface RelatedGrammar {
  id: string;
  title: string;
  jpPattern: string;
  jlptLevel: string | null;
  relationType: string;
}

interface GrammarDetailPanelProps {
  title: string;
  idToken: string;
  onClose: () => void;
  onDifficultyChange?: (title: string, newDifficulty: string) => void;
  relatedGrammar?: RelatedGrammar[];
  onRelatedClick?: (title: string, jlptLevel: string | null) => void;
  srsPoint?: GrammarPointStatus | null;
  /** The grammar library's language. */
  lang?: "jp";
}

const DIFFICULTY_COLORS: Record<string, string> = {
  easy: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/30 dark:text-emerald-300",
  medium: "bg-amber-100 text-amber-700 dark:bg-amber-500/30 dark:text-amber-300",
  hard: "bg-rose-100 text-rose-700 dark:bg-rose-500/30 dark:text-rose-300",
  unknown: "bg-gray-100 text-gray-700 dark:bg-[#4c566a] dark:text-[#d8dee9]",
};

/** First-try ratio per rating button (srsRating.ts maps it back to easy/medium/hard). */
const RATING_RATIO: Record<string, number> = { easy: 1, medium: 0.5, hard: 0 };

function playAudio(src: string) {
  new Audio(src).play().catch(() => {});
}

const AudioIconButton = ({ src, label }: { src: string; label: string }) => (
  <button
    onClick={() => playAudio(src)}
    aria-label={label}
    className="shrink-0 p-1 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
  >
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
    </svg>
  </button>
);

export default function GrammarDetailPanel({
  title,
  idToken,
  onClose,
  onDifficultyChange,
  relatedGrammar,
  onRelatedClick,
  srsPoint,
  lang = "jp",
}: GrammarDetailPanelProps) {
  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  // A rating in flight (one press at a time) and whether this panel already
  // put the point in the deck - both guard against a second card.
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [addedHere, setAddedHere] = useState(false);
  const [showFurigana, setShowFurigana] = useState<boolean>(
    () => typeof window !== "undefined" && localStorage.getItem("grammarMapFurigana") === "1"
  );

  // Cancelled flags: switching focused nodes while a slow request is in
  // flight must not let the stale response overwrite the current title's data
  useEffect(() => {
    if (!title || !idToken) return;
    let cancelled = false;
    setLoading(true);
    makeAuthenticatedRequest(
      "GET",
      `/f-api/v1/grammar-graph/node/${encodeURIComponent(title)}${""}`,
      idToken
    )
      .then((data: any) => { if (!cancelled) setDetail(data); })
      .catch((err: any) => console.error("Failed to fetch grammar detail:", err))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [title, idToken, lang]);

  useEffect(() => setAddedHere(false), [title]);

  const toggleFurigana = useCallback(() => {
    setShowFurigana((v) => {
      const next = !v;
      try { localStorage.setItem("grammarMapFurigana", next ? "1" : "0"); } catch {}
      return next;
    });
  }, []);

  const exampleTexts: string[] = (detail?.examples ?? []).map((ex: any) => ex.jp || "");
  const furiganaMap = useFurigana(exampleTexts, showFurigana);

  // In the deck: a card (s 1, 3-5; s 2 is quiz practice without one), or a
  // rated difficulty, which only a card carries.
  const inDeck =
    addedHere ||
    (!!srsPoint && srsPoint.s >= 1 && srsPoint.s !== 2) ||
    (!!detail?.difficulty && detail.difficulty !== "unknown");

  // Missing card: add it add-only (the server never inserts a second card for
  // a point already in any set of the level), then rate it. Existing card:
  // rate it. "Unknown" only ever adds - rating it would move the schedule.
  const handleDifficultyChange = async (newDiff: string) => {
    if (!idToken || !detail?.pTag || savingRef.current) return;
    if (inDeck && newDiff === "unknown") return;
    const target = { title: detail.title, p_tag: detail.pTag };
    savingRef.current = true;
    setSaving(true);
    try {
      if (!inDeck) {
        if (!(await addGrammarToReview(target))) return;
        setAddedHere(true);
      }
      if (newDiff !== "unknown" && !(await rateGrammarSrs(idToken, target, RATING_RATIO[newDiff]))) return;
      setDetail((prev: any) => prev ? { ...prev, difficulty: newDiff } : prev);
      onDifficultyChange?.(title, newDiff);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Lesson slugs spell "/" as "-" in every language (the Japanese point page
  // resolves such a slug back to its "/" title).
  const lessonHref: string | null = `/japanese/grammarpoint/${encodeURIComponent(title.replace(/\//g, "-"))}`;

  return (
    <div className="w-full lg:w-[380px] bg-white dark:bg-[#3b4252] border-l border-gray-200 dark:border-[#4c566a] overflow-y-auto shadow-lg">
      {/* Header */}
      <div className="sticky top-0 bg-white dark:bg-[#3b4252] border-b border-gray-200 dark:border-[#4c566a] px-4 py-3 flex items-center justify-between z-10">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] truncate">
          Grammar Detail
        </h3>
        <button
          onClick={onClose}
          aria-label="Close detail panel"
          className="p-1 rounded-md hover:bg-gray-100 dark:hover:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1]"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {loading ? (
        <div className="p-4 text-center text-gray-500 dark:text-[#81a1c1]">Loading...</div>
      ) : !detail ? (
        <div className="p-4 text-center text-gray-500 dark:text-[#81a1c1]">Not found</div>
      ) : (
        <div className="p-4 space-y-4">
          {/* Title + badges */}
          <div>
            <div className="text-lg font-bold text-gray-900 dark:text-[#eceff4]">
              {detail.title}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              {detail.jlptLevel && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-[#5e81ac]/20 text-[#5e81ac] dark:bg-[#5e81ac]/40 dark:text-[#88c0d0]">
                  {`JLPT ${detail.jlptLevel}`}
                </span>
              )}
              {srsPoint && srsPoint.s >= 3 && (
                <span
                  title="From your SRS flashcard reviews"
                  className={`text-xs font-medium px-2 py-0.5 rounded-md ${LEX_STATE_META[Math.min(5, srsPoint.s) as LexState].chip}`}
                >
                  {LEX_STATE_META[Math.min(5, srsPoint.s) as LexState].label}{srsPoint.due ? " · due now" : ""}
                </span>
              )}
              {srsPoint?.leech && (
                <span title="You keep missing this one in reviews" className={`text-xs ${LEECH_TEXT}`}>
                  Leech
                </span>
              )}
              {lessonHref && (
                <a
                  href={lessonHref}
                  className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] hover:underline"
                >
                  Full lesson →
                </a>
              )}
            </div>
          </div>

          {/* Short explanation */}
          {detail.shortExplanation && (
            <div>
              <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wider mb-1">Meaning</h4>
              <p className="text-sm text-gray-700 dark:text-[#d8dee9]">{detail.shortExplanation}</p>
            </div>
          )}

          {/* Formation */}
          {detail.formation && (
            <div>
              <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wider mb-1">Formation</h4>
              <div className="text-sm text-gray-700 dark:text-[#d8dee9] bg-gray-50 dark:bg-[#2e3440] rounded-lg p-3 font-mono">
                {detail.formation}
              </div>
            </div>
          )}

          {/* Long explanation */}
          {detail.longExplanation && (
            <div>
              <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wider mb-1">Explanation</h4>
              {(
                <p className="text-sm text-gray-700 dark:text-[#d8dee9] leading-relaxed whitespace-pre-line">
                  {detail.longExplanation}
                </p>
              )}
            </div>
          )}

          {/* Examples */}
          {detail.examples && detail.examples.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wider">Examples</h4>
                {<button
                  onClick={toggleFurigana}
                  aria-pressed={showFurigana}
                  className={`text-[10px] font-medium px-2 py-0.5 rounded-full border transition-colors ${
                    showFurigana
                      ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                      : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                  }`}
                >
                  ふりがな
                </button>}
              </div>
              <div className="space-y-3">
                {detail.examples.map((ex: any, i: number) => {
                  const text: string = ex.jp || ex.kr || ex.cn || "";
                  const ruby = showFurigana ? furiganaMap[text] : undefined;
                  return (
                    <div key={i} className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-3 border border-gray-100 dark:border-[#4c566a]">
                      <div className="flex items-start justify-between gap-2">
                        {/* leading-[1.7] reserves ruby height so async furigana doesn't shift layout */}
                        <div className="text-sm font-medium leading-[1.7] text-gray-900 dark:text-[#eceff4]" lang={"ja"}>
                          {ruby && ruby !== text ? parse(sanitizeFurigana(ruby)) : text}
                        </div>
                        {ex.grammar_audio && <AudioIconButton src={ex.grammar_audio} label="Play example audio" />}
                      </div>
                      {ex.romaji && (
                        <div className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5 italic">{ex.romaji}</div>
                      )}
                      <div className="text-xs text-gray-600 dark:text-[#d8dee9] mt-1">{ex.en}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* In your content - one quiet caption, hits on tap (Japanese patterns only) */}
          {<GrammarEncounters title={title} />}

          {/* Difficulty selector */}
          <div>
            <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wider mb-2">Difficulty</h4>
            <div className="flex gap-2">
              {["unknown", "hard", "medium", "easy"].map((diff) => (
                <button
                  key={diff}
                  onClick={() => handleDifficultyChange(diff)}
                  disabled={saving || (diff === "unknown" && inDeck && detail.difficulty !== "unknown")}
                  title={diff === "unknown" && inDeck ? "Already in your reviews" : undefined}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                    detail.difficulty === diff
                      ? `${DIFFICULTY_COLORS[diff]} border-current ring-1 ring-current/30`
                      : "bg-gray-50 dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#4c566a]"
                  }`}
                >
                  {diff.charAt(0).toUpperCase() + diff.slice(1)}
                </button>
              ))}
            </div>
          </div>

          {/* Related grammar (including cross-level) */}
          {relatedGrammar && relatedGrammar.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wider mb-2">
                Related Grammar ({relatedGrammar.length})
              </h4>
              <div className="space-y-1.5">
                {relatedGrammar.map((rel) => (
                  <button
                    key={rel.id}
                    onClick={() => onRelatedClick?.(rel.id, rel.jlptLevel)}
                    className="w-full text-left flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-gray-100 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors group"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate group-hover:text-[#5e81ac] dark:group-hover:text-[#88c0d0]">
                        {rel.jpPattern || rel.title}
                      </div>
                      <div className="text-[10px] text-gray-500 dark:text-[#81a1c1]">
                        {rel.relationType === "same_function" ? "Same function" : "Same formation"}
                      </div>
                    </div>
                    {rel.jlptLevel && (
                      <span className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-[#5e81ac]/15 text-[#5e81ac] dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]">
                        {rel.jlptLevel}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

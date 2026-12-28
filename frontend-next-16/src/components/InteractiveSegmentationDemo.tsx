"use client";

import { useState, useCallback, useEffect, useRef } from "react";

/* ─── Types ─── */

interface TokenMeaning {
  gloss: string;
  pos: string;
}

interface DemoToken {
  text: string;
  reading: string;
  romaji: string;
  meanings: TokenMeaning[];
}

interface WordTracking {
  status: "known" | "seen" | "unknown";
}

type Language = "ja";

/* ─── Constants ─── */

const STORAGE_KEY = "hanabira-demo-vocab";

const PASTEL = [
  "bg-slate-50 border-slate-200/60",
  "bg-sky-50 border-sky-200/60",
  "bg-violet-50 border-violet-200/60",
  "bg-amber-50 border-amber-200/60",
  "bg-teal-50 border-teal-200/60",
  "bg-rose-50 border-rose-200/60",
  "bg-indigo-50 border-indigo-200/60",
  "bg-cyan-50 border-cyan-200/60",
];

const STATUS_CFG = {
  known: { label: "Known", btn: "bg-emerald-500 hover:bg-emerald-600", light: "bg-emerald-50 border-emerald-300/70", dot: "bg-emerald-400" },
  seen: { label: "Seen", btn: "bg-amber-500 hover:bg-amber-600", light: "bg-amber-50 border-amber-300/70", dot: "bg-amber-400" },
  unknown: { label: "Unknown", btn: "bg-rose-500 hover:bg-rose-600", light: "bg-rose-50 border-rose-300/70", dot: "bg-rose-400" },
} as const;

const JA_EXAMPLES = ["今日は天気がいいですね", "日本語を勉強しています", "東京は美しい都市です"];

/* ─── localStorage helpers ─── */

function loadVocab(): Record<string, WordTracking> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveVocab(v: Record<string, WordTracking>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(v));
}

/* ─── Ichiran response parser ─── */

function parseIchiran(data: any[]): DemoToken[] {
  const tokens: DemoToken[] = [];
  for (const seg of data) {
    if (typeof seg === "string") continue;
    // seg = [[wordList, score], ...] - take first (best) interpretation
    const [wordList] = seg[0];
    for (const entry of wordList) {
      const [romaji, info] = entry;
      const meanings: TokenMeaning[] = [];

      if (info.compound && info.components) {
        // Compound word - gather meanings from components
        for (const c of info.components) {
          if (c.gloss) {
            for (const g of c.gloss) {
              meanings.push({ gloss: g.gloss, pos: g.pos || "" });
            }
          }
        }
      } else if (info.gloss) {
        for (const g of info.gloss) {
          meanings.push({ gloss: g.gloss, pos: g.pos || "" });
        }
      }
      // Conjugated forms without direct gloss - pull from conj
      if (meanings.length === 0 && info.conj) {
        for (const c of info.conj) {
          if (c.gloss) {
            for (const g of c.gloss) {
              meanings.push({ gloss: g.gloss, pos: g.pos || "" });
            }
          }
        }
      }

      tokens.push({
        text: info.text,
        reading: info.kana || "",
        romaji,
        meanings,
      });
    }
  }
  return tokens;
}

/* ─── Main component ─── */

export default function InteractiveSegmentationDemo() {
  const lang: Language = "ja";
  const [input, setInput] = useState("");
  const [tokens, setTokens] = useState<DemoToken[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vocab, setVocab] = useState<Record<string, WordTracking>>({});
  const [selected, setSelected] = useState<number | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  // Load vocab from localStorage on mount
  useEffect(() => {
    setVocab(loadVocab());
  }, []);

  // Click outside detail panel to close
  useEffect(() => {
    if (selected === null) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as Element;
      if (
        detailRef.current &&
        !detailRef.current.contains(target) &&
        !target?.closest?.("[data-token-chip]")
      ) {
        setSelected(null);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [selected]);

  const examples = JA_EXAMPLES;

  const parse = useCallback(async (text: string, language: Language) => {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    setTokens([]);
    setSelected(null);

    try {
      void language;
      const r = await fetch("/i-api/v1/ichiran", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, format: "full" }),
      });
      if (!r.ok) throw new Error(`API error ${r.status}`);
      const d = await r.json();
      setTokens(parseIchiran(d.data));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Parse failed");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    parse(input, lang);
  };

  const handleExample = (ex: string) => {
    setInput(ex);
    parse(ex, lang);
  };

  const trackWord = (word: string, status: "known" | "seen" | "unknown") => {
    const next = { ...vocab, [word]: { status } };
    setVocab(next);
    saveVocab(next);
  };

  const untrackWord = (word: string) => {
    const next = { ...vocab };
    delete next[word];
    setVocab(next);
    saveVocab(next);
  };

  const getTokenStyle = (token: DemoToken, idx: number) => {
    const tracked = vocab[token.text];
    if (tracked) return STATUS_CFG[tracked.status].light + " border";
    return PASTEL[idx % PASTEL.length] + " border";
  };

  const selectedToken = selected !== null ? tokens[selected] : null;
  const trackedInfo = selectedToken ? vocab[selectedToken.text] : undefined;
  const trackedCount = Object.keys(vocab).length;

  return (
    <div className="w-full max-w-2xl mx-auto">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3 sm:pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-0 mb-3 sm:mb-4">
            {/* The hero wrapper already says "Try it right now"; this names what
                the card does instead of repeating the invitation. */}
            <h3 className="text-sm sm:text-base font-semibold text-gray-800">
              Any sentence, word by word
            </h3>
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type Japanese text here..."
                className="block w-full px-4 py-2.5 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 text-gray-900 placeholder-gray-400 transition-all"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !input.trim()}
              suppressHydrationWarning
              className="px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {loading ? (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                "Parse"
              )}
            </button>
          </form>

          {/* Examples */}
          <div className="flex flex-wrap gap-1.5 sm:gap-2 mt-2.5 sm:mt-3">
            <span className="text-xs text-gray-400">Try:</span>
            {examples.map((ex) => (
              <button
                key={ex}
                onClick={() => handleExample(ex)}
                className="text-xs px-2.5 py-1 bg-gray-50 text-gray-600 rounded-md border border-gray-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition-all"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>

        {/* Results */}
        {(tokens.length > 0 || error) && (
          <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-3 border-t border-gray-100">
            {error && <p className="text-sm text-red-500 mb-2">{error}</p>}

            {/* Token chips */}
            {tokens.length > 0 && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {tokens.map((token, idx) => {
                    const isSelected = selected === idx;
                    return (
                      <button
                        key={idx}
                        data-token-chip
                        onClick={() => setSelected(isSelected ? null : idx)}
                        className={`group relative inline-flex flex-col items-center px-2 py-1.5 rounded-md border text-sm cursor-pointer transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md ${getTokenStyle(token, idx)} ${
                          isSelected ? "ring-2 ring-indigo-400/50 ring-offset-1 shadow-sm" : "shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                        }`}
                      >
                        {/* Status dot */}
                        {vocab[token.text] && (
                          <span
                            className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-white ${
                              STATUS_CFG[vocab[token.text].status].dot
                            }`}
                          />
                        )}
                        {/* Reading */}
                        {token.reading && (
                          <span className="text-[9px] leading-none text-gray-400/80 mb-0.5 font-light">
                            {token.reading}
                          </span>
                        )}
                        {/* Word */}
                        <span className="font-medium text-sm leading-tight text-gray-800">
                          {token.text}
                        </span>
                        {/* First meaning preview */}
                        {token.meanings[0]?.gloss ? (
                          <span className="text-[9px] leading-none text-gray-400 mt-0.5 max-w-[100px] truncate">
                            {token.meanings[0].gloss.split(";")[0].trim()}
                          </span>
                        ) : token.meanings[0]?.pos ? (
                          <span className="text-[9px] leading-none text-gray-300 mt-0.5 italic">
                            {token.meanings[0].pos.replace(/[\[\]]/g, "")}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {/* Hint when no token selected */}
                {selected === null && (
                  <p className="text-[11px] text-gray-400 mt-2.5 text-center">
                    Click a word to see details and track vocabulary
                  </p>
                )}

                {/* Detail panel */}
                {selectedToken && (
                  <div
                    ref={detailRef}
                    className="mt-2.5 bg-gradient-to-b from-gray-50 to-white rounded-lg border border-gray-200/80 p-3 sm:p-3.5 shadow-sm"
                  >
                    {/* Header row */}
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xl font-bold text-gray-900">
                          {selectedToken.text}
                        </span>
                        {selectedToken.reading && (
                          <span className="text-xs text-gray-500">
                            {selectedToken.reading}
                          </span>
                        )}
                        {selectedToken.romaji && (
                          <span className="text-[11px] text-gray-400 italic">
                            {selectedToken.romaji}
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => setSelected(null)}
                        className="text-gray-300 hover:text-gray-500 p-0.5 -mt-0.5 -mr-0.5 transition-colors"
                        aria-label="Close details"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>

                    {/* Meanings */}
                    {selectedToken.meanings.length > 0 && selectedToken.meanings[0].gloss && (
                      <div className="mb-2.5 space-y-0.5">
                        {selectedToken.meanings.slice(0, 3).map((m, i) => (
                          <div key={i} className="flex items-start gap-1.5 text-xs">
                            <span className="text-gray-300 mt-px">•</span>
                            <span className="text-gray-600 leading-relaxed">{m.gloss}</span>
                            {m.pos && (
                              <span className="text-[9px] text-gray-400/80 bg-gray-100/80 px-1 py-0.5 rounded font-mono whitespace-nowrap shrink-0">
                                {m.pos.replace(/[\[\]]/g, "")}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Tracking controls */}
                    <div className="flex items-center gap-1.5 flex-wrap pt-2.5 border-t border-gray-100">
                      <span className="text-[10px] text-gray-400 mr-0.5">Track:</span>
                      {(["known", "seen", "unknown"] as const).map((s) => (
                        <button
                          key={s}
                          onClick={() => trackWord(selectedToken.text, s)}
                          className={`px-2.5 py-0.5 text-[11px] font-medium rounded-full transition-all ${
                            trackedInfo?.status === s
                              ? `${STATUS_CFG[s].btn} text-white shadow-sm`
                              : "bg-white border border-gray-200 text-gray-500 hover:border-gray-300 hover:text-gray-700"
                          }`}
                        >
                          {STATUS_CFG[s].label}
                        </button>
                      ))}
                      {trackedInfo && (
                        <button
                          onClick={() => untrackWord(selectedToken.text)}
                          className="ml-auto px-2 py-0.5 text-[10px] text-gray-400 hover:text-red-500 transition-colors"
                        >
                          Untrack
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Tracked count */}
                {trackedCount > 0 && (
                  <p className="text-[11px] text-gray-400 mt-2 text-center">
                    {trackedCount} word{trackedCount !== 1 ? "s" : ""} tracked
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

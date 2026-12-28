"use client";

import { useState, useEffect } from "react";
import { useUser } from "@/lib/localUser";
import { useToast } from "@/components/ui/ToastProvider";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { extractIchiranLemma } from "@/features/parser/ichiranLemma";
import { isStudyWorthy } from "@/features/parser/studyWorthy";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import {
  ClipboardIcon,
  TrashIcon,
  XMarkIcon,
  Bars3Icon,
  ArrowPathIcon,
  SpeakerWaveIcon,
} from "@heroicons/react/24/solid";
import { EyeIcon, EyeSlashIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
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
}

interface IchiranResponse {
  data: any[];
  format: string;
  text: string;
}

interface SentenceHistory {
  id: string;
  text: string;
  timestamp: number;
  response: IchiranResponse;
}

/** A card's dictionary form (行き → 行く, 満足してる → 満足), or null for
 *  grammar glue (は, です, しています) - glue gets no dot and no lookup. */
function lemmaOf(word: IchiranWord): string | null {
  const lemma = extractIchiranLemma(word) ?? word.text;
  return isStudyWorthy(lemma, "ja") ? lemma : null;
}

const lookedUp = new Set<string>();

/** A lookup is logged once per dictionary form per session - opening the
 *  same card again is not a new lookup. */
function logLookupOnce(lemma: string) {
  if (lookedUp.has(lemma)) return;
  lookedUp.add(lemma);
  vocabularyActivityLogger.logLookup(lemma, { lang: "ja" });
}

export default function IchiranPage() {
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<IchiranResponse | null>(null);
  const [history, setHistory] = useState<SentenceHistory[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [hoveredWordIndex, setHoveredWordIndex] = useState<number | null>(null);
  const [showReadings, setShowReadings] = useState(true);
  const { showToast } = useToast();

  const MAX_CHARS = 500;

  // Load history from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem("ichiranHistory");
      if (stored) {
        setHistory(JSON.parse(stored));
      }
    } catch (error) {
      console.error("Error loading history:", error);
    }
  }, []);

  // Check for sentence parameter in URL on mount and auto-analyze
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const querySentence = params.get("sentence");

      if (querySentence && querySentence.trim() !== '') {
        // Set the input text
        setInputText(querySentence);
        
        // Auto-analyze after a brief delay to ensure state updates
        setTimeout(() => {
          // Trigger analysis programmatically
          const analyzeFromURL = async () => {
            if (querySentence.length > MAX_CHARS) {
              showToast({
                type: "error",
                message: `Text exceeds ${MAX_CHARS} character limit`,
              });
              return;
            }

            setLoading(true);
            try {
              const res = await fetch("/i-api/v1/ichiran", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  text: querySentence,
                  format: "full",
                }),
              });

              if (!res.ok) {
                throw new Error(`API error: ${res.status}`);
              }

              const data: IchiranResponse = await res.json();
              setResponse(data);

              // Add to history (keep last 10)
              const newHistoryItem: SentenceHistory = {
                id: Date.now().toString(),
                text: querySentence,
                timestamp: Date.now(),
                response: data,
              };

              setHistory((prev) => [newHistoryItem, ...prev.slice(0, 9)]);

              showToast({
                type: "success",
                message: "Sentence analyzed automatically!",
              });
            } catch (error) {
              console.error("Analysis error:", error);
              showToast({
                type: "error",
                message: "Failed to analyze sentence from URL. Please try again.",
              });
            } finally {
              setLoading(false);
            }
          };

          analyzeFromURL();
        }, 100);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save history to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem("ichiranHistory", JSON.stringify(history));
    } catch (error) {
      console.error("Error saving history:", error);
    }
  }, [history]);

  const analyzeSentence = async () => {
    if (!inputText.trim()) {
      showToast({
        type: "error",
        message: "Please enter some text to analyze",
      });
      return;
    }

    if (inputText.length > MAX_CHARS) {
      showToast({
        type: "error",
        message: `Text exceeds ${MAX_CHARS} character limit`,
      });
      return;
    }


    setLoading(true);
    try {
      const res = await fetch("/i-api/v1/ichiran", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: inputText,
          format: "full",
        }),
      });

      if (!res.ok) {
        throw new Error(`API error: ${res.status}`);
      }

      const data: IchiranResponse = await res.json();
      setResponse(data);

      // Add to history (keep last 10)
      const newHistoryItem: SentenceHistory = {
        id: Date.now().toString(),
        text: inputText,
        timestamp: Date.now(),
        response: data,
      };

      setHistory((prev) => [newHistoryItem, ...prev.slice(0, 9)]);

      showToast({
        type: "success",
        message: "Sentence analyzed successfully!",
      });
    } catch (error) {
      console.error("Analysis error:", error);
      showToast({
        type: "error",
        message: "Failed to analyze sentence. Please try again.",
      });
    } finally {
      setLoading(false);
    }
  };

  const clearInput = () => {
    setInputText("");
    setResponse(null);
  };

  const loadFromHistory = (item: SentenceHistory) => {
    setInputText(item.text);
    setResponse(item.response);
    setIsSidebarOpen(false);
  };

  const deleteHistoryItem = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const clearAllHistory = () => {
    setHistory([]);
    showToast({
      type: "success",
      message: "History cleared",
    });
  };

  const copyToClipboard = (content: string, label: string) => {
    navigator.clipboard.writeText(content);
    showToast({
      type: "success",
      message: `${label} copied to clipboard`,
    });
  };

  const exportAsText = () => {
    if (!response) return;

    let output = `Sentence: ${response.text}\n\n`;
    output += "Word Breakdown:\n";
    output += "=".repeat(50) + "\n\n";

    const words = parseIchiranResponse(response);
    words.forEach((word, idx) => {
      output += `${idx + 1}. ${word.text}\n`;
      output += `   Reading: ${word.reading}\n`;
      output += `   Kana: ${word.kana}\n`;
      if (word.gloss && word.gloss.length > 0) {
        output += `   Meanings:\n`;
        word.gloss.forEach((g) => {
          output += `     • ${g.gloss} ${g.pos}\n`;
          if (g.info) output += `       (${g.info})\n`;
        });
      }
      output += "\n";
    });

    copyToClipboard(output, "Analysis");
  };

  // Parse nested Ichiran response structure
  const parseIchiranResponse = (data: IchiranResponse): IchiranWord[] => {
    const words: IchiranWord[] = [];

    if (!data.data || !Array.isArray(data.data)) return words;

    data.data.forEach((item) => {
      // Skip string items (punctuation, spaces, etc.)
      if (typeof item === "string") return;

      // Handle array items (word segments)
      if (Array.isArray(item) && item.length > 0) {
        // Structure: [[[[segments], score]], ...]
        const wordSegments = item[0];
        if (Array.isArray(wordSegments) && wordSegments.length > 0) {
          const segments = wordSegments[0];
          if (Array.isArray(segments)) {
            // Extract each word segment (avoid duplicates by checking structure)
            segments.forEach((segment) => {
              if (Array.isArray(segment) && segment.length >= 2) {
                const [, wordInfo] = segment;
                // Ensure we have a valid word object with required fields
                if (wordInfo && typeof wordInfo === "object" && 
                    "text" in wordInfo && "reading" in wordInfo && "kana" in wordInfo) {
                  words.push(wordInfo as IchiranWord);
                }
              }
            });
          }
        }
      }
    });

    return words;
  };

  const playWordAudio = (word: string) => {
    const audio = new Audio(`/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`);
    audio.play().catch(() => {
      showToast({
        type: "info",
        message: "No audio available",
        description: `Audio for ${word} is not available yet.`,
      });
    });
  };

  const posLegend: Array<{ label: string; sample: string }> = [
    { label: "Noun", sample: "n" },
    { label: "Verb", sample: "v" },
    { label: "Particle", sample: "prt" },
    { label: "Adjective", sample: "adj" },
    { label: "Adverb", sample: "adv" },
  ];

  const getPosColor = (pos: string): string => {
    const posLower = pos.toLowerCase();
    if (posLower.includes("prt") || posLower.includes("particle")) {
      return "bg-[#88c0d0] dark:bg-[#88c0d0]/80 text-white";
    }
    if (posLower.includes("adj")) {
      return "bg-[#b48ead] dark:bg-[#b48ead]/80 text-white";
    }
    if (posLower.includes("adv")) {
      return "bg-[#ebcb8b] dark:bg-[#ebcb8b]/80 text-gray-900";
    }
    if (
      posLower.includes("v") ||
      posLower.includes("verb") ||
      posLower.includes("aux-v")
    ) {
      return "bg-[#a3be8c] dark:bg-[#a3be8c]/80 text-white";
    }
    if (posLower.includes("n") || posLower.includes("noun")) {
      return "bg-[#81a1c1] dark:bg-[#81a1c1]/80 text-white";
    }
    return "bg-gray-400 dark:bg-gray-600 text-white";
  };


  const words = response ? parseIchiranResponse(response) : [];
  // Signed in: each card's state as a quiet dot, a lookup logged on first
  // open, and the word's dossier one tap away. Signed out: unchanged.
  useUser();
  const lemmas = words.map(lemmaOf);
  const states = useLexemeStates(
    lemmas.filter((l): l is string => l !== null),
    "ja",
    { flags: true }
  );
  const { open: openDossier } = useDossier();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Header */}
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg border-b border-gray-200 dark:border-[#4c566a]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
                Word Breakdown
              </h1>
              <p className="text-sm text-gray-600 dark:text-[#81a1c1] mt-1">
                Split any Japanese sentence into words with readings and meanings
              </p>
            </div>
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="lg:hidden inline-flex items-center px-3 py-2 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#d8dee9] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
              aria-label="Open history sidebar"
            >
              <Bars3Icon className="h-5 w-5 mr-2" />
              History
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Mobile sidebar backdrop */}
        {isSidebarOpen && (
          <div
            className="fixed inset-0 bg-black/40 dark:bg-black/60 z-30 lg:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        <div className="flex flex-col lg:flex-row gap-8">
          {/* Main Content - Left Side */}
          <div className="w-full lg:w-3/4 order-1">
            {/* Input Section */}
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden mb-8">
              <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
                <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                  Enter Japanese Text
                </h3>
              </div>
              <div className="px-4 py-5 sm:p-6">
                <div className="space-y-4">
                  <div>
                    <textarea
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !loading) {
                          e.preventDefault();
                          analyzeSentence();
                        }
                      }}
                      placeholder="Type or paste Japanese text here..."
                      rows={2}
                      maxLength={MAX_CHARS}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-[#4c566a] rounded-md shadow-sm focus:ring-[#88c0d0] focus:border-[#88c0d0] dark:focus:ring-[#88c0d0] dark:focus:border-[#88c0d0] bg-white dark:bg-[#2e3440] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] text-lg"
                    />
                    <div className="mt-2 flex items-center justify-between">
                      <span
                        className={`text-sm ${
                          inputText.length > MAX_CHARS * 0.9
                            ? "text-red-600 dark:text-[#bf616a] font-medium"
                            : "text-gray-500 dark:text-[#81a1c1]"
                        }`}
                      >
                        {inputText.length} / {MAX_CHARS} characters
                      </span>
                      <span className="hidden sm:inline text-xs text-gray-400 dark:text-[#81a1c1]">
                        Ctrl+Enter to analyze
                      </span>
                    </div>
                  </div>

                  {/* Example Sentences */}
                  <div>
                    <p className="text-xs font-medium text-gray-700 dark:text-[#d8dee9] mb-2">
                      Try these examples:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        "こんにちは",
                        "今日は良い天気ですね。",
                        "私は日本語を勉強しています。",
                        "私は雨の日曜日の午後にドゥームメタルを聴くのが好きです。",
                        "若い人たちは、日本でのお給料に満足してるんでしょうか？"
                      ].map((example, idx) => (
                        <button
                          key={idx}
                          onClick={() => setInputText(example)}
                          className="px-3 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] hover:border-[#88c0d0] dark:hover:border-[#88c0d0] transition-colors"
                        >
                          {example.length > 30 ? example.substring(0, 30) + "..." : example}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <button
                      onClick={analyzeSentence}
                      disabled={loading || !inputText.trim()}
                      className="flex-1 inline-flex justify-center items-center px-6 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-[#5e81ac] dark:bg-[#5e81ac] hover:bg-[#81a1c1] dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#88c0d0] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {loading ? (
                        <>
                          <ArrowPathIcon className="animate-spin h-5 w-5 mr-2" />
                          Analyzing...
                        </>
                      ) : (
                        "Analyze Sentence"
                      )}
                    </button>
                    <button
                      onClick={clearInput}
                      disabled={!inputText.trim() && !response}
                      className="px-6 py-3 border border-gray-300 dark:border-[#4c566a] text-base font-medium rounded-md text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#88c0d0] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Results Section */}
            {response && words.length > 0 && (
              <div className="space-y-4">
                {/* Original Sentence Display */}
                <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden p-6">
                  <div className="flex justify-between items-center mb-4">
                    <div>
                      <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                        Analysis Results
                      </h3>
                      <p className="text-sm text-gray-600 dark:text-[#81a1c1] mt-1">
                        {words.length} word{words.length !== 1 ? "s" : ""} identified
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 justify-end">
                      <button
                        onClick={() => setShowReadings((v) => !v)}
                        aria-pressed={showReadings}
                        title={showReadings ? "Hide readings" : "Show readings"}
                        className={`inline-flex items-center px-3 py-2 border text-sm font-medium rounded-md transition-colors ${
                          showReadings
                            ? "border-[#88c0d0] dark:border-[#88c0d0] bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]"
                            : "border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                        }`}
                      >
                        {showReadings ? (
                          <EyeIcon className="h-4 w-4 mr-2" />
                        ) : (
                          <EyeSlashIcon className="h-4 w-4 mr-2" />
                        )}
                        Readings
                      </button>
                      <button
                        onClick={() =>
                          copyToClipboard(
                            JSON.stringify(response, null, 2),
                            "JSON response"
                          )
                        }
                        className="hidden sm:inline-flex items-center px-3 py-2 border border-gray-300 dark:border-[#4c566a] text-sm font-medium rounded-md text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                      >
                        <ClipboardIcon className="h-4 w-4 mr-2" />
                        Copy JSON
                      </button>
                      <button
                        onClick={exportAsText}
                        className="inline-flex items-center px-3 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-[#5e81ac] hover:bg-[#81a1c1] transition-colors"
                      >
                        Export Text
                      </button>
                    </div>
                  </div>
                  <div className="p-4 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-200 dark:border-[#4c566a]">
                    <div className="text-2xl text-gray-900 dark:text-[#eceff4] font-medium text-center leading-relaxed">
                      {response.data.map((item, itemIdx) => {
                        if (typeof item === "string") {
                          // Render punctuation/spacing directly
                          return <span key={`punct-${itemIdx}`}>{item}</span>;
                        }
                        if (Array.isArray(item) && item.length > 0) {
                          const wordSegments = item[0];
                          if (Array.isArray(wordSegments) && wordSegments.length > 0) {
                            const segments = wordSegments[0];
                            if (Array.isArray(segments)) {
                              return segments.map((segment, segIdx) => {
                                if (Array.isArray(segment) && segment.length >= 2) {
                                  const [, wordInfo] = segment;
                                  if (wordInfo && typeof wordInfo === "object" && "text" in wordInfo) {
                                    const word = wordInfo as IchiranWord;
                                    // Find the index in our parsed words array for syncing
                                    const wordIndex = words.findIndex(w => 
                                      w.text === word.text && w.seq === word.seq
                                    );
                                    const hasReading =
                                      showReadings && word.kana && word.kana !== word.text;
                                    const lemma = wordIndex >= 0 ? lemmas[wordIndex] : null;
                                    return (
                                      <span
                                        key={`word-${itemIdx}-${segIdx}`}
                                        onMouseEnter={() => wordIndex >= 0 && setHoveredWordIndex(wordIndex)}
                                        onMouseLeave={() => setHoveredWordIndex(null)}
                                        onClick={() => {
                                          if (wordIndex >= 0) {
                                            const element = document.getElementById(`word-card-${wordIndex}`);
                                            element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                          }
                                        }}
                                        className={`cursor-pointer transition-all inline-block px-1 rounded ${
                                          hoveredWordIndex === wordIndex
                                            ? "bg-[#88c0d0] dark:bg-[#88c0d0] text-white scale-105"
                                            : "hover:bg-[#88c0d0]/20 dark:hover:bg-[#88c0d0]/20"
                                        }`}
                                      >
                                        {hasReading ? (
                                          <ruby>
                                            {word.text}
                                            <rt className="text-[0.55em] opacity-70 select-none">
                                              {word.kana}
                                            </rt>
                                          </ruby>
                                        ) : (
                                          word.text
                                        )}
                                        <span className="flex h-1.5 justify-center" aria-hidden={lemma ? undefined : true}>
                                            {lemma && <WordStateDot word={lemma} lang="ja" state={states.get(lemma)} />}
                                          </span>
                                      </span>
                                    );
                                  }
                                }
                                return null;
                              });
                            }
                          }
                        }
                        return null;
                      })}
                    </div>
                  </div>
                  {/* POS color legend */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 justify-center">
                    <span className="text-xs text-gray-400 dark:text-[#81a1c1] mr-1">
                      Tap a word to jump to its card
                    </span>
                    {posLegend.map(({ label, sample }) => (
                      <span
                        key={label}
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ${getPosColor(sample)}`}
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Word Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {words.map((word, idx) => {
                    const lemma = lemmas[idx];
                    return (
                    <div
                      id={`word-card-${idx}`}
                      key={`word-${word.seq}-${idx}`}
                      onMouseEnter={() => setHoveredWordIndex(idx)}
                      onMouseLeave={() => setHoveredWordIndex(null)}
                      className={`bg-white dark:bg-[#3b4252] shadow-md dark:shadow-lg rounded-lg overflow-hidden border transition-all flex flex-col ${
                        hoveredWordIndex === idx
                          ? "border-[#88c0d0] dark:border-[#88c0d0] shadow-xl dark:shadow-2xl ring-2 ring-[#88c0d0] dark:ring-[#88c0d0] scale-105"
                          : "border-gray-200 dark:border-[#4c566a] hover:shadow-lg dark:hover:shadow-xl hover:border-[#88c0d0] dark:hover:border-[#88c0d0]"
                      }`}
                    >
                      {/* Word Header - Compact */}
                      <div className="px-4 py-3 bg-gradient-to-br from-gray-50 to-white dark:from-[#2e3440] dark:to-[#3b4252] border-b border-gray-200 dark:border-[#4c566a]">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-baseline gap-2 flex-wrap">
                              <span className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
                                {word.text}
                              </span>
                              {lemma && (
                                <WordStateDot word={lemma} lang="ja" state={states.get(lemma)} className="self-center" />
                              )}
                              <span className="text-sm text-gray-600 dark:text-[#81a1c1]">
                                {word.kana}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {lemma && (
                              <button
                                type="button"
                                onClick={() => openDossier(lemma, "ja")}
                                aria-label={`Word details: ${lemma}`}
                                title="Your history with this word"
                                className="p-1 rounded text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
                              >
                                <InformationCircleIcon className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              onClick={() => playWordAudio(word.text)}
                              aria-label={`Play audio for ${word.text}`}
                              className="p-1 rounded text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
                            >
                              <SpeakerWaveIcon className="h-4 w-4" />
                            </button>
                            {word.gloss && word.gloss.length > 0 && (
                              <span
                                className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap ${getPosColor(
                                  word.gloss[0].pos
                                )}`}
                              >
                                {word.gloss[0].pos}
                              </span>
                            )}
                          </div>
                        </div>
                        {word.gloss && word.gloss.length > 0 && (
                          <p className="text-sm text-gray-700 dark:text-[#d8dee9] line-clamp-2">
                            {word.gloss[0].gloss}
                          </p>
                        )}
                      </div>

                      {/* Word Details - Collapsible Accordion */}
                      <Accordion
                        type="single"
                        collapsible
                        onValueChange={(v) => {
                          if (v === "details" && lemma) logLookupOnce(lemma);
                        }}
                      >
                        <AccordionItem value="details" className="border-0">
                          <AccordionTrigger className="px-6 py-3 hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors text-sm text-gray-600 dark:text-[#81a1c1]">
                            All meanings &amp; conjugation
                          </AccordionTrigger>
                          <AccordionContent className="px-6 py-4 bg-gray-50 dark:bg-[#434c5e]">
                            <div className="space-y-4">
                              {/* All Meanings */}
                              {word.gloss && word.gloss.length > 0 && (
                                <div>
                                  <h4 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">
                                    All Meanings
                                  </h4>
                                  <ul className="space-y-2">
                                    {word.gloss.map((g, gIdx) => (
                                      <li
                                        key={gIdx}
                                        className="flex items-start gap-2"
                                      >
                                        <span className="text-gray-400 dark:text-[#81a1c1] mt-1">
                                          •
                                        </span>
                                        <div className="flex-1">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-gray-900 dark:text-[#eceff4]">
                                              {g.gloss}
                                            </span>
                                            <span
                                              className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${getPosColor(
                                                g.pos
                                              )}`}
                                            >
                                              {g.pos}
                                            </span>
                                          </div>
                                          {g.info && (
                                            <p className="text-sm text-gray-600 dark:text-[#81a1c1] italic mt-0.5">
                                              {g.info}
                                            </p>
                                          )}
                                          {g.field && (
                                            <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5">
                                              Field: {g.field}
                                            </p>
                                          )}
                                        </div>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {/* Conjugation Details */}
                              {word.conj && word.conj.length > 0 && (
                                <div>
                                  <h4 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">
                                    Conjugation
                                  </h4>
                                  <div className="space-y-3">
                                    {word.conj.map((conj, cIdx) => (
                                      <div
                                        key={cIdx}
                                        className="p-3 bg-white dark:bg-[#2e3440] rounded border border-gray-200 dark:border-[#4c566a]"
                                      >
                                        <div className="flex items-center gap-2 mb-2">
                                          <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                                            {conj.reading}
                                          </span>
                                          {conj.prop &&
                                            conj.prop.map((p, pIdx) => (
                                              <span
                                                key={pIdx}
                                                className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-[#d08770] dark:bg-[#d08770]/80 text-white"
                                              >
                                                {p.type}
                                              </span>
                                            ))}
                                        </div>
                                        {conj.gloss && conj.gloss.length > 0 && (
                                          <p className="text-sm text-gray-600 dark:text-[#81a1c1]">
                                            {conj.gloss[0].gloss}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Compound Word Breakdown */}
                              {word.components && word.components.length > 0 && (
                                <div>
                                  <h4 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">
                                    Compound Word Components
                                  </h4>
                                  <div className="space-y-2">
                                    {word.components.map((comp, compIdx) => (
                                      <div
                                        key={compIdx}
                                        className="p-3 bg-white dark:bg-[#2e3440] rounded border border-gray-200 dark:border-[#4c566a]"
                                      >
                                        <div className="flex items-center gap-2 mb-1">
                                          <span className="font-medium text-gray-900 dark:text-[#eceff4]">
                                            {comp.text}
                                          </span>
                                          <span className="text-gray-600 dark:text-[#81a1c1]">
                                            【{comp.reading}】
                                          </span>
                                        </div>
                                        {comp.gloss && comp.gloss.length > 0 && (
                                          <p className="text-sm text-gray-600 dark:text-[#81a1c1]">
                                            {comp.gloss[0].gloss}
                                          </p>
                                        )}
                                        {comp.suffix && (
                                          <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic mt-1">
                                            {comp.suffix}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* Additional Info */}
                              <div className="pt-3 border-t border-gray-200 dark:border-[#4c566a]">
                                <div className="grid grid-cols-2 gap-2 text-xs">
                                  <div>
                                    <span className="text-gray-500 dark:text-[#81a1c1]">
                                      Score:
                                    </span>{" "}
                                    <span className="text-gray-900 dark:text-[#eceff4]">
                                      {word.score}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-gray-500 dark:text-[#81a1c1]">
                                      Sequence:
                                    </span>{" "}
                                    <span className="text-gray-900 dark:text-[#eceff4]">
                                      {word.seq}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Empty State */}
            {!response && !loading && (
              <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
                <div className="px-4 py-12 text-center">
                  <svg
                    className="mx-auto h-12 w-12 text-gray-400 dark:text-[#81a1c1]"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                  <h3 className="mt-2 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                    No analysis yet
                  </h3>
                  <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                    Enter Japanese text above and click &quot;Analyze Sentence&quot; to
                    get started.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* History Sidebar - Right Side */}
          <div className="w-full lg:w-1/4 order-2">
            <div
              className={`bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden ${
                isSidebarOpen
                  ? "fixed inset-y-0 right-0 z-40 w-80 overflow-y-auto lg:static lg:sticky lg:top-8 lg:w-auto"
                  : "hidden lg:block lg:sticky lg:top-8"
              }`}
            >
              <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] relative">
                <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                  Recent Analyses
                </h3>
                <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-1">
                  Last {history.length} sentences
                </p>
                {isSidebarOpen && (
                  <button
                    onClick={() => setIsSidebarOpen(false)}
                    className="lg:hidden absolute top-4 right-4 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                    aria-label="Close history sidebar"
                  >
                    <XMarkIcon className="h-5 w-5" />
                  </button>
                )}
              </div>

              <div className="max-h-[calc(100vh-200px)] overflow-y-auto">
                {history.length === 0 ? (
                  <div className="px-4 py-8 text-center text-gray-500 dark:text-[#81a1c1] text-sm">
                    No analysis history yet. Analyze a sentence to get started!
                  </div>
                ) : (
                  <ul className="divide-y divide-gray-200 dark:divide-[#4c566a]">
                    {history.map((item) => (
                      <li key={item.id} className="hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors">
                        <div className="px-4 py-3">
                          <button
                            onClick={() => loadFromHistory(item)}
                            className="w-full text-left mb-2"
                          >
                            <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate">
                              {item.text.length > 30
                                ? item.text.substring(0, 30) + "..."
                                : item.text}
                            </p>
                            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                              {new Date(item.timestamp).toLocaleDateString()} at{" "}
                              {new Date(item.timestamp).toLocaleTimeString()}
                            </p>
                          </button>
                          <button
                            onClick={() => deleteHistoryItem(item.id)}
                            className="text-xs text-red-600 dark:text-[#bf616a] hover:text-red-800 dark:hover:text-[#d08770] flex items-center"
                          >
                            <TrashIcon className="h-3 w-3 mr-1" />
                            Delete
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {history.length > 0 && (
                <div className="px-4 py-3 bg-gray-50 dark:bg-[#2e3440] border-t border-gray-200 dark:border-[#4c566a]">
                  <button
                    onClick={clearAllHistory}
                    className="w-full text-sm text-red-600 dark:text-[#bf616a] hover:text-red-800 dark:hover:text-[#d08770] flex items-center justify-center"
                  >
                    <TrashIcon className="h-4 w-4 mr-1" />
                    Clear All History
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-[#3b4252] border-t border-gray-200 dark:border-[#4c566a] mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <p className="text-center text-sm text-gray-500 dark:text-[#81a1c1]">
            Powered by{" "}
            <a
              href="https://github.com/tshatrov/ichiran"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#5e81ac] dark:text-[#88c0d0] hover:text-[#81a1c1] dark:hover:text-[#5e81ac] underline transition-colors"
            >
              Ichiran
            </a>
            {" "}• Japanese Morphological Analysis • MIT License
          </p>
        </div>
      </footer>
    </div>
  );
}

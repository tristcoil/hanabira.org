"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import {
  BookOpenIcon,
  SpeakerWaveIcon,
  AcademicCapIcon,
  DocumentTextIcon,
  ArrowsRightLeftIcon,
  ChatBubbleLeftRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  HomeIcon,
  ListBulletIcon,
  ArrowsPointingOutIcon,
} from "@heroicons/react/24/outline";
import { useKnownKanji, stageName } from "@/features/coverage/useKnownKanji";
import { kanjiStage } from "@/features/coverage/knownKanji";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { TIER_META } from "@/features/knowledge/stateStyles";
import { historyParts, useLexemeProfile } from "@/components/knowledge/WordHistoryLine";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";

// Import shared types
import {
  VocabularyData,
  SynonymChild,
} from "./types";

interface VocabularyPageClientProps {
  data: VocabularyData;
}

// Play audio helper (browser speech - sentences have no clip)
const playAudio = (text: string) => {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ja-JP";
    utterance.rate = 0.8;
    window.speechSynthesis.speak(utterance);
  }
};

/** A word's vocabulary clip from d-api; browser speech when there is none. */
const playWordAudio = (word: string) => {
  const audio = new Audio(`/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`);
  audio.play().catch(() => playAudio(word));
};

/**
 * The learner's state for this word: a TIER_META chip and one muted
 * evidence line ("stage 3 · due tomorrow · met 14×"); one tap opens the
 * dossier. Signed-in only - a guest (and the server render) gets nothing,
 * so the public page markup stays as it was. Visiting the page counts as
 * one lookup of the word per session.
 */
function WordKnowledgeLine({ word }: { word: string }) {
  useUser();
  const { get } = useLexemeStates([word], "ja", { flags: true });
  const { profile } = useLexemeProfile(word, "ja");
  const { open } = useDossier();

  useEffect(() => {
    if (!word) return;
    const guard = `hb-lookup:ja:${word}`;
    try {
      if (window.sessionStorage.getItem(guard)) return;
      window.sessionStorage.setItem(guard, "1");
    } catch {
      /* storage blocked: log anyway */
    }
    vocabularyActivityLogger.logLookup(word, { lang: "ja" });
  }, [word]);

  const tier = get(word)?.tier;
  // The chip carries the state; the line carries the evidence behind it.
  const evidence = historyParts(profile, tier ?? null).slice(1).join(" · ");
  return (
    <div className="mt-3 min-h-[1.5rem]">
      {tier && (
        <button
          type="button"
          onClick={() => open(word, "ja")}
          title="Your history with this word"
          className="inline-flex max-w-full items-center gap-2 rounded-md text-left transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
        >
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${TIER_META[tier].chip}`}>
            {profile?.leech && (
              <span className="mr-1.5 inline-block w-1.5 h-1.5 rounded-full bg-red-400 dark:bg-[#bf616a]" aria-label="Leech" role="img" />
            )}
            {TIER_META[tier].label}
          </span>
          {evidence && (
            <span className="truncate text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0]">
              {evidence}
            </span>
          )}
        </button>
      )}
    </div>
  );
}

// JLPT level badge color
const getLevelColor = (level: string) => {
  const colors: Record<string, string> = {
    N5: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
    N4: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
    N3: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300",
    N2: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
    N1: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
  };
  return colors[level] || "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300";
};

// Word type badge color
const getWordTypeColor = (type: string) => {
  const colors: Record<string, string> = {
    Verb: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300",
    Adjective: "bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300",
    Noun: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300",
    Adverb: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
  };
  return colors[type] || "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300";
};

// Synonym tree component
const SynonymTree: React.FC<{ node: SynonymChild; depth?: number }> = ({
  node,
  depth = 0,
}) => {
  const [isExpanded, setIsExpanded] = useState(depth < 1);

  return (
    <div className={`${depth > 0 ? "ml-4 border-l-2 border-gray-200 dark:border-[#4c566a] pl-4" : ""}`}>
      <div
        className={`p-3 rounded-lg mb-2 ${
          depth === 0
            ? "bg-indigo-50 dark:bg-[#5e81ac]/20"
            : "bg-gray-50 dark:bg-[#3b4252]"
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {node.children && node.children.length > 0 && (
              <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0]"
              >
                {isExpanded ? (
                  <ChevronDownIcon className="w-4 h-4" />
                ) : (
                  <ChevronRightIcon className="w-4 h-4" />
                )}
              </button>
            )}
            <span className="font-medium text-lg dark:text-[#eceff4]">{node.word}</span>
            <span className="text-sm text-gray-500 dark:text-[#81a1c1]">
              ({node.readings?.join(", ")})
            </span>
          </div>
          <button
            onClick={() => playWordAudio(node.word)}
            className="p-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0]"
            aria-label={`Play audio for ${node.word}`}
          >
            <SpeakerWaveIcon className="w-4 h-4" />
          </button>
        </div>
        <p className="text-gray-700 dark:text-[#d8dee9] mt-1">{node.meaning}</p>
        {node.usage && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] mt-1 italic">{node.usage}</p>
        )}
        {node.example && (
          <p className="text-sm text-gray-600 dark:text-[#d8dee9] mt-2 border-l-2 border-indigo-300 dark:border-[#5e81ac] pl-2">
            {node.example}
          </p>
        )}
      </div>
      {isExpanded && node.children && node.children.length > 0 && (
        <div className="mt-2">
          {node.children.map((child, idx) => (
            <SynonymTree key={idx} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
};

// Flexible tree node type for conjugations and collocations
interface FlexibleTreeNode {
  word: string;
  meaning?: string;
  readings?: string[];
  usage?: string;
  example?: string;
  children?: FlexibleTreeNode[];
}

// Reusable tree component for conjugations and collocations
const TreeView: React.FC<{ node: FlexibleTreeNode; depth?: number }> = ({ node, depth = 0 }) => {
  const [isExpanded, setIsExpanded] = useState(depth < 1);
  const hasChildren = node.children && node.children.length > 0;

  return (
    <div className={`${depth > 0 ? 'ml-4 border-l-2 border-indigo-200 dark:border-[#5e81ac] pl-3' : ''}`}>
      <div
        className={`py-2 ${hasChildren ? 'cursor-pointer' : ''}`}
        onClick={() => hasChildren && setIsExpanded(!isExpanded)}
      >
        <div className="flex items-center gap-2">
          {hasChildren && (
            <span className="text-gray-400 dark:text-[#81a1c1]">
              {isExpanded ? (
                <ChevronDownIcon className="w-4 h-4" />
              ) : (
                <ChevronRightIcon className="w-4 h-4" />
              )}
            </span>
          )}
          <span className="font-medium text-gray-900 dark:text-[#eceff4]">{node.word}</span>
          {node.readings && node.readings.length > 0 && (
            <span className="text-sm text-gray-500 dark:text-[#81a1c1]">
              ({node.readings.join(', ')})
            </span>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              playWordAudio(node.word);
            }}
            className="text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0]"
            aria-label={`Play audio for ${node.word}`}
          >
            <SpeakerWaveIcon className="w-4 h-4" />
          </button>
        </div>
        {node.meaning && (
          <p className="text-sm text-gray-700 dark:text-[#d8dee9] ml-6">{node.meaning}</p>
        )}
        {node.usage && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] mt-1 ml-6 italic">{node.usage}</p>
        )}
        {node.example && (
          <p className="text-sm text-gray-600 dark:text-[#d8dee9] mt-2 ml-6 border-l-2 border-indigo-300 dark:border-[#5e81ac] pl-2">
            {node.example}
          </p>
        )}
      </div>
      {isExpanded && hasChildren && (
        <div className="mt-1">
          {node.children!.map((child, idx) => (
            <TreeView key={idx} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
};

export default function VocabularyPageClient({ data }: VocabularyPageClientProps) {
  // Unified portal kanji knowledge - badges the Kanji Breakdown cards.
  const knownKanji = useKnownKanji();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Breadcrumb */}
      <div className="bg-white dark:bg-[#3b4252] border-b border-gray-200 dark:border-[#4c566a]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <nav className="flex items-center space-x-2 text-sm">
            <Link
              href="/"
              className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0] flex items-center"
            >
              <HomeIcon className="w-4 h-4 mr-1" />
              Home
            </Link>
            <span className="text-gray-300 dark:text-[#4c566a]">/</span>
            <Link
              href="/japanese/vocabulary"
              className="text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0] flex items-center"
            >
              <ListBulletIcon className="w-4 h-4 mr-1" />
              Vocabulary
            </Link>
            <span className="text-gray-300 dark:text-[#4c566a]">/</span>
            <span className="text-gray-900 dark:text-[#eceff4] font-medium">{data.word}</span>
          </nav>
        </div>
      </div>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Hero Section */}
        <div className="bg-white dark:bg-[#3b4252] rounded-2xl shadow-lg dark:shadow-xl overflow-hidden mb-8">
          <div className="p-8 sm:p-12">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              {/* Word and Reading */}
              <div className="flex items-center gap-6">
                <h1 className="text-7xl sm:text-8xl font-bold text-gray-900 dark:text-[#eceff4]">
                  {data.word}
                </h1>
                <div>
                  <div className="text-2xl text-gray-600 dark:text-[#d8dee9] mb-2">{data.reading}</div>
                  <div className="flex flex-wrap gap-2">
                    <span className={`px-3 py-1 rounded-full text-sm font-medium ${getLevelColor(data.jlptLevel)}`}>
                      JLPT {data.jlptLevel}
                    </span>
                    <span className={`px-3 py-1 rounded-full text-sm font-medium ${getWordTypeColor(data.wordType)}`}>
                      {data.wordType}
                    </span>
                  </div>
                  <WordKnowledgeLine word={data.word} />
                </div>
              </div>
              
              {/* Audio Button */}
              <button
                onClick={() => playWordAudio(data.word)}
                className="flex items-center gap-2 px-6 py-3 bg-indigo-600 dark:bg-[#5e81ac] text-white rounded-xl hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors shadow-md"
              >
                <SpeakerWaveIcon className="w-6 h-6" />
                <span className="font-medium">Listen</span>
              </button>
            </div>

            {/* Meanings */}
            <div className="mt-8">
              <h2 className="text-lg font-semibold text-gray-700 dark:text-[#d8dee9] mb-3">Meanings</h2>
              <div className="flex flex-wrap gap-2">
                {(data.jmdict?.englishTranslations || [data.english]).map((meaning, idx) => (
                  <span
                    key={idx}
                    className="px-4 py-2 bg-gray-100 dark:bg-[#434c5e] text-gray-800 dark:text-[#eceff4] rounded-lg text-lg"
                  >
                    {meaning}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Content */}
          <div className="lg:col-span-2 space-y-8">
            {/* Kanji Breakdown */}
            {data.kanji && data.kanji.length > 0 && (
              <section className="bg-white dark:bg-[#3b4252] rounded-xl shadow-md dark:shadow-lg p-6">
                <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-4 flex items-center">
                  <AcademicCapIcon className="w-6 h-6 mr-2 text-indigo-600 dark:text-[#88c0d0]" />
                  Kanji Breakdown
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {data.kanji.map((kanji, idx) => (
                    <div
                      key={idx}
                      className="border border-gray-200 dark:border-[#4c566a] rounded-lg p-4 hover:shadow-md dark:hover:shadow-lg transition-shadow"
                    >
                      <div className="flex items-start gap-4">
                        <div className="flex flex-col items-center gap-1.5">
                          <Link
                            href={`/kanji/${encodeURIComponent(kanji.character)}`}
                            className="text-5xl font-bold text-indigo-600 dark:text-[#88c0d0] hover:underline decoration-dotted underline-offset-4"
                            title={`View kanji ${kanji.character}`}
                          >
                            {kanji.character}
                          </Link>
                          {knownKanji && (knownKanji.known.has(kanji.character) || knownKanji.learning.has(kanji.character)) && (
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                knownKanji.known.has(kanji.character)
                                  ? 'bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]'
                                  : 'bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-800 dark:text-[#ebcb8b]'
                              }`}
                              title="Your status portal-wide - flashcards and drawing practice"
                            >
                              {knownKanji.known.has(kanji.character)
                                ? `✓ ${kanjiStage(knownKanji, kanji.character) >= 5 ? stageName(kanjiStage(knownKanji, kanji.character)) : 'Known'}`
                                : kanjiStage(knownKanji, kanji.character) >= 1
                                  ? 'Apprentice'
                                  : 'Learning'}
                            </span>
                          )}
                        </div>
                        <div className="flex-1">
                          <div className="text-sm text-gray-500 dark:text-[#81a1c1] mb-1">
                            {kanji.strokeCount} strokes • Grade {kanji.grade} • JLPT N{kanji.jlptLevel}
                          </div>
                          <div className="text-gray-800 dark:text-[#d8dee9] font-medium mb-2">
                            {kanji.meanings?.slice(0, 3).join(", ")}
                          </div>
                          <div className="text-sm space-y-1">
                            {kanji.onReadings?.length > 0 && (
                              <div>
                                <span className="text-orange-600 dark:text-[#d08770] font-medium">On: </span>
                                <span className="text-gray-600 dark:text-[#d8dee9]">{kanji.onReadings.join(", ")}</span>
                              </div>
                            )}
                            {kanji.kunReadings?.length > 0 && (
                              <div>
                                <span className="text-green-600 dark:text-[#a3be8c] font-medium">Kun: </span>
                                <span className="text-gray-600 dark:text-[#d8dee9]">{kanji.kunReadings.join(", ")}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Example Sentences */}
            {data.sentences && data.sentences.length > 0 && (
              <section className="bg-white dark:bg-[#3b4252] rounded-xl shadow-md dark:shadow-lg p-6">
                <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-4 flex items-center">
                  <DocumentTextIcon className="w-6 h-6 mr-2 text-indigo-600 dark:text-[#88c0d0]" />
                  Example Sentences
                </h2>
                <div className="space-y-4">
                  {data.sentences.map((sentence, idx) => (
                    <div
                      key={idx}
                      className="border-l-4 border-indigo-400 dark:border-[#5e81ac] pl-4 py-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-lg text-gray-900 dark:text-[#eceff4] font-medium">
                          {sentence.japanese}
                        </div>
                        <button
                          onClick={() => playAudio(sentence.japanese)}
                          className="p-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] flex-shrink-0"
                          aria-label="Play sentence audio"
                        >
                          <SpeakerWaveIcon className="w-5 h-5" />
                        </button>
                      </div>
                      <div className="text-sm text-gray-500 dark:text-[#81a1c1] italic mt-1">
                        {sentence.romaji}
                      </div>
                      <div className="text-gray-700 dark:text-[#d8dee9] mt-1">{sentence.english}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Conjugation (for verbs) - Tree structure */}
            {data.conjugation && 'word' in data.conjugation && (
              <section className="bg-white dark:bg-[#3b4252] rounded-xl shadow-md dark:shadow-lg p-6">
                <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-4 flex items-center">
                  <ArrowsRightLeftIcon className="w-6 h-6 mr-2 text-indigo-600 dark:text-[#88c0d0]" />
                  Conjugations
                </h2>
                <TreeView node={data.conjugation} />
              </section>
            )}

            {/* Collocations - a flat list of phrases (hand-reviewed 2026-09-27;
                the entry itself is the root node, so only its children render) */}
            {(data.collocations?.children?.length ?? 0) > 0 && (
              <section className="bg-white dark:bg-[#3b4252] rounded-xl shadow-md dark:shadow-lg p-6">
                <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-4 flex items-center">
                  <ChatBubbleLeftRightIcon className="w-6 h-6 mr-2 text-indigo-600 dark:text-[#88c0d0]" />
                  Common Collocations
                </h2>
                {data.collocations!.children!.map((phrase, idx) => (
                  <TreeView key={idx} node={phrase} />
                ))}
              </section>
            )}
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1 space-y-8">
            {/* Related words - near-synonyms, each with a note on the
                difference. Flat list; the entry itself is the root node. */}
            {(data.synonyms?.children?.length ?? 0) > 0 && (
              <section className="bg-white dark:bg-[#3b4252] rounded-xl shadow-md dark:shadow-lg p-6">
                <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-4 flex items-center">
                  <BookOpenIcon className="w-6 h-6 mr-2 text-indigo-600 dark:text-[#88c0d0]" />
                  Related Words
                </h2>
                {data.synonyms!.children!.map((word, idx) => (
                  <SynonymTree key={idx} node={word} />
                ))}
              </section>
            )}

            {/* Opposites - true opposites only, so most words have none */}
            {(data.antonyms?.children?.length ?? 0) > 0 && (
              <section className="bg-white dark:bg-[#3b4252] rounded-xl shadow-md dark:shadow-lg p-6">
                <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] mb-4 flex items-center">
                  <ArrowsPointingOutIcon className="w-6 h-6 mr-2 text-rose-600 dark:text-[#bf616a]" />
                  Opposite Words
                </h2>
                {data.antonyms!.children!.map((word, idx) => (
                  <SynonymTree key={idx} node={word} />
                ))}
              </section>
            )}

            {/* Metadata */}
            <section className="bg-white dark:bg-[#3b4252] rounded-xl shadow-md dark:shadow-lg p-6">
              <h3 className="text-sm font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-3">
                Word Info
              </h3>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-gray-500 dark:text-[#81a1c1]">JLPT Level</dt>
                  <dd className="font-medium text-gray-900 dark:text-[#eceff4]">{data.jlptLevel}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500 dark:text-[#81a1c1]">Word Type</dt>
                  <dd className="font-medium text-gray-900 dark:text-[#eceff4]">{data.wordType}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500 dark:text-[#81a1c1]">Category</dt>
                  <dd className="font-medium text-gray-900 dark:text-[#eceff4]">{data.subTag}</dd>
                </div>
                {(data._meta?.reviewed || data._meta?.lastUpdated) && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500 dark:text-[#81a1c1]">Last Updated</dt>
                    <dd className="font-medium text-gray-900 dark:text-[#eceff4]">
                      {new Date(data._meta.reviewed || data._meta.lastUpdated).toLocaleDateString()}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-[#3b4252] border-t border-gray-200 dark:border-[#4c566a] mt-12">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <p className="text-center text-sm text-gray-500 dark:text-[#81a1c1]">
            © {new Date().getFullYear()} Hanabira - Japanese Learning Platform
          </p>
        </div>
      </footer>
    </div>
  );
}

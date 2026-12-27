import { Metadata } from "next";
import fs from "fs";
import path from "path";
import Link from "next/link";
import VocabIndexKnown from "./VocabIndexKnown";

// Metadata for SEO
export const metadata: Metadata = {
  title: "Japanese Vocabulary List | JLPT N5-N1 Words",
  description:
    "Comprehensive Japanese vocabulary list for JLPT N5 to N1. Learn Japanese words with meanings, example sentences, kanji breakdown, synonyms, and conjugations.",
  keywords: [
    "Japanese vocabulary",
    "JLPT vocabulary",
    "learn Japanese words",
    "Japanese word list",
    "JLPT N5 vocabulary",
    "JLPT N4 vocabulary",
    "JLPT N3 vocabulary",
    "JLPT N2 vocabulary",
    "JLPT N1 vocabulary",
  ],
  openGraph: {
    title: "Japanese Vocabulary List | Hanabira",
    description: "Learn Japanese vocabulary with meanings, examples, and detailed breakdowns.",
    type: "website",
  },
  alternates: {
    canonical: "/japanese/vocabulary",
  },
};

interface VocabIndexItem {
  word: string;
  reading: string;
  english: string;
  wordType: string;
  jlptLevel: string;
  hasLLMData: boolean;
}

// Get vocabulary index data
async function getVocabularyIndex(): Promise<VocabIndexItem[]> {
  const vocabDir = path.join(process.cwd(), "public", "data", "vocabulary");
  const indexPath = path.join(vocabDir, "index.json");

  try {
    if (fs.existsSync(indexPath)) {
      const data = fs.readFileSync(indexPath, "utf8");
      return JSON.parse(data);
    }
    return [];
  } catch (error) {
    console.error("Error reading vocabulary index:", error);
    return [];
  }
}

// JLPT level badge colors
const getLevelColor = (level: string) => {
  const colors: Record<string, string> = {
    N5: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 border-green-200 dark:border-green-800",
    N4: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 border-blue-200 dark:border-blue-800",
    N3: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300 border-purple-200 dark:border-purple-800",
    N2: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300 border-orange-200 dark:border-orange-800",
    N1: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 border-red-200 dark:border-red-800",
  };
  return colors[level] || "bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300";
};

// Word type colors
const getWordTypeColor = (type: string) => {
  const colors: Record<string, string> = {
    Verb: "text-indigo-600 dark:text-indigo-400",
    Adjective: "text-pink-600 dark:text-pink-400",
    Noun: "text-cyan-600 dark:text-cyan-400",
    Adverb: "text-yellow-600 dark:text-yellow-400",
  };
  return colors[type] || "text-gray-600 dark:text-gray-400";
};

export default async function VocabularyIndexPage() {
  const vocabulary = await getVocabularyIndex();

  // Group by JLPT level
  const groupedVocab = vocabulary.reduce((acc, word) => {
    const level = word.jlptLevel;
    if (!acc[level]) {
      acc[level] = [];
    }
    acc[level].push(word);
    return acc;
  }, {} as Record<string, VocabIndexItem[]>);

  // Sort levels
  const sortedLevels = Object.keys(groupedVocab).sort((a, b) => {
    const order = ["N5", "N4", "N3", "N2", "N1"];
    return order.indexOf(a) - order.indexOf(b);
  });

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* Header */}
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center">
            <h1 className="text-4xl font-bold text-gray-900 dark:text-[#eceff4] mb-4">
              Japanese Vocabulary
            </h1>
            <p className="text-lg text-gray-600 dark:text-[#d8dee9] max-w-2xl mx-auto">
              Master Japanese vocabulary with detailed word breakdowns, example sentences,
              kanji analysis, and comprehensive conjugation tables.
            </p>
            <div className="mt-6 flex justify-center gap-4 flex-wrap">
              <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-[#81a1c1]">
                <span className="font-semibold text-2xl text-indigo-600 dark:text-[#88c0d0]">
                  {vocabulary.length}
                </span>
                <span>Words Available</span>
              </div>
              <div className="w-px h-8 bg-gray-300 dark:bg-[#4c566a]" />
              <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-[#81a1c1]">
                <span className="font-semibold text-2xl text-green-600 dark:text-[#a3be8c]">
                  {vocabulary.filter((v) => v.hasLLMData).length}
                </span>
                <span>With Full Data</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* JLPT Level Quick Links */}
        <nav className="mb-8 flex flex-wrap justify-center gap-3">
          {sortedLevels.map((level) => (
            <a
              key={level}
              href={`#${level}`}
              className={`px-4 py-2 rounded-lg border font-medium transition-all hover:shadow-md ${getLevelColor(level)}`}
            >
              JLPT {level}
              <span className="ml-2 text-sm opacity-75">({groupedVocab[level].length})</span>
            </a>
          ))}
        </nav>

        {/* Vocabulary by Level */}
        {sortedLevels.map((level) => (
          <section key={level} id={level} className="mb-12 scroll-mt-8">
            <div className="flex items-center gap-4 mb-6">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
                JLPT {level}
              </h2>
              <span className={`px-3 py-1 rounded-full text-sm font-medium ${getLevelColor(level)}`}>
                {groupedVocab[level].length} words
              </span>
              <VocabIndexKnown words={groupedVocab[level].map((w) => w.word)} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {groupedVocab[level].map((word) => (
                <Link
                  key={word.word}
                  href={`/japanese/vocabulary/${encodeURIComponent(word.word)}`}
                  className="group bg-white dark:bg-[#3b4252] rounded-xl shadow-sm dark:shadow-md border border-gray-100 dark:border-[#4c566a] p-4 hover:shadow-lg dark:hover:shadow-xl hover:border-indigo-200 dark:hover:border-[#5e81ac] transition-all"
                >
                  <div className="flex items-start justify-between mb-2">
                    <span className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] group-hover:text-indigo-600 dark:group-hover:text-[#88c0d0] transition-colors">
                      {word.word}
                    </span>
                    {word.hasLLMData && (
                      <span className="text-xs bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 px-2 py-0.5 rounded-full">
                        Full
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-gray-500 dark:text-[#81a1c1] mb-2">
                    {word.reading}
                  </div>
                  <div className="text-gray-700 dark:text-[#d8dee9] text-sm line-clamp-2 mb-3">
                    {word.english}
                  </div>
                  <div className={`text-xs font-medium ${getWordTypeColor(word.wordType)}`}>
                    {word.wordType}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ))}

        {/* Empty State */}
        {vocabulary.length === 0 && (
          <div className="text-center py-16">
            <div className="text-6xl mb-4">📚</div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] mb-2">
              No Vocabulary Yet
            </h2>
            <p className="text-gray-600 dark:text-[#d8dee9]">
              Vocabulary data is being prepared. Check back soon!
            </p>
          </div>
        )}

        {/* SEO Content */}
        <section className="mt-16 bg-white dark:bg-[#3b4252] rounded-2xl shadow-md dark:shadow-lg p-8">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] mb-4">
            About Japanese Vocabulary Learning
          </h2>
          <div className="prose dark:prose-invert max-w-none text-gray-700 dark:text-[#d8dee9]">
            <p>
              Learning Japanese vocabulary is essential for achieving fluency in the language.
              Our comprehensive vocabulary database covers words from JLPT N5 (beginner) through
              N1 (advanced), giving you a structured path to expand your Japanese knowledge.
            </p>
            <h3 className="text-xl font-semibold mt-6 mb-3 text-gray-900 dark:text-[#eceff4]">
              What You&apos;ll Learn
            </h3>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong>Meanings &amp; Definitions:</strong> Clear English translations with
                multiple meanings where applicable.
              </li>
              <li>
                <strong>Kanji Breakdown:</strong> Understand the kanji components, their
                readings, and meanings.
              </li>
              <li>
                <strong>Example Sentences:</strong> See each word used in natural Japanese
                sentences with translations.
              </li>
              <li>
                <strong>Verb Conjugations:</strong> Complete conjugation tables for verbs
                in all forms.
              </li>
              <li>
                <strong>Related Words:</strong> Expand your vocabulary with synonyms and
                related expressions.
              </li>
              <li>
                <strong>Collocations:</strong> Learn common word combinations used by native
                speakers.
              </li>
            </ul>
            <h3 className="text-xl font-semibold mt-6 mb-3 text-gray-900 dark:text-[#eceff4]">
              JLPT Levels Explained
            </h3>
            <ul className="list-disc pl-6 space-y-2">
              <li><strong>N5:</strong> Basic vocabulary (~800 words) for beginners.</li>
              <li><strong>N4:</strong> Elementary vocabulary (~1,500 words) for basic conversation.</li>
              <li><strong>N3:</strong> Intermediate vocabulary (~3,000 words) for everyday use.</li>
              <li><strong>N2:</strong> Upper-intermediate vocabulary (~6,000 words) for business/academic contexts.</li>
              <li><strong>N1:</strong> Advanced vocabulary (~10,000 words) for native-level proficiency.</li>
            </ul>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-[#3b4252] border-t border-gray-200 dark:border-[#4c566a] mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <p className="text-center text-sm text-gray-500 dark:text-[#81a1c1]">
            © {new Date().getFullYear()} Hanabira - Japanese Learning Platform
          </p>
        </div>
      </footer>
    </div>
  );
}

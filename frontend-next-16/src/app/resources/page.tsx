import { Metadata } from "next";
import Link from "next/link";
import fs from "fs";
import path from "path";
import {
  AcademicCapIcon,
  ArrowDownTrayIcon,
  BookOpenIcon,
  ChatBubbleLeftRightIcon,
  DocumentTextIcon,
  LanguageIcon,
  MapIcon,
  PencilSquareIcon,
} from "@heroicons/react/24/outline";

export const metadata: Metadata = {
  title: "Free Japanese Study PDFs - Kanji Practice Sheets, JLPT Vocabulary Lists, Kana Chart",
  description:
    "Free printable Japanese PDFs: JLPT N5–N1 kanji writing practice sheets with stroke order, vocabulary lists with definitions and example sentences, kana chart, verb conjugation cheat sheet, and an A2 grammar poster. No signup, CC-licensed - teachers welcome.",
  keywords: [
    "JLPT kanji PDF",
    "kanji practice sheets PDF",
    "kanji writing practice",
    "JLPT N5 vocabulary list PDF",
    "JLPT vocabulary PDF",
    "hiragana katakana chart PDF",
    "Japanese verb conjugation chart PDF",
    "Japanese grammar poster",
    "free Japanese worksheets",
    "printable Japanese study materials",
  ],
  alternates: { canonical: "/resources" },
  openGraph: {
    title: "Free Japanese Study PDFs - Kanji, Vocabulary, Kana, Grammar",
    description:
      "Printable JLPT N5–N1 kanji practice sheets with stroke order, vocabulary lists, kana chart, verb conjugation cheat sheet, and a grammar wall poster. Free, no signup.",
    type: "website",
    siteName: "Hanabira",
  },
};

const PDF_DIR = path.join(process.cwd(), "public", "downloads", "pdf");

function fileSize(file: string): string {
  try {
    const mb = fs.statSync(path.join(PDF_DIR, file)).size / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(mb * 1024)} KB`;
  } catch {
    return "PDF";
  }
}

const kanjiSheets = [
  { level: "N5", count: 79, desc: "Beginner", file: "hanabira_jlpt_n5_kanji_writing.pdf", steps: true },
  { level: "N4", count: 166, desc: "Elementary", file: "hanabira_jlpt_n4_kanji_writing.pdf", steps: true },
  { level: "N3", count: 367, desc: "Intermediate", file: "hanabira_jlpt_n3_kanji_writing.pdf", steps: false },
  { level: "N2", count: 367, desc: "Upper-intermediate", file: "hanabira_jlpt_n2_kanji_writing.pdf", steps: false },
  { level: "N1", count: 1232, desc: "Advanced", file: "hanabira_jlpt_n1_kanji_writing.pdf", steps: false },
];

const vocabLists = [
  { level: "N5", count: 662, desc: "definitions + example sentences", file: "hanabira_jlpt_n5_vocabulary.pdf" },
  { level: "N4", count: 632, desc: "definitions + example sentences", file: "hanabira_jlpt_n4_vocabulary.pdf" },
  { level: "N3", count: 1797, desc: "definitions + example sentences", file: "hanabira_jlpt_n3_vocabulary.pdf" },
  { level: "N2", count: 1831, desc: "compact word list", file: "hanabira_jlpt_n2_vocabulary.pdf" },
  { level: "N1", count: 3463, desc: "compact word list", file: "hanabira_jlpt_n1_vocabulary.pdf" },
];

const cheatSheets = [
  {
    title: "Kana chart - hiragana & katakana",
    desc: "Every syllable on two pages: gojūon, dakuten, and combination kana with romaji. The classic first printout.",
    file: "hanabira_kana_chart.pdf",
    icon: LanguageIcon,
    interactive: { href: "/japanese/kana", label: "Interactive kana course" },
  },
  {
    title: "Verb conjugation cheat sheet",
    desc: "The three verb groups and all 13 core conjugations on one page, with て/た sound changes and the classic traps.",
    file: "hanabira_verb_conjugation_cheat_sheet.pdf",
    icon: DocumentTextIcon,
    interactive: { href: "/japanese/grammarlist", label: "Grammar lessons" },
  },
  {
    title: "The Japanese Survival Toolkit",
    desc: "18 repair phrases for when real Japan goes off-script - sold-out menus, surprise tickets, forms you can't finish. With furigana and romaji.",
    file: "hanabira_japanese_survival_toolkit.pdf",
    icon: ChatBubbleLeftRightIcon,
    interactive: { href: "/japanese/conversations", label: "Practice in twist conversations" },
  },
  {
    title: "The Japanese Grammar Landscape - A2 poster",
    desc: "All 806 grammar points from N5 to N1 in 34 semantic families, on one printable wall poster.",
    file: "hanabira_japanese_grammar_poster_a2.pdf",
    icon: MapIcon,
    interactive: { href: "/grammar-map", label: "Explore the grammar map" },
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Dataset",
  name: "Free Japanese Study PDFs (JLPT N5–N1)",
  description:
    "Printable kanji writing practice sheets with stroke order, JLPT vocabulary lists with definitions and examples, kana chart, verb conjugation cheat sheet, and grammar poster.",
  isAccessibleForFree: true,
  license: "https://creativecommons.org/licenses/by-sa/4.0/",
  creator: { "@type": "Organization", name: "Hanabira", url: "https://hanabira.org" },
  url: "https://hanabira.org/resources",
  distribution: [...kanjiSheets, ...vocabLists].map((d) => ({
    "@type": "DataDownload",
    encodingFormat: "application/pdf",
    contentUrl: `https://hanabira.org/downloads/pdf/${d.file}`,
  })),
};

function DownloadButton({ file }: { file: string }) {
  return (
    <a
      href={`/downloads/pdf/${file}`}
      download
      className="inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] transition-colors whitespace-nowrap"
    >
      <ArrowDownTrayIcon className="w-4 h-4 mr-1.5" />
      PDF · {fileSize(file)}
    </a>
  );
}

export default function ResourcesPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">Free study PDFs</h1>
            <p className="text-sm text-gray-500 dark:text-[#81a1c1] mt-0.5">
              Printable kanji, vocabulary, kana &amp; grammar - no signup, CC-licensed, teachers welcome
            </p>
          </div>
          <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]">
            Free &amp; open source
          </span>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Kanji writing practice */}
        <section className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <PencilSquareIcon className="w-5 h-5 mr-2" />
              Kanji writing practice sheets
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
              Every kanji with stroke order (KanjiVG), readings, meanings, tracing and practice squares -
              ordered by frequency. N5–N4 show each stroke step by step; N3–N1 use numbered diagrams.
            </p>
          </div>
          <div className="px-4 py-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {kanjiSheets.map((s) => (
              <div
                key={s.level}
                className="border border-gray-200 dark:border-[#4c566a] rounded-lg p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-gray-900 dark:text-[#eceff4]">
                    JLPT {s.level}{" "}
                    <span className="font-normal text-xs text-gray-400 dark:text-[#81a1c1]">({s.desc})</span>
                  </p>
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5">
                    {s.count} kanji · {s.steps ? "step-by-step strokes" : "numbered stroke order"}
                  </p>
                </div>
                <DownloadButton file={s.file} />
              </div>
            ))}
            <div className="border-2 border-dashed border-gray-300 dark:border-[#4c566a] rounded-lg p-4 flex items-center justify-center text-center">
              <p className="text-xs text-gray-600 dark:text-[#88c0d0]">
                Prefer drawing on screen?{" "}
                <Link href="/japanese/drawing" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium">
                  Try the kanji drawing canvas →
                </Link>
              </p>
            </div>
          </div>
        </section>

        {/* Vocabulary lists */}
        <section className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <BookOpenIcon className="w-5 h-5 mr-2" />
              JLPT vocabulary lists
            </h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
              Complete word lists in kana order. N5–N3 include plain-English definitions and an example
              sentence for every word; N2–N1 are compact reference lists.
            </p>
          </div>
          <div className="px-4 py-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {vocabLists.map((v) => (
              <div
                key={v.level}
                className="border border-gray-200 dark:border-[#4c566a] rounded-lg p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-gray-900 dark:text-[#eceff4]">JLPT {v.level}</p>
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5">
                    {v.count.toLocaleString()} words · {v.desc}
                  </p>
                </div>
                <DownloadButton file={v.file} />
              </div>
            ))}
            <div className="border-2 border-dashed border-gray-300 dark:border-[#4c566a] rounded-lg p-4 flex items-center justify-center text-center">
              <p className="text-xs text-gray-600 dark:text-[#88c0d0]">
                Study these words with audio &amp; SRS:{" "}
                <Link href="/japanese/vocab-quiz" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium">
                  free vocabulary quiz →
                </Link>
              </p>
            </div>
          </div>
        </section>

        {/* Cheat sheets & poster */}
        <section className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <AcademicCapIcon className="w-5 h-5 mr-2" />
              Cheat sheets &amp; poster
            </h2>
          </div>
          <div className="px-4 py-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cheatSheets.map((c) => (
              <div key={c.file} className="border border-gray-200 dark:border-[#4c566a] rounded-lg p-4 flex flex-col">
                <h3 className="font-semibold text-sm text-gray-900 dark:text-[#eceff4] flex items-center">
                  <c.icon className="w-4 h-4 mr-2 text-gray-400 dark:text-[#81a1c1] flex-none" />
                  {c.title}
                </h3>
                <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-2 flex-1">{c.desc}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <DownloadButton file={c.file} />
                  <Link
                    href={c.interactive.href}
                    className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                  >
                    {c.interactive.label} →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Grammar books cross-link */}
        <section className="bg-blue-50 dark:bg-[#5e81ac]/30 rounded-lg p-4 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-gray-900 dark:text-[#eceff4]">
              Looking for the grammar books?
            </h2>
            <p className="text-sm text-gray-600 dark:text-[#d8dee9] mt-1">
              Printable JLPT N5–N1 grammar PDF books (828 points with examples) and Anki/CSV decks have
              their own page.
            </p>
          </div>
          <Link
            href="/japanese/grammar-downloads"
            className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] whitespace-nowrap"
          >
            Grammar books &amp; decks →
          </Link>
        </section>

        {/* License & attribution */}
        <section className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">License &amp; attribution</h2>
          </div>
          <div className="px-4 py-5 sm:p-6 text-sm text-gray-700 dark:text-[#d8dee9] space-y-3">
            <p>
              These PDFs are free to print, copy, and share - including in classrooms. Kana chart,
              vocabulary lists, verb cheat sheet, and grammar poster:{" "}
              <a href="https://creativecommons.org/licenses/by/4.0/" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]" rel="license">
                CC BY 4.0
              </a>
              . Kanji practice sheets:{" "}
              <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]" rel="license">
                CC BY-SA 4.0
              </a>{" "}
              (share-alike, inherited from KanjiVG). Attribute to hanabira.org.
            </p>
            <ul className="text-xs text-gray-500 dark:text-[#81a1c1] space-y-1 list-disc list-inside">
              <li>
                Kanji readings and meanings from KANJIDIC2, © Electronic Dictionary Research and
                Development Group (EDRDG), used in conformance with the Group&apos;s{" "}
                <a href="https://www.edrdg.org/edrdg/licence.html" className="hover:text-indigo-600 dark:hover:text-[#88c0d0] underline">licence</a>.
              </li>
              <li>
                Stroke order diagrams from{" "}
                <a href="https://kanjivg.tagaini.net" className="hover:text-indigo-600 dark:hover:text-[#88c0d0] underline">KanjiVG</a>, © Ulrich Apel, CC BY-SA 3.0.
              </li>
              <li>
                JLPT level lists based on{" "}
                <a href="https://www.tanos.co.uk/jlpt/" className="hover:text-indigo-600 dark:hover:text-[#88c0d0] underline">Jonathan Waller&apos;s JLPT Resources</a>, CC BY.
              </li>
              <li>Definitions, example sentences, grammar taxonomy, and layouts are original hanabira.org content.</li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}

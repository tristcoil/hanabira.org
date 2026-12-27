import { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Free JLPT Grammar PDF Books & Anki Decks (N5–N1)",
  description:
    "Download free JLPT N5–N1 Japanese grammar PDF books and Anki/CSV decks: 828 grammar points with meanings, formation, and example sentences. Printable PDF per level, no signup, open-source.",
  keywords: [
    "JLPT grammar PDF",
    "Japanese grammar book PDF",
    "JLPT N5 grammar PDF",
    "JLPT N4 grammar PDF",
    "JLPT N3 grammar PDF",
    "JLPT N2 grammar PDF",
    "JLPT N1 grammar PDF",
    "JLPT grammar list download",
    "Japanese grammar Anki deck",
    "free Japanese grammar deck",
    "Japanese grammar CSV",
  ],
  alternates: { canonical: "/japanese/grammar-downloads" },
  openGraph: {
    title: "Free JLPT Grammar PDF Books & Anki Decks (N5–N1)",
    description:
      "828 Japanese grammar points with meanings, formation, and examples. Free printable PDF books + Anki/CSV download, no signup.",
    type: "website",
    siteName: "Hanabira",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Dataset",
  name: "JLPT Japanese Grammar Lists (N5–N1)",
  description:
    "Complete JLPT N5–N1 Japanese grammar points with meanings, formation patterns, and example sentences. Free CSV / Anki-importable decks.",
  isAccessibleForFree: true,
  license: "https://opensource.org/license/mit",
  creator: { "@type": "Organization", name: "Hanabira", url: "https://hanabira.org" },
  url: "https://hanabira.org/japanese/grammar-downloads",
  distribution: [
    { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: "https://hanabira.org/downloads/csv/hanabira_all_jlpt_grammar.csv" },
    { "@type": "DataDownload", encodingFormat: "application/pdf", contentUrl: "https://hanabira.org/downloads/pdf/hanabira_jlpt_n5_grammar.pdf" },
    { "@type": "DataDownload", encodingFormat: "application/pdf", contentUrl: "https://hanabira.org/downloads/pdf/hanabira_jlpt_n4_grammar.pdf" },
    { "@type": "DataDownload", encodingFormat: "application/pdf", contentUrl: "https://hanabira.org/downloads/pdf/hanabira_jlpt_n3_grammar.pdf" },
    { "@type": "DataDownload", encodingFormat: "application/pdf", contentUrl: "https://hanabira.org/downloads/pdf/hanabira_jlpt_n2_grammar.pdf" },
    { "@type": "DataDownload", encodingFormat: "application/pdf", contentUrl: "https://hanabira.org/downloads/pdf/hanabira_jlpt_n1_grammar.pdf" },
  ],
};

const decks = [
  { level: "N5", count: 136, file: "hanabira_jlpt_n5_grammar.csv", desc: "Beginner" },
  { level: "N4", count: 124, file: "hanabira_jlpt_n4_grammar.csv", desc: "Elementary" },
  { level: "N3", count: 132, file: "hanabira_jlpt_n3_grammar.csv", desc: "Intermediate" },
  { level: "N2", count: 191, file: "hanabira_jlpt_n2_grammar.csv", desc: "Upper-intermediate" },
  { level: "N1", count: 245, file: "hanabira_jlpt_n1_grammar.csv", desc: "Advanced" },
];

// Printable PDF grammar books - one per JLPT level, each with a clickable
// table of contents and example sentences with furigana + English.
const pdfBooks = [
  { level: "N5", count: 136, file: "hanabira_jlpt_n5_grammar.pdf", desc: "Beginner" },
  { level: "N4", count: 124, file: "hanabira_jlpt_n4_grammar.pdf", desc: "Elementary" },
  { level: "N3", count: 132, file: "hanabira_jlpt_n3_grammar.pdf", desc: "Intermediate" },
  { level: "N2", count: 191, file: "hanabira_jlpt_n2_grammar.pdf", desc: "Upper-intermediate" },
  { level: "N1", count: 245, file: "hanabira_jlpt_n1_grammar.pdf", desc: "Advanced" },
];

export default function GrammarDownloadsPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-nord0 transition-colors">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="container mx-auto px-4 py-10 max-w-3xl">
        <div className="text-center">
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-[#a3be8c]/20 dark:text-[#a3be8c]">
            Free · open-source · no signup
          </span>
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 dark:text-nord6 mt-4">
            Free JLPT Grammar Books &amp; Lists (N5–N1)
          </h1>
          <p className="text-lg text-gray-600 dark:text-nord4 mt-3">
            Download the complete JLPT grammar - <strong>828 grammar points</strong> with
            meanings, formation patterns, and example sentences. Get a printable{" "}
            <strong>PDF book per level</strong>, or CSV decks ready to import into Anki, Excel,
            Google Sheets, or any flashcard app.
          </p>
        </div>

        {/* PDF grammar books */}
        <section className="mt-10">
          <h2 className="text-2xl font-semibold text-blue-600 dark:text-nord8">
            Grammar books (PDF)
          </h2>
          <p className="text-sm text-gray-600 dark:text-nord4 mt-1 mb-4">
            One printable book per JLPT level - each with a clickable table of contents,
            formation patterns, and example sentences with furigana and English. Perfect for
            reading offline, on a tablet, or printing.
          </p>
          <div className="space-y-3">
            {pdfBooks.map((b) => (
              <div
                key={b.level}
                className="bg-white dark:bg-nord1 shadow-md rounded-xl p-4 flex items-center justify-between transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="flex items-center justify-center w-10 h-10 rounded-lg bg-blue-50 dark:bg-[#5e81ac]/20 text-blue-600 dark:text-nord8">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                    </svg>
                  </span>
                  <div>
                    <p className="font-semibold text-gray-900 dark:text-nord6">
                      JLPT {b.level} grammar book{" "}
                      <span className="text-xs font-normal text-gray-400 dark:text-nord4/70">
                        ({b.desc})
                      </span>
                    </p>
                    <p className="text-sm text-gray-500 dark:text-nord4/70">
                      {b.count} grammar points · PDF
                    </p>
                  </div>
                </div>
                <a
                  href={`/downloads/pdf/${b.file}`}
                  download
                  className="px-4 py-2 rounded-lg bg-blue-600 dark:bg-[#5e81ac] text-white text-sm font-semibold hover:bg-blue-700 dark:hover:bg-[#81a1c1] transition-colors whitespace-nowrap"
                >
                  ↓ PDF
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* Download cards */}
        <section className="mt-10">
          <h2 className="text-2xl font-semibold text-blue-600 dark:text-nord8 mb-1">
            Anki &amp; CSV decks
          </h2>
          <p className="text-sm text-gray-600 dark:text-nord4 mb-4">
            Spreadsheet-ready lists to import into Anki, Excel, or Google Sheets.
          </p>
        </section>
        <div className="space-y-3">
          <div className="bg-white dark:bg-nord1 shadow-md rounded-xl p-4 flex items-center justify-between transition-colors">
            <div>
              <p className="font-semibold text-gray-900 dark:text-nord6">All levels (N5–N1)</p>
              <p className="text-sm text-gray-500 dark:text-nord4/70">828 grammar points · complete set</p>
            </div>
            <a
              href="/downloads/csv/hanabira_all_jlpt_grammar.csv"
              download
              className="px-4 py-2 rounded-lg bg-blue-600 dark:bg-[#5e81ac] text-white text-sm font-semibold hover:bg-blue-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              ↓ Download CSV
            </a>
          </div>

          {decks.map((d) => (
            <div
              key={d.level}
              className="bg-white dark:bg-nord1 shadow-md rounded-xl p-4 flex items-center justify-between transition-colors"
            >
              <div>
                <p className="font-semibold text-gray-900 dark:text-nord6">
                  JLPT {d.level} grammar list{" "}
                  <span className="text-xs font-normal text-gray-400 dark:text-nord4/70">
                    ({d.desc})
                  </span>
                </p>
                <p className="text-sm text-gray-500 dark:text-nord4/70">{d.count} grammar points</p>
              </div>
              <a
                href={`/downloads/csv/${d.file}`}
                download
                className="px-4 py-2 rounded-lg border border-gray-300 dark:border-nord3 text-gray-700 dark:text-nord6 text-sm font-semibold hover:bg-gray-100 dark:hover:bg-nord2 transition-colors"
              >
                ↓ CSV
              </a>
            </div>
          ))}
        </div>

        {/* How to import */}
        <section className="bg-white dark:bg-nord1 shadow-md rounded-xl p-5 md:p-6 mt-8 transition-colors">
          <h2 className="text-2xl font-semibold text-blue-600 dark:text-nord8 mb-3">
            How to import into Anki
          </h2>
          <ol className="space-y-2 list-decimal list-inside text-gray-700 dark:text-nord4">
            <li>Download the CSV for your level above.</li>
            <li>In Anki, choose <strong>File → Import</strong> and select the CSV.</li>
            <li>Set the field separator to <strong>Comma</strong>, and map the columns to your note fields (Grammar Point, Meaning, Formation, Example…).</li>
            <li>Pick a deck and click <strong>Import</strong>. Done - start reviewing.</li>
          </ol>
          <p className="text-sm text-gray-500 dark:text-nord4/70 mt-3">
            The same CSV opens directly in Excel, Numbers, or Google Sheets. Prefer to study online?
            Use our{" "}
            <Link href="/japanese/grammar-srs" className="text-blue-600 dark:text-nord8 hover:underline">
              free built-in grammar SRS
            </Link>{" "}
            instead - no import needed.
          </p>
        </section>

        {/* More free PDFs */}
        <section className="bg-blue-50 dark:bg-[#5e81ac]/20 rounded-xl p-5 mt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-gray-900 dark:text-nord6">More free study PDFs</p>
            <p className="text-sm text-gray-600 dark:text-nord4 mt-1">
              Kanji writing practice sheets (N5–N1), vocabulary lists with examples, a kana chart, a verb
              conjugation cheat sheet, and an A2 grammar wall poster.
            </p>
          </div>
          <Link
            href="/resources"
            className="px-4 py-2 rounded-lg bg-blue-600 dark:bg-[#5e81ac] text-white text-sm font-semibold hover:bg-blue-700 dark:hover:bg-[#81a1c1] transition-colors whitespace-nowrap"
          >
            Browse all PDFs →
          </Link>
        </section>

        <div className="text-center mt-8">
          <Link
            href="/japanese/grammarlist"
            className="text-blue-600 dark:text-nord8 hover:underline"
          >
            Browse all grammar points with full lessons →
          </Link>
        </div>
      </div>
    </div>
  );
}

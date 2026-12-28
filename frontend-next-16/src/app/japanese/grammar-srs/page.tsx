import { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Free Japanese Grammar SRS - Spaced-Repetition Grammar Review",
  description:
    "Master Japanese grammar with a 100% free, open-source SRS (spaced repetition system). Review JLPT N5–N1 grammar points on a smart schedule with example sentences and audio. No paywall, no ads.",
  keywords: [
    "free Japanese grammar SRS",
    "Japanese grammar spaced repetition",
    "free grammar review Japanese",
    "JLPT grammar SRS",
    "learn Japanese grammar free",
    "Japanese grammar flashcards",
    "open source Japanese learning",
  ],
  alternates: { canonical: "/japanese/grammar-srs" },
  openGraph: {
    title: "Free Japanese Grammar SRS - Spaced-Repetition Grammar Review",
    description:
      "Master JLPT N5–N1 grammar with a 100% free, open-source spaced-repetition system. No paywall.",
    type: "website",
    siteName: "Hanabira",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "LearningResource",
  name: "Free Japanese Grammar SRS",
  description:
    "A free, open-source spaced-repetition system for Japanese grammar covering JLPT N5 to N1.",
  learningResourceType: "Spaced-repetition review",
  inLanguage: "ja",
  educationalUse: "JLPT preparation",
  isAccessibleForFree: true,
  url: "https://hanabira.org/japanese/grammar-srs",
  isPartOf: { "@type": "WebSite", name: "Hanabira", url: "https://hanabira.org" },
};

const features = [
  {
    title: "Spaced repetition, done for you",
    body: "Each grammar point comes back for review exactly when you're about to forget it - so you study less and remember more.",
  },
  {
    title: "Every JLPT level, N5 to N1",
    body: "Hundreds of grammar points with clear explanations, example sentences, audio, and furigana - all reviewable.",
  },
  {
    title: "Learn in context",
    body: "Reviews use real example sentences, not isolated rules, so you recognise grammar the way you'll actually meet it.",
  },
  {
    title: "100% free & open-source",
    body: "No paywall, no subscription, no ads. The whole platform is open-source and free to use, forever.",
  },
];

export default function GrammarSrsLandingPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-nord0 transition-colors">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="container mx-auto px-4 py-10 max-w-4xl">
        {/* Hero */}
        <div className="text-center">
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-[#a3be8c]/20 dark:text-[#a3be8c]">
            100% free · open-source · no ads
          </span>
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 dark:text-nord6 mt-4">
            Free Japanese Grammar SRS
          </h1>
          <p className="text-lg text-gray-600 dark:text-nord4 mt-3">
            Master JLPT N5–N1 grammar with a smart spaced-repetition system - review each point right
            before you forget it, with example sentences, audio, and furigana. Completely free.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
            <Link
              href="/japanese/flashcards?lang=ja&open=grammar"
              className="px-5 py-2.5 rounded-lg bg-blue-600 dark:bg-[#5e81ac] text-white font-semibold hover:bg-blue-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              Start reviewing free →
            </Link>
            <Link
              href="/japanese/grammarlist"
              className="px-5 py-2.5 rounded-lg border border-gray-300 dark:border-nord3 text-gray-700 dark:text-nord6 hover:bg-gray-100 dark:hover:bg-nord2 transition-colors"
            >
              Browse all grammar points
            </Link>
          </div>
          <p className="text-sm text-gray-500 dark:text-nord4/70 mt-3">
            Prefer Anki?{" "}
            <Link href="/japanese/grammar-downloads" className="text-blue-600 dark:text-nord8 hover:underline">
              Download free JLPT grammar decks (CSV) →
            </Link>
          </p>
        </div>

        {/* What is SRS */}
        <section className="bg-white dark:bg-nord1 shadow-md rounded-xl p-5 md:p-6 mt-10 transition-colors">
          <h2 className="text-2xl font-semibold text-blue-600 dark:text-nord8 mb-2">
            What is a grammar SRS?
          </h2>
          <p className="text-gray-700 dark:text-nord4">
            SRS stands for <strong>Spaced Repetition System</strong>. Instead of cramming, you review
            each grammar point at increasing intervals - a day, then a few days, then weeks - timed to
            the moment your memory is about to fade. It is the most efficient, scientifically-backed way
            to move grammar into long-term memory, and on Hanabira it is completely free.
          </p>
        </section>

        {/* Features */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
          {features.map((f) => (
            <div
              key={f.title}
              className="bg-white dark:bg-nord1 shadow-md rounded-xl p-5 transition-colors"
            >
              <h3 className="text-lg font-semibold text-gray-900 dark:text-nord6">{f.title}</h3>
              <p className="text-gray-700 dark:text-nord4 mt-1">{f.body}</p>
            </div>
          ))}
        </section>

        {/* How it works */}
        <section className="bg-white dark:bg-nord1 shadow-md rounded-xl p-5 md:p-6 mt-6 transition-colors">
          <h2 className="text-2xl font-semibold text-blue-600 dark:text-nord8 mb-3">How it works</h2>
          <ol className="space-y-3 list-decimal list-inside text-gray-700 dark:text-nord4">
            <li>
              Browse the{" "}
              <Link href="/japanese/grammarlist" className="text-blue-600 dark:text-nord8 hover:underline">
                grammar library
              </Link>{" "}
              by JLPT level and read the detailed lessons.
            </li>
            <li>Add grammar points to your free review deck.</li>
            <li>
              Review on a smart schedule - recognise each point in real example sentences and grade how
              well you knew it.
            </li>
            <li>The system schedules the next review automatically. That&apos;s it.</li>
          </ol>
          <div className="mt-5">
            <Link
              href="/japanese/flashcards?lang=ja&open=grammar"
              className="inline-block px-5 py-2.5 rounded-lg bg-blue-600 dark:bg-[#5e81ac] text-white font-semibold hover:bg-blue-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              Start your free grammar SRS →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

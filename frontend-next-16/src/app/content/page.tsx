import type { Metadata } from "next"
import GuidedPathCallout from "@/components/GuidedPathCallout";
import Link from "next/link"
import Category from "@/components/Category"
import ContinueStrip from "@/components/content/ContinueStrip"
import QuickAccess from "@/components/content/QuickAccess"
import { COURSE_CATALOG, TOTAL_LESSONS } from "@/data/courseCatalog"

import japanese6000 from '@public/img/Japanese6000.png'

export const metadata: Metadata = {
  title: 'Content Hub - Japanese Courses',
  description:
    'Browse Hanabira\'s free learning content: structured JLPT N5–N1 Japanese courses with vocabulary, grammar and kanji, all with audio. Start a guided learning path.',
  keywords: [
    'Japanese courses',
    'JLPT course',
    'learn Japanese online',
    'JLPT N5 to N1',
    'free language course',
  ],
  openGraph: {
    title: 'Content Hub | Hanabira',
    description:
      'Free structured Japanese JLPT N5–N1 courses: vocabulary, grammar, and kanji.',
    type: 'website',
    siteName: 'Hanabira',
    images: ['/img/screenshots/hanabira_landing.png'],
  },
  alternates: { canonical: '/content' },
}

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "Hanabira Learning Content",
  description: `Free structured Japanese courses: ${TOTAL_LESSONS} lessons across grammar, vocabulary and kanji.`,
  itemListElement: COURSE_CATALOG.map(
    (series, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "Course",
        name: series.title,
        description: series.description,
        url: `https://hanabira.org${series.href}`,
        provider: { "@type": "Organization", name: "Hanabira", sameAs: "https://hanabira.org" },
        isAccessibleForFree: true,
      },
    })
  ),
}

export default function Home() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-[#eceff4]">
          Learning Content
        </h1>
        <GuidedPathCallout />
        <ContinueStrip />
        <QuickAccess />

        <Category
          img={japanese6000}
          title="JLPT Japanese Essentials"
          titleDes="Essential Japanese Vocabulary, Grammar and Kanji for JLPT N5-N1 level."
          icon="/img/grammer.png"
          des="Straightforward JLPT N5–N1 lessons covering the vocabulary, grammar, and kanji the exams actually test - every lesson free, with audio."
        />

        {/* Conversation Practice - discovery, deliberately after the catalog */}
        <Link
          href="/japanese/conversations"
          className="block bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] px-4 py-4 sm:px-6 hover:shadow-md hover:-translate-y-0.5 transition-all"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="text-3xl" aria-hidden="true">
                🏮
              </span>
              <div>
                <h2 className="text-base lg:text-lg font-semibold text-gray-900 dark:text-[#eceff4]">
                  Conversation Practice - every conversation has a twist
                </h2>
                <p className="text-sm text-gray-600 dark:text-[#81a1c1]">
                  Branching real-life dialogues with audio, furigana and
                  collectible endings: the sold-out izakaya, the express
                  ticket ICOCA can&apos;t buy, the PASMO form that wants a
                  phone number.
                </p>
              </div>
            </div>
            <span className="hidden sm:inline text-sm text-indigo-600 dark:text-[#88c0d0] shrink-0">
              Play →
            </span>
          </div>
        </Link>
      </div>
    </div>
  )
}

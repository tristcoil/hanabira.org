
import Image from 'next/image'
import Link from 'next/link'

import hanabira_immersion_demo_live from '@public/img/screenshots/hanabira_immersion_demo_live.webp'

// Toolkit gallery card thumbnails
import hanabira_grammar_graph from '@public/img/screenshots/hanabira_grammar_graph.png'
import hanabira_word_relations from '@public/img/screenshots/hanabira_word_relations_dark.png'
import hanabira_grammar_relations from '@public/img/screenshots/hanabira_grammar_relations.png'
import hanabira_conversations from '@public/img/screenshots/hanabira_conversations.png'
import hanabira_quick_kanji from '@public/img/screenshots/hanabira_quick_kanji.png'
import hanabira_kanji_flashcards from '@public/img/screenshots/hanabira_kanji_flashcards.png'
import hanabira_grammar_quiz from '@public/img/screenshots/hanabira_grammar_quiz.png'
import hanabira_grammar from '@public/img/screenshots/hanabira_grammar.png'
import hanabira_manga_ocr from '@public/img/screenshots/hanabira_manga_ocr.png'
import hanabira_github from '@public/img/screenshots/hanabira_github.png'

// Mokuro reader screenshots
import reader_panels from '@public/img/screenshots_reader/reader_panels.png'

import ExtensionScreenshotCarousel from '@/components/ExtensionScreenshotCarousel'
import YouTubeUrlQuickSearch from '@/components/YouTubeUrlQuickSearch'
import InteractiveSegmentationDemo from '@/components/InteractiveSegmentationDemo'
import HeroHeadline from '@/components/HeroHeadline'
import HeroTagline from '@/components/HeroTagline'
import TodayHero from '@/components/TodayHero'
import ForYouRow from '@/components/ForYouRow'
import StreakRepairBanner from '@/components/StreakRepairBanner'
import HeroImageLink from '@/components/HeroImageLink'

import {
  AcademicCapIcon,
  BookOpenIcon,
  ChatBubbleLeftRightIcon,
  CodeBracketIcon,
  GiftIcon,
  LanguageIcon,
  NoSymbolIcon,
  PencilSquareIcon,
  PhotoIcon,
  QuestionMarkCircleIcon,
  RectangleStackIcon,
  ServerStackIcon,
  ShareIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline'

const features = [
  // The first four answer what a stranger actually wants to know before they
  // care about the business model. The business-model questions follow.
  {
    name: 'Do I need to know some Japanese already?',
    description: 'No. If you are starting from zero, take the free step-by-step path - it begins at hiragana and walks you to your first real sentences. The immersion tools become useful once you have a few hundred words; the path tells you when you are there.',
    icon: SparklesIcon,
  },
  {
    name: 'How long until I can watch without subtitles?',
    description: 'Nobody can honestly give you a date - it depends on hours, not months. What Hanabira does instead is show you the number: every video, book and article displays the share of its words you already know. Watch that percentage climb and you always know where you stand.',
    icon: AcademicCapIcon,
  },
  {
    name: 'I already use Anki, WaniKani or Bunpro. Do I switch?',
    description: 'No. Use Hanabira for the part those tools do not do - turning what you watch and read into study material. Import your Anki decks and Hanabira starts out knowing which words you already have; manga cards go back out to Anki through AnkiConnect. The kanji path teaches radicals-first the same way WaniKani does, covering N5 to N3, if you would rather keep it in one place.',
    icon: RectangleStackIcon,
  },
  {
    name: 'Does it work on my phone?',
    description: 'Yes. The whole site is built mobile-first and installs as a home-screen app - flashcards, readers, quizzes and the grammar library all work on a phone. The Chrome extension is desktop-only, since Netflix and YouTube extensions are.',
    icon: PhotoIcon,
  },
  {
    name: 'Is the website free?',
    description: 'Yes. Hanabira Community Edition is free and open source, with no paid plans: every feature is included, with no account to create - flashcards, the grammar browser, quizzes, JLPT drills, the graded readers, YouTube immersion, the text parser, your own manga and books, OCR, and sentence analysis and translation. The AI features use your own API keys.',
    icon: GiftIcon,
  },
  {
    name: 'Will you ever run ads?',
    description: 'Never. Ads and language learning are incompatible - distraction-free immersion is the whole point.',
    icon: NoSymbolIcon,
  },
  {
    name: 'Why not just use Anki for flashcards?',
    description: "Anki is great for deep card customization. Hanabira's cards are built for fast daily reviews - no setup, audio included, JLPT-structured. Use both: import your Anki decks so Hanabira knows what you already have, and send manga cards back out through AnkiConnect.",
    icon: PencilSquareIcon,
  },
  {
    name: 'Is this a complete Japanese learning platform?',
    description: 'It covers immersion tools, JLPT prep, grammar, vocabulary, kanji, and sentence mining - everything you need to go from N5 to N1. It works best alongside native content like YouTube and manga.',
    icon: AcademicCapIcon,
  },
  {
    name: 'Are the grammar lessons really free?',
    description: 'Yes. Full grammar lessons with audio, from JLPT N5 to N1, free to use and download under a Creative Commons license.',
    icon: BookOpenIcon,
  },
  {
    name: 'Which languages are supported?',
    description: 'Japanese - immersion player, text parser, flashcards, grammar guides, and sentence analysis. This community edition is Japanese-only.',
    icon: LanguageIcon,
  },
  {
    name: 'Is it open source?',
    description: 'Yes. The Community Edition is open source - the code is on GitHub and you can run the whole platform yourself.',
    icon: CodeBracketIcon,
  },
  {
    name: 'Can I self-host it?',
    description: 'Yes. Spin up the full platform locally with Docker in minutes. Great for privacy or offline use. See the GitHub repo for setup instructions.',
    icon: ServerStackIcon,
  },
]

// Full toolkit gallery - every non-flagship tool stays one click away
// (bonsai principle: flagships get the spotlight, the rest recede into a calm grid).
const toolkit = [
  {
    name: 'Conversations with a Twist',
    icon: ChatBubbleLeftRightIcon,
    image: hanabira_conversations,
    description: 'Branching dialogues that break on purpose - repair phrases, a live difficulty dial, and multiple endings. Free to play.',
    links: [
      { label: 'Browse scenarios', href: '/japanese/conversations' },
      { label: 'Survive your first conversation', href: '/japanese/conversations/train-ticket-transfer' },
    ],
  },
  {
    name: 'Visual Analysis Tools',
    icon: ShareIcon,
    image: hanabira_grammar_graph,
    // 3-up strip: parse tree, word web, grammar relations - all three graph visuals
    imageStrip: [hanabira_grammar_graph, hanabira_word_relations, hanabira_grammar_relations],
    description: 'See grammar as parse trees and vocabulary as interactive relation graphs.',
    links: [
      { label: 'Sentence Analyzer', href: '/grammar-graph' },
      { label: 'Word Relations', href: '/word-relations' },
      { label: 'Grammar Relations', href: '/grammar-map' },
      { label: 'Sentence Analysis', href: '/sentence-analysis' },
    ],
  },
  {
    name: 'Quick Vocab & Quick Kanji',
    icon: SparklesIcon,
    image: hanabira_quick_kanji,
    description: 'Glance through JLPT vocabulary and phonetic kanji faster than flipping flashcards - audio on every card.',
    links: [
      { label: 'Quick Vocabulary', href: '/japanese/quick_vocab' },
      { label: 'Quick Kanji', href: '/japanese/quick_kanji' },
    ],
  },
  {
    name: 'SRS Flashcards',
    icon: RectangleStackIcon,
    image: hanabira_kanji_flashcards,
    description: 'Bite-sized kanji and vocabulary decks with audio and example sentences - no setup, no hundred-card review dumps.',
    links: [
      { label: 'Kanji flashcards', href: '/japanese/flashcards' },
      { label: 'Vocabulary flashcards', href: '/japanese/flashcards' },
      { label: 'Vocabulary lists', href: '/japanese/vocabulary_selection/essential_verbs' },
    ],
  },
  {
    name: 'Quizzes & JLPT Drills',
    icon: QuestionMarkCircleIcon,
    image: hanabira_grammar_quiz,
    description: 'JLPT-style grammar and vocabulary drills with audio, hints, and instant feedback.',
    links: [
      { label: 'Grammar Quiz', href: '/japanese/grammar-quiz' },
      { label: 'Vocabulary Quiz', href: '/japanese/vocab-quiz' },
    ],
  },
  {
    name: 'Grammar Library',
    icon: BookOpenIcon,
    image: hanabira_grammar,
    description: 'Concise grammar lessons for every JLPT level (N5–N1) with audio - free to use and download under Creative Commons.',
    links: [{ label: 'Browse grammar', href: '/content' }],
  },
  {
    name: 'Manga OCR',
    icon: PhotoIcon,
    image: hanabira_manga_ocr,
    description: 'Extract Japanese text from manga panels and screenshots, then analyze it word by word in the text parser.',
    links: [
      { label: 'Try Manga OCR', href: '/ocr?tab=single-panel' },
      { label: 'Full-page OCR v2', href: '/ocr?tab=full-page' },
    ],
  },
  {
    name: 'Open Source & Self-Hosting',
    icon: ServerStackIcon,
    image: hanabira_github,
    description: 'Open source. Run the whole platform on your own machine: git clone, docker-compose up, done.',
    links: [{ label: 'Get the code on GitHub', href: 'https://github.com/tristcoil/hanabira.org', external: true }],
  },
]

export default function HomePage() {
  return (
    <div className="bg-white overflow-x-hidden">
      {/* Real title/description/OG come from app/layout.tsx metadata
          (next/head is a no-op in the app router). */}

      <main>
        {/* Hero section */}
        <div className="pt-8 sm:pt-12 lg:py-18">
          <div className="mx-auto max-w-md px-6 sm:max-w-3xl lg:px-8">
            <div>
              <div className="mt-1">
                <div className="mt-6 sm:max-w-xl">
                  <HeroHeadline />

                  {/* The promise, server-rendered so it is the first prose a
                      crawler and a skimmer both see. Two beats only: the action,
                      then the differentiator. The old version ran three clauses
                      plus "Try it on any sentence below", which duplicated the
                      "Try it right now" label sitting a few pixels underneath -
                      keep this to one line. */}
                  <p className="mt-5 max-w-xl text-xl leading-8 text-gray-600">
                    Tap any word. Hanabira remembers what you already know.
                  </p>

                  <HeroTagline />

                  {/* Broken-streak repair banner - renders only when a repair applies */}
                  <StreakRepairBanner className="mt-6 max-w-xl" />

                  {/* The daily loop */}
                  <TodayHero />
                  <ForYouRow />

                  {/* Beginner door - structured path for the majority who aren't immersion-ready */}
                  <a
                    href="/start"
                    className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 hover:bg-emerald-100 hover:border-emerald-300 transition-colors max-w-xl"
                  >
                    <span className="text-base" aria-hidden>🌱</span>
                    <span className="flex-1">
                      <span className="font-semibold">New to Japanese?</span>{" "}
                      Follow the free step-by-step path - from the alphabet to real content.
                    </span>
                    <span aria-hidden className="text-emerald-600">→</span>
                  </a>

                  {/* The one thing an anonymous visitor can actually do, moved up
                      from the right column of the YouTube section below. It parses
                      typed text, not video. */}
                  <div className="mt-6 max-w-xl">
                    <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-800">
                      Try it right now
                    </p>
                    <InteractiveSegmentationDemo />
                  </div>

                  {/* Free demos + URL box - the aha moment for immersion-ready visitors */}
                  <YouTubeUrlQuickSearch />

                  {/* The breadth claim - the answer to "will it work on the thing
                      I actually watch?" - used to render at text-xs/gray-400, the
                      faintest type on the page. It earns normal body weight. */}
                  <p className="mt-4 max-w-xl text-sm text-gray-600">
                    Works with YouTube, Netflix, manga, podcasts &amp; custom text.
                  </p>

                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Why-us, promoted here from below the four product blocks. It is
            the one claim a competitor cannot copy in a quarter, so it now
            frames every product block that follows instead of summarising
            them 6,000 pixels later. */}
        {/* Connected Knowledge Section - the platform identity */}
        <div className="bg-gray-50 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600 mb-3">One knowledge graph</p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-gray-900">
                Learn a word once. Every part of Hanabira knows it forever.
              </h2>
              <p className="mt-5 text-lg text-gray-500">
                Most apps are silos: your Anki deck doesn&apos;t talk to your reader, and your reader
                doesn&apos;t talk to your videos. On Hanabira, everything you learn feeds one profile -
                and every tool reads from it.
              </p>
            </div>
            <div className="mx-auto mt-12 grid max-w-5xl grid-cols-1 gap-6 sm:grid-cols-2">
              {[
                {
                  // Scoped deliberately. The feature is real and correctly wired, but
                  // it is opt-in (default furiganaMode is "all"), it lives behind the
                  // Reading Settings panel, and ReadingComponent is its only consumer -
                  // the reading library, not the manga reader, parser or lessons.
                  // Naming the surface and the actual control label beats implying it
                  // happens everywhere by itself.
                  title: 'Furigana that fades',
                  body: 'In the reading library, switch furigana to "Hide my known kanji" and the readings vanish from every kanji you have learned in flashcards or drawing. The page grows up with you.',
                },
                {
                  title: 'Know before you start',
                  body: 'Every video, story, book and article tells you what share of its words you already know - so you can pick something you will actually finish.',
                },
                {
                  title: 'Everything counts once',
                  body: 'An episode watched, a page read, a card reviewed - all three feed the same streak, the same growth chart, the same word count.',
                },
                {
                  title: 'Look up once, keep it',
                  body: 'Tap a word while you are watching and you see how well you know it already. The ones you do not go straight into tomorrow\'s review.',
                },
              ].map((card) => (
                <div key={card.title} className="rounded-2xl border border-gray-200 bg-white p-6">
                  <h3 className="text-base font-semibold text-gray-900">{card.title}</h3>
                  <p className="mt-2 text-sm text-gray-600">{card.body}</p>
                </div>
              ))}
            </div>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/japanese/flashcards"
                className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
              >
                Start the flashcards
              </Link>
              <Link
                href="/user-dashboard?tab=words"
                className="text-sm font-semibold text-indigo-600 hover:text-indigo-800 transition-colors"
              >
                See your knowledge inventory →
              </Link>
            </div>
          </div>
        </div>

        {/* Stats used to sit here, directly under the hero, as social proof a
            visitor had not yet asked for. They now live in the proof section
            further down. */}

        {/* ---------------------------------------------------------------- */}
        {/* Flagship: YouTube Immersion */}

        <div className="p-6 mx-auto grid max-w-2xl grid-cols-1 gap-x-8 gap-y-16 lg:mx-0 lg:max-w-none lg:grid-cols-2 lg:items-start lg:gap-y-10">
          <div className="lg:col-span-2 lg:col-start-1 lg:row-start-1 lg:mx-auto lg:grid lg:w-full lg:max-w-7xl lg:grid-cols-2 lg:gap-x-8 lg:px-8">
            <div className="lg:pr-4">
              <div className="lg:max-w-lg">
                {/* Product name stays as the eyebrow so returning users and
                    search still find it; the H2 carries the promise. */}
                <p className="text-base font-semibold leading-7 text-indigo-600">YouTube immersion</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                  Finish an episode with twelve new words, not zero.
                </h2>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <a
                    href="/text-parser?type=youtube&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DJ7BXhKSqH6o&lang=jp"
                    className="inline-flex items-center gap-2 rounded-md border border-transparent bg-gradient-to-r from-purple-600 to-indigo-600 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-purple-700 hover:to-indigo-700"
                  >
                    See it in action
                  </a>
                  <a
                    href="/immersion-landing"
                    className="inline-flex rounded-md border border-gray-300 bg-white px-4 py-2 text-base font-medium text-gray-700 shadow-sm hover:bg-gray-50 transition-colors"
                  >
                    Learn more
                  </a>
                </div>

                <p className="mt-6 text-lg leading-8 text-gray-700">
                  Watch anything on YouTube with subtitles you can actually touch. Tap a word for its meaning,
                  its reading, and why the grammar works - then keep watching. Anything new gets saved, and
                  comes back as a flashcard before you forget it.
                </p>
                              </div>
            </div>
          </div>

          {/* Right column: product screenshot + live interactive demo */}
          <div className="sm:ml-0 sm:mt-0 p-0 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <div className="rounded-3xl bg-gray-50 p-4 sm:p-6">
              <HeroImageLink src={hanabira_immersion_demo_live} />
            </div>

            {/* Channel attribution */}
            <div className="mt-3 flex items-center justify-center gap-4 text-xs text-gray-400">
              <span>Featured channels:</span>
              <a
                href="https://www.youtube.com/channel/UCc8QJqwkWe9RcKYZTY2Ezuw"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-gray-500 hover:text-red-600 transition-colors"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                </svg>
                Bite Size Japanese
              </a>
            </div>
          </div>

          <div className="lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:mx-auto lg:grid lg:w-full lg:max-w-7xl lg:grid-cols-2 lg:gap-x-8 lg:px-8">
            <div className="lg:pr-4">
              <div className="max-w-xl text-base leading-7 text-gray-700 lg:max-w-lg">
                <p>
                  Side-by-side translations when you want them, kanji and radical breakdowns when you are
                  curious, and a summary before you commit to a forty-minute video. Works on any Japanese video you
                  paste.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Flagship: Chrome Extension - Immersion on YouTube & Netflix */}
        <div className="relative overflow-hidden pb-32 pt-16">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-gray-100" />
          <div className="relative">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:mx-0 lg:max-w-none lg:px-0 lg:py-16">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-sky-500 to-indigo-500">
                      <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 17.25v1.007a3 3 0 0 1-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0 1 15 18.257V17.25m6-12V15a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 15V5.25A2.25 2.25 0 0 1 5.25 3h13.5A2.25 2.25 0 0 1 21 5.25Z" />
                      </svg>
                    </span>
                  </div>
                  <div className="mt-6">
                    <p className="text-base font-semibold leading-7 text-sky-600">Chrome extension</p>
                    <h2 className="mt-2 text-3xl font-bold tracking-tight text-gray-900">Netflix nights that count as study time.</h2>
                    <p className="mt-4 text-lg text-gray-500">
                      Keep watching where you already watch. The extension puts Japanese subtitles
                      next to English ones, gives you a definition the moment you hover a word, and saves the
                      lines worth remembering - without ever pausing the episode or leaving the tab.
                    </p>

                    <ul className="mt-6 space-y-3 text-gray-500">
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-sky-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Dual subtitles</strong>: display Japanese alongside English translations simultaneously</span>
                      </li>
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-sky-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Built-in dictionary</strong>: hover over any word in subtitles for definitions, readings, and grammar</span>
                      </li>
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-sky-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Sentence mining</strong>: save subtitle lines as flashcards with context, translation, and audio</span>
                      </li>
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-sky-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Word-by-word parsing</strong>: morphological analysis powered by Ichiran and dictionary lookups</span>
                      </li>
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-sky-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Save to library</strong>: save any YouTube video with its subtitles to your Hanabira library</span>
                      </li>
                    </ul>

                    <div className="mt-6 flex flex-wrap gap-3">
                      <a
                        href="https://github.com/tristcoil/hanabira.org-chrome-extension"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center rounded-md border border-transparent bg-gradient-to-r from-sky-500 to-indigo-500 bg-origin-border px-4 py-2 text-base font-medium text-white shadow-sm hover:from-sky-600 hover:to-indigo-600"
                      >
                        <svg className="h-5 w-5 mr-2" fill="currentColor" viewBox="0 0 16 16">
                          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8" />
                        </svg>
                        Get the Extension on GitHub
                      </a>
                    </div>
                  </div>
                </div>
                {/* The install caveat is true and stays, but it used to be the
                    closing statement of the whole section - "early alpha",
                    "Developer Mode", "not yet on the store" was the last thing a
                    visitor read here, and it reads as "not for you". Lead with
                    what works today; keep the caveat underneath, in small type. */}
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <p className="text-base text-gray-700">
                    Free and open source, working today on YouTube and Netflix.
                  </p>
                  <p className="mt-2 text-sm text-gray-500">
                    Still an early build, so it installs from GitHub through Chrome&apos;s Developer Mode
                    rather than the Web Store - about a minute, instructions in the repo.
                  </p>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:mt-0 lg:self-center">
                <div className="px-6 lg:px-0">
                  <ExtensionScreenshotCarousel />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Flagship: Mokuro Manga Reader */}
        <div className="relative overflow-hidden pb-32 pt-16">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-gray-100" />
          <div className="relative">
            <div className="lg:mx-auto lg:grid lg:max-w-7xl lg:grid-flow-col-dense lg:grid-cols-2 lg:gap-24 lg:px-8">
              <div className="mx-auto max-w-xl px-6 lg:mx-0 lg:max-w-none lg:px-0 lg:py-16">
                <div>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gradient-to-r from-rose-500 to-pink-600">
                      <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" />
                      </svg>
                    </span>
                  </div>
                  <div className="mt-6">
                    <p className="text-base font-semibold leading-7 text-rose-600">Mokuro manga reader</p>
                    <h2 className="mt-2 text-3xl font-bold tracking-tight text-gray-900">Read the manga on your shelf without a dictionary tab open.</h2>
                    <p className="mt-4 text-lg text-gray-500">
                      Upload a volume and the text inside every speech bubble becomes readable: furigana over the
                      kanji you have not learned yet, a definition on any word you tap, a translation when a line
                      defeats you.
                    </p>

                    <p className="mt-4 text-lg text-gray-500">
                      The panel that stumped you becomes a flashcard in one tap - picture, sentence and word
                      together, which is why it sticks. Your library stays on your machine.
                    </p>

                    <ul className="mt-4 space-y-2 text-gray-500">
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-rose-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Mokuro OCR</strong>: accurate text extraction from manga panels</span>
                      </li>
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-rose-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Furigana &amp; grammar</strong>: toggle readings, see grammar hints inline</span>
                      </li>
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-rose-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Image flashcards</strong>: capture panel + sentence + vocab in one click</span>
                      </li>
                      <li className="flex items-start">
                        <svg className="h-5 w-5 text-rose-500 mt-0.5 mr-2 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        <span><strong>Self-hosted &amp; open source</strong>: Docker-ready, source on GitHub, privacy-first</span>
                      </li>
                    </ul>

                    {/* Two-option CTA */}
                    <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <a
                        href="/manga-reader"
                        className="flex flex-col items-start rounded-xl border-2 border-rose-200 bg-rose-50 px-5 py-4 hover:border-rose-400 hover:bg-rose-100 transition-colors"
                      >
                        <span className="text-xs font-semibold uppercase tracking-wide text-rose-500 mb-1">Online, no install</span>
                        <span className="text-base font-bold text-gray-900">Online Manga Reader</span>
                        <span className="mt-1 text-sm text-gray-500">Upload images in your browser. OCR &amp; translation via Hanabira server.</span>
                      </a>
                      <a
                        href="/mokuro-reader"
                        className="flex flex-col items-start rounded-xl border-2 border-gray-200 bg-gray-50 px-5 py-4 hover:border-gray-400 hover:bg-gray-100 transition-colors"
                      >
                        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Self-hosted, Docker</span>
                        <span className="text-base font-bold text-gray-900">Self-hosted Mokuro Reader</span>
                        <span className="mt-1 text-sm text-gray-500">Run everything locally. Upload your library and process pages privately.</span>
                      </a>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-3">
                      <a
                        href="https://github.com/tristcoil/hanabira.org_manga_reader"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-base font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                      >
                        <svg className="h-5 w-5 mr-2" fill="currentColor" viewBox="0 0 16 16">
                          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8" />
                        </svg>
                        View on GitHub
                      </a>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-12 sm:mt-16 lg:mt-0 lg:self-center">
                <div className="px-6 lg:px-0">
                  <Image
                    className="transform transition duration-300 ease-in-out hover:scale-105 w-full rounded-xl shadow-xl ring-1 ring-black ring-opacity-5"
                    src={reader_panels}
                    alt="Mokuro manga reader with text extraction and reading interface"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Full toolkit gallery - everything else, one click away */}
        <div className="bg-gray-50 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600 mb-3">Everything else</p>
              <h2 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">More ways to practice, whenever you want them.</h2>
              <p className="mt-4 text-lg text-gray-500">
                Quizzes, flashcards, relation graphs, games, OCR and the open-source stack behind it all -
                every tool is one click away.
              </p>
            </div>
            <div className="mx-auto mt-12 grid max-w-5xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {toolkit.map((tool) => (
                <div
                  key={tool.name}
                  className="group flex flex-col rounded-xl bg-white shadow hover:shadow-lg hover:-translate-y-1 transition-all border border-gray-100 overflow-hidden"
                >
                  {/* Muted thumbnail that comes alive on hover - visuals stay in tier 2 */}
                  <div className="aspect-video w-full overflow-hidden relative border-b border-gray-100 bg-gray-100">
                    {tool.imageStrip ? (
                      <div className="grid grid-cols-3 gap-px h-full">
                        {tool.imageStrip.map((img, i) => (
                          <div key={i} className="relative h-full overflow-hidden">
                            <Image
                              src={img}
                              alt={`${tool.name} screenshot ${i + 1}`}
                              className="w-full h-full object-cover object-top opacity-80 saturate-[.85] group-hover:opacity-100 group-hover:saturate-100 group-hover:scale-105 transition-all duration-300"
                              loading="lazy"
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Image
                        src={tool.image}
                        alt={`${tool.name} screenshot`}
                        className="w-full h-full object-cover object-top opacity-80 saturate-[.85] group-hover:opacity-100 group-hover:saturate-100 group-hover:scale-105 transition-all duration-300"
                        loading="lazy"
                      />
                    )}
                  </div>
                  <div className="flex flex-col flex-1 p-5">
                  <div className="flex items-center gap-2.5">
                    <tool.icon className="h-5 w-5 text-indigo-600 flex-shrink-0" aria-hidden="true" />
                    <h3 className="text-base font-semibold text-gray-900">{tool.name}</h3>
                  </div>
                  <p className="mt-2 text-sm text-gray-600 flex-1">{tool.description}</p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
                    {tool.links.map((link) =>
                      link.external ? (
                        <a
                          key={link.href}
                          href={link.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-indigo-600 hover:text-indigo-800 transition-colors"
                        >
                          {link.label} →
                        </a>
                      ) : (
                        <Link
                          key={link.href}
                          href={link.href}
                          className="text-sm font-medium text-indigo-600 hover:text-indigo-800 transition-colors"
                        >
                          {link.label} →
                        </Link>
                      )
                    )}
                  </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* PROOF - replaces the ironic testimonial wall that used to sit here.
            Twelve joke reviews ("budget version", "mysterious error code",
            "Vatican will be nuclear superpower before this app becomes user
            friendly") read as real bad reviews to anyone who missed the irony.
            The jokes now live on /about, where they read as personality
            instead of evidence. */}
        <div className="bg-white pb-24 pt-24 sm:pt-32">
          <div className="mx-auto max-w-7xl px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600 mb-3">Proof</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
                No testimonials. Just the source code.
              </h2>
            </div>

            <div className="mx-auto mt-16 grid max-w-5xl grid-cols-1 gap-6 sm:grid-cols-3">
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-6">
                <h3 className="text-base font-semibold text-gray-900">Read the code</h3>
                <p className="mt-2 text-sm text-gray-600">
                  Hanabira is open source. If you want to know how a feature works, or whether it
                  works, you can go and look.
                </p>
                <a
                  href="https://github.com/tristcoil/hanabira.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:text-indigo-800 transition-colors"
                >
                  Source on GitHub &rarr;
                </a>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-6">
                <h3 className="text-base font-semibold text-gray-900">No ads, ever</h3>
                <p className="mt-2 text-sm text-gray-600">
                  Free and open source, not funded by advertisers. There is no version of this site where a
                  banner interrupts a study session.
                </p>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-6">
                <h3 className="text-base font-semibold text-gray-900">Take it with you</h3>
                <p className="mt-2 text-sm text-gray-600">
                  Run the whole platform on your own machine with Docker. Your library and your progress do
                  not depend on us staying in business.
                </p>
              </div>
            </div>
          </div>
        </div>
        {/* FAQ */}
        <div className="bg-gradient-to-r from-slate-100 to-slate-200">
          <div className="mx-auto max-w-4xl px-6 py-16 sm:pb-24 sm:pt-20 lg:max-w-7xl lg:px-8 lg:pt-24">
            <h2 className="text-3xl font-bold tracking-tight text-gray-900">FAQ</h2>
            <p className="mt-4 max-w-3xl text-lg text-gray-700">
              The questions we get asked most, answered straight.
            </p>
            <div className="mt-12 grid grid-cols-1 gap-x-6 gap-y-12 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4 lg:gap-x-8 lg:gap-y-16">
              {features.map((feature) => (
                <div key={feature.name}>
                  <div>
                    <span className="flex h-12 w-12 items-center justify-center rounded-md bg-gray-200">
                      <feature.icon className="h-6 w-6 text-gray-900" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-6">
                    <h3 className="text-lg font-medium text-gray-900">{feature.name}</h3>
                    <p className="mt-2 text-base text-gray-700">{feature.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Grammar books */}
        <div className="relative mt-24 sm:mt-32 sm:py-16">
          <div aria-hidden="true" className="hidden sm:block">
            <div className="absolute inset-y-0 left-0 w-1/2 rounded-r-3xl bg-gray-50" />
            <svg className="absolute left-1/2 top-8 -ml-3" width={404} height={392} fill="none" viewBox="0 0 404 392">
              <defs>
                <pattern
                  id="8228f071-bcee-4ec8-905a-2a059a2cc4fb"
                  x={0}
                  y={0}
                  width={20}
                  height={20}
                  patternUnits="userSpaceOnUse"
                >
                  <rect x={0} y={0} width={4} height={4} className="text-gray-200" fill="currentColor" />
                </pattern>
              </defs>
              <rect width={404} height={392} fill="url(#8228f071-bcee-4ec8-905a-2a059a2cc4fb)" />
            </svg>
          </div>
          <div className="mx-auto max-w-md px-6 sm:max-w-3xl lg:max-w-7xl lg:px-8">
            <div className="relative overflow-hidden rounded-2xl bg-blue-500 px-6 py-10 shadow-xl sm:px-12 sm:py-20">
              <div aria-hidden="true" className="absolute inset-0 -mt-72 sm:-mt-32 md:mt-0">
                <svg
                  className="absolute inset-0 h-full w-full"
                  preserveAspectRatio="xMidYMid slice"
                  fill="none"
                  viewBox="0 0 1463 360"
                >
                  <path
                    className="text-blue-400 text-opacity-40"
                    fill="currentColor"
                    d="M-82.673 72l1761.849 472.086-134.327 501.315-1761.85-472.086z"
                  />
                  <path
                    className="text-blue-600 text-opacity-40"
                    fill="currentColor"
                    d="M-217.088 544.086L1544.761 72l134.327 501.316-1761.849 472.086z"
                  />
                </svg>
              </div>
              <div className="relative">
                <div className="sm:text-center">
                  <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    Take the grammar books with you.
                  </h2>
                  <p className="mx-auto mt-6 max-w-2xl text-lg text-blue-100">
                    Every JLPT level from N5 to N1, written out as printable PDFs - grammar, kanji writing
                    and vocabulary. Free to download.
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <Link
                      href="/japanese/grammar-downloads"
                      className="inline-flex items-center rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-blue-700 shadow-sm hover:bg-blue-50 transition-colors"
                    >
                      Download the grammar books →
                    </Link>
                    <Link
                      href="/resources"
                      className="inline-flex items-center rounded-lg border border-white/40 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
                    >
                      See every free resource
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

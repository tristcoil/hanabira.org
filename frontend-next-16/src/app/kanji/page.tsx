import { Metadata } from 'next';
import Link from 'next/link';
import { HomeIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import kanjiData from '@/data/kanjiDataComplete.json';
import joyoSupplement from '@/data/kanjiJoyoSupplement.json';
import KanjiIndex, { IndexKanji } from './KanjiIndex';

interface Reading {
  type: string;
  value: string;
}

interface KanjiEntry {
  literal: string;
  readings: Reading[];
  meanings: string[];
  strokeCount: string | null;
  grade: string | null;
  jlptLevel: string | null;
  frequency: string | null;
  unicode: string | null;
  jlptLevelTanos: string;
}

const coreKanji = kanjiData as KanjiEntry[];
const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];

/** Slim client payload: the tiles plus what search needs. The jōyō kanji
 *  outside the Tanos lists (分, 無, 身…) are searchable but stay out of the
 *  level grids, whose counts are the JLPT lists'. */
function slim(k: KanjiEntry, extra: boolean): IndexKanji {
  return {
    c: k.literal,
    l: k.jlptLevelTanos,
    m: k.meanings.slice(0, 3),
    on: k.readings.filter((r) => r.type === 'ja_on').slice(0, 3).map((r) => r.value),
    kun: k.readings.filter((r) => r.type === 'ja_kun').slice(0, 4).map((r) => r.value),
    s: Number(k.strokeCount) || 0,
    ...(extra ? { x: 1 as const } : {}),
  };
}

export const metadata: Metadata = {
  title: 'All JLPT Kanji - 2,200+ Japanese Characters by Level',
  description:
    'All 2,211 JLPT kanji from N5 to N1. Search by meaning, reading or romaji, or paste text to see its kanji. Every kanji has its readings with real words, audio, stroke order and example sentences.',
  keywords: ['JLPT kanji list', 'all kanji', 'Japanese kanji', 'N5 kanji', 'N4 kanji', 'N3 kanji', 'N2 kanji', 'N1 kanji', 'learn kanji', 'kanji dictionary'],
  openGraph: {
    title: 'All JLPT Kanji - 2,200+ Japanese Characters | Hanabira',
    description: 'All JLPT kanji from N5 to N1, each with its readings, words, audio and stroke order.',
    type: 'website',
    siteName: 'Hanabira',
  },
};

const explore = [
  { href: '/kanji/sound-families', glyph: '青', label: 'Sound families', note: 'Kanji that share a sound part' },
  { href: '/japanese/mix-ups', glyph: '未', label: 'Look-alikes', note: 'Pairs learners confuse' },
  { href: '/japanese/flashcards', glyph: '札', label: 'Kanji flashcards', note: 'Spaced repetition with mnemonics' },
  { href: '/japanese/kanji-quiz', glyph: '問', label: 'Kanji quiz', note: 'Meanings, readings, parts' },
];

export default function KanjiIndexPage() {
  const supplement = (joyoSupplement as KanjiEntry[]).filter((k) => !coreKanji.some((c) => c.literal === k.literal));
  const kanji = [...coreKanji.map((k) => slim(k, false)), ...supplement.map((k) => slim(k, true))];
  const counts = Object.fromEntries(LEVELS.map((l) => [l, coreKanji.filter((k) => k.jlptLevelTanos === l).length]));
  const total = coreKanji.length;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'JLPT Kanji List',
    description: `All ${total.toLocaleString()} JLPT kanji organized by level`,
    numberOfItems: total,
    hasPart: LEVELS.map((level) => ({ '@type': 'ItemList', name: `JLPT ${level} Kanji`, numberOfItems: counts[level] })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <nav className="mb-5" aria-label="Breadcrumb">
            <ol className="flex items-center space-x-1.5 text-sm text-gray-500 dark:text-[#81a1c1]">
              <li>
                <Link href="/" className="flex items-center hover:text-gray-700 dark:hover:text-[#88c0d0] transition-colors" aria-label="Home">
                  <HomeIcon className="w-4 h-4" />
                </Link>
              </li>
              <li><ChevronRightIcon className="w-3.5 h-3.5" /></li>
              <li>
                <Link href="/japanese" className="hover:text-gray-700 dark:hover:text-[#88c0d0] transition-colors">
                  Japanese
                </Link>
              </li>
              <li><ChevronRightIcon className="w-3.5 h-3.5" /></li>
              <li className="text-gray-900 dark:text-[#eceff4] font-medium">Kanji</li>
            </ol>
          </nav>

          <header className="mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-[#eceff4]">All JLPT Kanji</h1>
            <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9] max-w-2xl">
              {total.toLocaleString()} kanji from N5 to N1. Open any of them for the readings that matter, the words that use each one, audio, stroke order and example sentences.
            </p>
          </header>

          <KanjiIndex kanji={kanji} />

          {/* Explore: the rest of the kanji toolkit, one quiet row */}
          <section aria-labelledby="explore" className="mt-12">
            <h2 id="explore" className="text-sm font-medium text-gray-500 dark:text-[#81a1c1] mb-3">
              More ways into kanji
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {explore.map((e) => (
                <Link
                  key={e.href}
                  href={e.href}
                  className="flex items-center gap-3 rounded-lg bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] p-3 hover:border-indigo-300 dark:hover:border-[#88c0d0]/40 transition-colors"
                >
                  <span lang="ja" className="text-2xl text-gray-700 dark:text-[#d8dee9]">{e.glyph}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4]">{e.label}</span>
                    <span className="block text-xs text-gray-500 dark:text-[#81a1c1] truncate">{e.note}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>

          {/* About the levels - plain text for readers and search engines */}
          <section aria-labelledby="about" className="mt-12 max-w-3xl text-sm text-gray-600 dark:text-[#d8dee9] leading-relaxed space-y-3">
            <h2 id="about" className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">About the JLPT kanji levels</h2>
            <p>
              The Japanese Language Proficiency Test (JLPT) has five levels, from N5 for beginners to N1 for near-native reading. The official test publishes no kanji list, so this one follows the
              widely used lists from tanos.co.uk: {counts.N5} kanji at N5, {counts.N4} at N4, {counts.N3} at N3, {counts.N2} at N2 and {counts.N1.toLocaleString()} at N1.
            </p>
            <p>
              N5 and N4 cover the everyday characters of numbers, time, family and places (日, 人, 会, 話). N3 is the turning point toward abstract words and real reading. N2 adds the kanji of news and
              work, and N1 the literary and specialised ones.
            </p>
            <p>
              A kanji is easier to keep when you learn it through words. Each kanji page groups its words by reading, so you see that 生 is せい in 学生 and 先生 but い(きる) in 生きる - and which
              dictionary readings you can safely leave for later.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}

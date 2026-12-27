import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import kanjiData from '@/data/kanjiDataComplete.json';
import joyoSupplement from '@/data/kanjiJoyoSupplement.json';
import BreadcrumbJsonLd from '@/components/BreadcrumbJsonLd';
import AudioButton from '@/components/flashcards/AudioButton';
import { isKanjiIndexable } from '@/lib/kanji-indexable';
import { KanjiSelfStatusPill } from './KanjiUserStatus';
import kanjiSimilarity from '@/data/kanjiSimilarity.json';
import { groupsContaining } from '@/features/mixups/data';
import { familyHref, soundFamilyOf } from '@/features/sound-families/data';
import { ComponentGlyph } from '@/features/sound-families/ComponentGlyph';
import DataCredit from '@/components/DataCredit';
import { getKanjiPage, readingGroups, readingSummary, splitReading } from '@/features/kanji-pages/data';
import type { KpEntry, KpPart } from '@/features/kanji-pages/types';
import KanjiWords from '@/features/kanji-pages/KanjiWords';
import KanjiStrokePlayer from '@/features/kanji-pages/KanjiStrokePlayer';
import { KnownKanjiCaption, PersonalRubyLine } from '@/features/kanji-pages/KanjiWordsKnowledge';
import KanjiKnownDot from '@/features/coverage/KanjiKnownDot';
import KanjiMnemonic from '@/features/kanji-pages/KanjiMnemonic';

const OG_IMAGE = '/img/screenshots/hanabira_kanji_flashcards.png';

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

// The supplement adds the jōyō kanji the Tanos lists leave out (分, 無, 身…);
// its levels are estimated from the Tanos vocabulary, and "" means no listed
// word uses the kanji (scripts/kanji/build-joyo-supplement.mts).
const coreKanji = kanjiData as KanjiEntry[];
const supplementKanji = joyoSupplement as KanjiEntry[];
const allKanji: KanjiEntry[] = [...coreKanji, ...supplementKanji];
const BY_CHAR = new Map(allKanji.map((k) => [k.literal, k]));
const CORE = new Set(coreKanji.map((k) => k.literal));

/** "JLPT N3", or "Jōyō" for a jōyō kanji outside the JLPT lists. */
const levelLabel = (level: string) => (level ? `JLPT ${level}` : 'Jōyō');

/** The kanji before and after this one in its level's study order (the
 *  /kanji grid order); supplement kanji step through the supplement. */
function neighbours(k: KanjiEntry) {
  const pool = (CORE.has(k.literal) ? coreKanji : supplementKanji).filter((x) => x.jlptLevelTanos === k.jlptLevelTanos);
  const i = pool.findIndex((x) => x.literal === k.literal);
  return { prev: pool[i - 1], next: pool[i + 1], index: i + 1, total: pool.length, core: CORE.has(k.literal) };
}

// Built on the first visit, then cached. Building all of them in advance made
// the Docker image 600 MB larger.
export async function generateStaticParams() {
  return [];
}

const textLink = 'text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors';

export async function generateMetadata(props: { params: Promise<{ character: string }> }): Promise<Metadata> {
  const params = await props.params;
  const character = decodeURIComponent(params.character);
  const kanji = BY_CHAR.get(character);
  if (!kanji) return { title: 'Kanji Not Found' };

  const entry = getKanjiPage(character);
  const meanings = kanji.meanings.slice(0, 3).join(', ');
  const level = kanji.jlptLevelTanos;
  const top = entry ? readingGroups(entry).used.slice(0, 2).map((g) => splitReading(g.reading.v).join('')) : [];
  const summary = entry ? readingSummary(entry) : null;

  // the root layout's title template appends "| Hanabira"
  const title = `${kanji.literal} Kanji - ${meanings}${top.length ? ` · ${top.join(', ')}` : ''} | ${levelLabel(level)}`;
  const description = [
    `${kanji.literal} means "${meanings}".`,
    summary,
    entry && entry.w.length ? `${entry.w.length} words by reading with audio${entry.mn ? ', a mnemonic' : ''}, stroke order${entry.ss?.length ? ' and example sentences' : ''}.` : 'Readings and stroke order.',
    `${levelLabel(level)}, ${kanji.strokeCount ?? '?'} strokes.`,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    title,
    description,
    keywords: [
      `${kanji.literal} kanji`,
      `${kanji.literal} meaning`,
      `${kanji.literal} stroke order`,
      `${kanji.literal} reading`,
      ...kanji.meanings.slice(0, 5),
      `${levelLabel(level)} kanji`,
    ],
    openGraph: { title, description, type: 'article', siteName: 'Hanabira', images: [OG_IMAGE] },
    twitter: { card: 'summary_large_image', title, description, images: [OG_IMAGE] },
    alternates: { canonical: `/kanji/${encodeURIComponent(kanji.literal)}` },
    // Pages showing little beyond dictionary fields stay live but out of the
    // index (rule and rationale in lib/kanji-indexable.ts).
    ...(isKanjiIndexable(kanji) ? {} : { robots: { index: false, follow: true } }),
  };
}

/** One component of the kanji: glyph (linked when it has a page), name, role. */
function PartChip({ part }: { part: KpPart }) {
  const target = part.k ? part.o ?? part.c : undefined;
  const glyph = (
    <ComponentGlyph glyph={part.c || 'component'} strokes={part.d && part.box ? { d: part.d, box: part.box } : undefined} className="text-2xl text-gray-900 dark:text-[#eceff4]" />
  );
  return (
    <span className="inline-flex items-center gap-2 rounded-lg border border-gray-200 dark:border-[#4c566a] px-2.5 py-1.5">
      {target ? (
        <Link href={`/kanji/${encodeURIComponent(target)}`} className="relative hover:opacity-70 transition-opacity" aria-label={`Kanji page for ${target}`}>
          {glyph}
          <KanjiKnownDot char={target} className="top-0 -right-1" />
        </Link>
      ) : (
        glyph
      )}
      <span className="flex flex-col leading-tight">
        {part.n && <span className="text-sm text-gray-700 dark:text-[#d8dee9]">{part.n}</span>}
        {part.role && (
          <span className={`text-[10px] ${part.role === 'sound' ? 'text-orange-700 dark:text-[#d08770]' : 'text-gray-500 dark:text-[#81a1c1]'}`}>
            {part.role === 'sound' ? 'sound part' : 'meaning part'}
          </span>
        )}
      </span>
      {part.sub && (
        <span lang="ja" className="text-xs text-gray-400 dark:text-[#81a1c1]" title={`${part.c} is built from ${part.sub.map((s) => s.c || '…').join(' + ')}`}>
          = {part.sub.map((s) => s.c || '…').join(' + ')}
        </span>
      )}
    </span>
  );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="py-4 first:pt-0 last:pb-0 sm:grid sm:grid-cols-[8rem_1fr] sm:gap-4">
      <h3 className="mb-2 sm:mb-0 sm:pt-1.5 text-xs font-medium text-gray-500 dark:text-[#81a1c1]">{label}</h3>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default async function KanjiPage(props: { params: Promise<{ character: string }> }) {
  const params = await props.params;
  const character = decodeURIComponent(params.character);
  const kanji = BY_CHAR.get(character);
  if (!kanji) notFound();

  const entry: KpEntry = getKanjiPage(kanji.literal) ?? { rd: [], w: [] };
  const level = kanji.jlptLevelTanos;
  const meanings = kanji.meanings;
  const summary = readingSummary(entry);
  const nav = neighbours(kanji);

  // Look-alikes: curated Mix-ups first (with the tell a click away), then a
  // few more visual neighbours from the KanjiVG similarity table.
  const mixupMates = new Map<string, { meaning: string; slug: string }>();
  for (const g of groupsContaining(kanji.literal)) {
    for (const m of g.members) {
      if (m.text !== kanji.literal && !mixupMates.has(m.text)) mixupMates.set(m.text, { meaning: m.meaning, slug: g.slug });
    }
  }
  const moreLookalikes = [...((kanjiSimilarity as Record<string, string>)[kanji.literal] ?? '')]
    .filter((ch) => !mixupMates.has(ch) && BY_CHAR.has(ch))
    .slice(0, mixupMates.size ? 4 : 6);

  const soundFamily = soundFamilyOf(kanji.literal);

  const usedShown = (entry.used ?? []).slice(0, 18);
  const usedMore = (entry.used ?? []).slice(18);
  const variantForm = (entry.used ?? []).find((u) => u.as)?.as;
  const hasConnections = !!(entry.parts || entry.used?.length || mixupMates.size || moreLookalikes.length || soundFamily);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LearningResource',
    name: `${kanji.literal} - Japanese Kanji`,
    description: `Japanese kanji ${kanji.literal} meaning ${meanings.join(', ')}. ${levelLabel(level)} character with readings, words, stroke order and example sentences.`,
    learningResourceType: 'Kanji lesson',
    teaches: kanji.literal,
    educationalLevel: levelLabel(level),
    educationalUse: 'JLPT preparation',
    inLanguage: 'ja',
    url: `https://hanabira.org/kanji/${encodeURIComponent(kanji.literal)}`,
    isPartOf: { '@type': 'WebSite', name: 'Hanabira', url: 'https://hanabira.org' },
    publisher: {
      '@type': 'Organization',
      name: 'Hanabira',
      url: 'https://hanabira.org',
      logo: { '@type': 'ImageObject', url: 'https://hanabira.org/hanabira-icon-180.png' },
    },
  };
  const crumbs = [
    { name: 'Home', href: '/' },
    { name: 'Kanji', href: '/kanji' },
    { name: kanji.literal, href: `/kanji/${encodeURIComponent(kanji.literal)}` },
  ];

  const stats: [string, string][] = [
    ['Strokes', kanji.strokeCount ?? '?'],
    ['Level', level || 'Jōyō'],
    ...(kanji.grade ? [['Grade', kanji.grade] as [string, string]] : []),
    ...(kanji.frequency ? [['Frequency', `#${kanji.frequency}`] as [string, string]] : []),
  ];
  const statTint = ['bg-blue-50 dark:bg-[#5e81ac]/30', 'bg-green-50 dark:bg-[#a3be8c]/30', 'bg-purple-50 dark:bg-[#b48ead]/30', 'bg-yellow-50 dark:bg-[#ebcb8b]/30'];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <BreadcrumbJsonLd crumbs={crumbs} />

      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
        <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
          {/* Top bar: back to the index, step through the level */}
          <nav aria-label="Kanji navigation" className="flex items-center justify-between gap-3 text-sm">
            <Link href="/kanji" className="inline-flex items-center gap-1.5 text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors">
              <ArrowLeftIcon className="w-4 h-4" aria-hidden="true" />
              All kanji
            </Link>
            <span className="flex items-center gap-1 text-gray-400 dark:text-[#81a1c1]">
              {nav.prev && (
                <Link href={`/kanji/${encodeURIComponent(nav.prev.literal)}`} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md hover:bg-white dark:hover:bg-[#3b4252] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors" aria-label={`Previous kanji: ${nav.prev.literal}`}>
                  <ChevronLeftIcon className="w-4 h-4" aria-hidden="true" />
                  <span lang="ja" className="text-base">{nav.prev.literal}</span>
                </Link>
              )}
              <span className="text-xs tabular-nums px-1">
                {nav.core && level ? `${level} · ${nav.index} of ${nav.total}` : levelLabel(level)}
              </span>
              {nav.next && (
                <Link href={`/kanji/${encodeURIComponent(nav.next.literal)}`} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md hover:bg-white dark:hover:bg-[#3b4252] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors" aria-label={`Next kanji: ${nav.next.literal}`}>
                  <span lang="ja" className="text-base">{nav.next.literal}</span>
                  <ChevronRightIcon className="w-4 h-4" aria-hidden="true" />
                </Link>
              )}
            </span>
          </nav>

          {/* The kanji: hero + readings with their words */}
          <div className="mt-4 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-4 sm:p-6">
              <div className="md:col-span-1">
                <div className="md:sticky md:top-6 flex flex-col items-center bg-gray-50 dark:bg-[#2e3440] rounded-lg p-5">
                  <div className="relative w-full">
                    <h1 className="text-center">
                      <span lang="ja" className="flex h-40 items-center justify-center text-8xl font-bold text-gray-900 dark:text-[#eceff4]">
                        {kanji.literal}
                      </span>
                      <span className="block mt-1 text-lg font-medium text-gray-700 dark:text-[#d8dee9]">{meanings.slice(0, 3).join(', ')}</span>
                    </h1>
                    <KanjiStrokePlayer character={kanji.literal} audio={entry.ka} />
                  </div>
                  <div className="mt-4 w-full grid grid-cols-2 gap-2 text-xs">
                    {stats.map(([label, value], i) => (
                      <div key={label} className={`${statTint[i]} p-2 rounded`}>
                        <span className="font-semibold text-gray-900 dark:text-[#eceff4]">{label}:</span>{' '}
                        <span className="text-gray-700 dark:text-[#d8dee9]">{value}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 w-full">
                    <KanjiSelfStatusPill character={kanji.literal} inDeck={Boolean(entry.mn)} />
                  </div>
                </div>
              </div>

              <div className="md:col-span-2 min-w-0">
                {summary && <p className="text-sm text-gray-600 dark:text-[#d8dee9]">{summary}</p>}
                {meanings.length > 3 && (
                  <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">Also: {meanings.slice(3, 8).join(', ')}</p>
                )}

                {entry.mn && (
                  <KanjiMnemonic
                    srHeading
                    className="mt-5"
                    meaning={entry.mn.m}
                    reading={entry.mn.r}
                    parts={(entry.mn.p ?? []).map((p) => ({
                      ...p,
                      href: p.c !== kanji.literal && BY_CHAR.has(p.c) ? `/kanji/${encodeURIComponent(p.c)}` : undefined,
                    }))}
                  />
                )}

                <section aria-labelledby="readings" className="mt-6">
                  <h2 id="readings" className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-3">
                    Readings and words
                  </h2>
                  {entry.w.length ? (
                    <KanjiWords ch={kanji.literal} entry={entry} />
                  ) : (
                    <p className="text-sm italic text-gray-500 dark:text-[#81a1c1]">No common words use this kanji yet.</p>
                  )}
                </section>
              </div>
            </div>
          </div>

          {/* Example sentences */}
          {entry.ss?.length ? (
            <section aria-labelledby="sentences" className="mt-6 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg p-4 sm:p-6">
              <h2 id="sentences" className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                In sentences
              </h2>
              <ul className="mt-3 divide-y divide-gray-100 dark:divide-[#4c566a]/60">
                {entry.ss.map((s) => (
                  <li key={s.f} className="py-3 flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <PersonalRubyLine text={s.f} mark={kanji.literal} className="text-lg leading-loose text-gray-900 dark:text-[#eceff4]" />
                      <p className="text-sm italic text-gray-500 dark:text-[#81a1c1]">{s.en}</p>
                    </div>
                    <AudioButton src={s.a} size="sm" label="Play the sentence" />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Parts, relatives and the same character elsewhere */}
          {hasConnections && (
            <section aria-labelledby="connections" className="mt-6 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg p-4 sm:p-6">
              <h2 id="connections" className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-4">
                Parts and relatives
              </h2>
              <div className="divide-y divide-gray-100 dark:divide-[#4c566a]/60">
                {entry.parts && (
                  <Row label="Built from">
                    <div className="flex flex-wrap items-center gap-2">
                      {entry.parts.map((p, i) => (
                        <span key={`${p.c}${i}`} className="contents">
                          {i > 0 && <span className="text-gray-300 dark:text-[#4c566a]" aria-hidden="true">+</span>}
                          <PartChip part={p} />
                        </span>
                      ))}
                    </div>
                  </Row>
                )}

                {soundFamily && (
                  <Row label="Sound family">
                    <Link href={familyHref(soundFamily.id, kanji.literal)} className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-sm group">
                      <ComponentGlyph glyph={soundFamily.glyph} strokes={soundFamily.strokes} className="text-2xl text-gray-900 dark:text-[#eceff4]" />
                      <span lang="ja" className="text-indigo-600 dark:text-[#88c0d0]">{soundFamily.sounds.join('・')}</span>
                      <span className="text-gray-600 dark:text-[#d8dee9] group-hover:text-gray-900 dark:group-hover:text-[#eceff4] transition-colors">
                        {soundFamily.fit === null
                          ? `${kanji.literal} is the sound part of ${soundFamily.size} kanji`
                          : `shares its sound part with ${soundFamily.size - 1} other kanji`}{' '}
                        →
                      </span>
                    </Link>
                  </Row>
                )}

                {usedShown.length > 0 && (
                  <Row
                    label={
                      <>
                        {`Part of ${entry.un ?? entry.used!.length} kanji`}
                        <KnownKanjiCaption chars={(entry.used ?? []).map((u) => u.c)} />
                      </>
                    }
                  >
                    <div className="flex flex-wrap gap-1">
                      {usedShown.map((u) => (
                        <Link
                          key={u.c}
                          href={`/kanji/${encodeURIComponent(u.c)}`}
                          lang="ja"
                          className="relative w-9 h-9 flex items-center justify-center rounded-md text-xl text-gray-800 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                          title={[BY_CHAR.get(u.c)?.meanings[0], u.as ? `written ${u.as} here` : ''].filter(Boolean).join(' · ')}
                        >
                          {u.c}
                          <KanjiKnownDot char={u.c} />
                        </Link>
                      ))}
                    </div>
                    {usedMore.length > 0 && (
                      <details className="group">
                        <summary className="cursor-pointer list-none py-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] group-open:hidden [&::-webkit-details-marker]:hidden">
                          {usedMore.length} more
                        </summary>
                        <div className="flex flex-wrap gap-1">
                          {usedMore.map((u) => (
                            <Link
                              key={u.c}
                              href={`/kanji/${encodeURIComponent(u.c)}`}
                              lang="ja"
                              className="relative w-9 h-9 flex items-center justify-center rounded-md text-xl text-gray-800 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                              title={BY_CHAR.get(u.c)?.meanings[0]}
                            >
                              {u.c}
                              <KanjiKnownDot char={u.c} />
                            </Link>
                          ))}
                        </div>
                      </details>
                    )}
                    {variantForm && (
                      <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
                        Inside other kanji it is often written <span lang="ja" className="text-sm text-gray-700 dark:text-[#d8dee9]">{variantForm}</span>.
                      </p>
                    )}
                  </Row>
                )}

                {(mixupMates.size > 0 || moreLookalikes.length > 0) && (
                  <Row label="Don't confuse with">
                    {mixupMates.size > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {[...mixupMates.entries()].map(([ch, { meaning, slug }]) => (
                          <Link
                            key={ch}
                            href={`/japanese/mix-ups/${slug}`}
                            className="relative inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
                            title={`How to tell ${kanji.literal} and ${ch} apart`}
                          >
                            <KanjiKnownDot char={ch} />
                            <span className="text-xl text-gray-900 dark:text-[#eceff4]" lang="ja">{ch}</span>
                            <span className="text-sm text-gray-600 dark:text-[#d8dee9]">{meaning}</span>
                            <span className="text-xs text-indigo-600 dark:text-[#88c0d0]">→</span>
                          </Link>
                        ))}
                      </div>
                    )}
                    {moreLookalikes.length > 0 && (
                      <p className={`${mixupMates.size ? 'mt-2 ' : 'pt-1.5 '}text-sm text-gray-500 dark:text-[#81a1c1]`}>
                        {mixupMates.size > 0 ? 'Also looks like ' : 'Looks like '}
                        {moreLookalikes.map((ch, i) => (
                          <span key={ch}>
                            {i > 0 && ' '}
                            <Link href={`/kanji/${encodeURIComponent(ch)}`} lang="ja" className="relative text-base text-gray-700 dark:text-[#d8dee9] hover:text-indigo-600 dark:hover:text-[#88c0d0]" title={BY_CHAR.get(ch)?.meanings[0]}>
                              {ch}
                              <KanjiKnownDot char={ch} className="top-0 -right-1.5" />
                            </Link>
                          </span>
                        ))}
                      </p>
                    )}
                  </Row>
                )}

              </div>
            </section>
          )}

          {/* Step on through the level */}
          <nav aria-label="More kanji" className="mt-6 grid grid-cols-2 gap-3">
            {nav.prev ? (
              <Link href={`/kanji/${encodeURIComponent(nav.prev.literal)}`} className="flex items-center gap-3 rounded-lg bg-white dark:bg-[#3b4252] shadow-sm dark:border dark:border-[#4c566a] p-3 hover:shadow transition-all">
                <ChevronLeftIcon className="w-4 h-4 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
                <span lang="ja" className="text-2xl text-gray-900 dark:text-[#eceff4]">{nav.prev.literal}</span>
                <span className="min-w-0 truncate text-sm text-gray-500 dark:text-[#81a1c1]">{nav.prev.meanings[0]}</span>
              </Link>
            ) : (
              <span />
            )}
            {nav.next && (
              <Link href={`/kanji/${encodeURIComponent(nav.next.literal)}`} className="flex items-center justify-end gap-3 rounded-lg bg-white dark:bg-[#3b4252] shadow-sm dark:border dark:border-[#4c566a] p-3 hover:shadow transition-all">
                <span className="min-w-0 truncate text-sm text-gray-500 dark:text-[#81a1c1]">{nav.next.meanings[0]}</span>
                <span lang="ja" className="text-2xl text-gray-900 dark:text-[#eceff4]">{nav.next.literal}</span>
                <ChevronRightIcon className="w-4 h-4 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
              </Link>
            )}
          </nav>
          <p className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
            <Link href={level ? `/kanji#${level}` : '/kanji'} className={textLink}>
              All {level ? `${level} ` : ''}kanji
            </Link>
            {nav.core && level && (
              <a href={`/downloads/pdf/hanabira_jlpt_${level.toLowerCase()}_kanji_writing.pdf`} download className={`inline-flex items-center gap-1 ${textLink}`}>
                <ArrowDownTrayIcon className="w-3.5 h-3.5" aria-hidden="true" />
                {level} writing sheets (PDF)
              </a>
            )}
            <Link href="/japanese/kanji-quiz" className={textLink}>
              Kanji quiz
            </Link>
          </p>

          <div className="mt-10 space-y-1">
            <DataCredit what="Readings, meanings, words and parts" sources={['kanjidic', 'jmdict', 'kanjivg']} own />
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              JLPT levels and word lists from{' '}
              <a href="https://www.tanos.co.uk/jlpt/" target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2">
                tanos.co.uk
              </a>
              . Mnemonics are written by Hanabira. Audio is AI-generated.
            </p>
          </div>
        </main>
      </div>
    </>
  );
}

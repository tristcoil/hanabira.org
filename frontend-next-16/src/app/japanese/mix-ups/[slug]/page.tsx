import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import strokesJson from "@/data/mixups/strokes.json";
import PlayButton from "@/components/mixups/PlayButton";
import HeroStage from "@/components/mixups/HeroStage";
import WordHero from "@/components/mixups/WordHero";
import { kyokasho, mincho } from "@/components/mixups/fonts";
import WebFontLink from "@/components/WebFontLink";
import { Furi } from "@/components/quiz/Furi";
import { stripRuby } from "@/features/mixups/ruby";
import {
  FAMILY_META,
  GENERATED,
  groupBySlug,
  groupsContaining,
  imageOf,
  levelOf,
  memberLabel,
  pairTitle,
  readingsOf,
  wordClipOf,
  wordFacts,
} from "@/features/mixups/data";
import GroupHero from "./GroupHero";
import WheelsShell from "@/features/wheels/WheelsShell";

const STROKES = strokesJson as Record<string, string[]>;

// Contrasting pastel tints for the member panels (paired-panel rule).
const TINTS = [
  "bg-blue-50 dark:bg-[#5e81ac]/30",
  "bg-green-50 dark:bg-[#a3be8c]/30",
  "bg-orange-50 dark:bg-[#d08770]/30",
  "bg-purple-50 dark:bg-[#b48ead]/30",
];

// Built on the first visit, then cached. Building all of them in advance made
// the Docker image 60 MB larger.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await props.params;
  const g = groupBySlug(slug);
  if (!g) return { title: "Japanese Mix-ups" };
  const meanings = g.members.map((m) => m.meaning.split(",")[0]).join(" vs ");
  const title =
    g.family === "kanji"
      ? `${pairTitle(g)} (${meanings}) - How to Tell These Kanji Apart`
      : g.family === "dokei"
        ? `${pairTitle(g)} (${meanings}) - Two Readings of ${g.members[0].text}`
        : `${pairTitle(g)} (${meanings}) - What's the Difference?`;
  const description =
    `${g.tell} With example words, audio and a quick drill.`.slice(0, 160);
  return {
    title,
    description,
    alternates: { canonical: `/japanese/mix-ups/${g.slug}` },
    openGraph: {
      title: `${pairTitle(g)}: how to tell them apart`,
      description,
      type: "article",
      siteName: "Hanabira",
    },
  };
}

export default async function MixupGroupPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const group = groupBySlug(slug);
  if (!group) notFound();

  const level = levelOf(group);
  const isKanji = group.family === "kanji";
  const diff = GENERATED.diff[group.slug] ?? {};
  const kanjiChars = [
    ...new Set(
      group.members
        .flatMap((m) => [...m.text])
        .filter((ch) => /[一-龯々]/.test(ch)),
    ),
  ].slice(0, 8);
  const photos = group.members
    .map((m) => imageOf(group, m))
    .filter((ph): ph is NonNullable<typeof ph> => !!ph);
  const related = [
    ...new Map(
      group.members
        .flatMap((m) => groupsContaining(m.text))
        .filter((g) => g.slug !== group.slug)
        .map((g) => [g.slug, g]),
    ).values(),
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: `What is the difference between ${group.members.map((m) => memberLabel(group, m)).join(" and ")}?`,
        acceptedAnswer: {
          "@type": "Answer",
          text: `${group.tell} ${group.members.map((m) => `${memberLabel(group, m)} means "${m.meaning}".`).join(" ")}`,
        },
      },
    ],
  };

  return (
    <WheelsShell active="mixups">
      {/* Server-rendered: link the display faces so they are there at first paint. */}
      <WebFontLink font={mincho} />
      <WebFontLink font={kyokasho} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <main className="max-w-3xl">
        <Link
          href="/japanese/mix-ups"
          className="inline-flex items-center text-sm text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
        >
          <ChevronLeftIcon className="w-4 h-4 mr-1" />
          Mix-ups
        </Link>

        <h1
          className={`mt-3 text-2xl font-bold text-gray-900 dark:text-[#eceff4] ${mincho.className}`}
          lang="ja"
        >
          {pairTitle(group)}
        </h1>
        <p className="mt-0.5 text-sm text-gray-500 dark:text-[#81a1c1]">
          {FAMILY_META[group.family].label} · {level}
        </p>

        {/* Bonsai 1 + 2: the glyphs and the one thing to remember (+ the drill, which replaces them) */}
        <GroupHero
          slug={group.slug}
          tell={group.tell}
          strokes={
            isKanji
              ? Object.fromEntries(
                  group.members.map((m) => [m.text, STROKES[m.text] ?? []]),
                )
              : {}
          }
          visual={
            <HeroStage
              kind={isKanji ? "kanji" : "word"}
              members={group.members.map((m) => ({
                text: m.text,
                meaning: m.meaning,
                paths: STROKES[m.text] ?? [],
                diff: diff[m.text] ?? [],
              }))}
            >
              {!isKanji && <WordHero group={group} />}
            </HeroStage>
          }
        >
          {/* Bonsai 3: each member on its own tint */}
          <section className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {group.members.map((m, i) => {
              const r = isKanji
                ? readingsOf(m.text)
                : { on: [], kun: m.reading ? [m.reading] : [] };
              const photo = imageOf(group, m);
              return (
                <div
                  key={`${m.text}${m.reading ?? ""}`}
                  className={`group rounded-lg overflow-hidden ${TINTS[i % TINTS.length]}`}
                >
                  {/* Dormant until pointed at: the word stays the bonsai. */}
                  {photo && (
                    <img
                      src={photo.src}
                      alt={photo.alt}
                      loading="lazy"
                      className="w-full aspect-[5/2] object-cover opacity-80 saturate-[.85] dark:brightness-[.8] transition-all duration-300 group-hover:opacity-100 group-hover:saturate-100"
                    />
                  )}
                  <div className="p-4">
                    <div className="flex items-baseline gap-3">
                      <span
                        className={`text-4xl text-gray-900 dark:text-[#eceff4] ${mincho.className} font-bold`}
                        lang="ja"
                      >
                        {m.text}
                      </span>
                      <span className="text-base font-semibold text-gray-800 dark:text-[#eceff4]">
                        {m.meaning}
                      </span>
                    </div>
                    {(r.on.length > 0 || r.kun.length > 0) && (
                      <p
                        className="mt-1 flex items-center gap-1 text-xs text-gray-600 dark:text-[#d8dee9]"
                        lang="ja"
                      >
                        {[...r.on, ...r.kun].join("・")}
                        {wordClipOf(m) && (
                          <PlayButton
                            src={wordClipOf(m)!}
                            label={`${m.text} (${m.reading})`}
                          />
                        )}
                      </p>
                    )}
                    <p className="mt-2 text-sm text-gray-700 dark:text-[#d8dee9]">
                      {m.hook}
                    </p>
                    {(m.sentences ?? []).length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {m.sentences!.map((snt) => {
                          const audio = GENERATED.audio[stripRuby(snt.jp)];
                          return (
                            <li
                              key={snt.jp}
                              className="flex items-start justify-between gap-2"
                            >
                              <span className="min-w-0">
                                <span
                                  className="block text-base leading-relaxed text-gray-900 dark:text-[#eceff4]"
                                  lang="ja"
                                >
                                  <Furi text={snt.jp} />
                                </span>
                                <span className="block text-xs text-gray-600 dark:text-[#d8dee9]">
                                  {snt.en}
                                </span>
                              </span>
                              {audio && (
                                <PlayButton
                                  src={audio}
                                  label={stripRuby(snt.jp)}
                                />
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <ul className="mt-3 space-y-1.5">
                      {m.examples.map((word) => {
                        const w = wordFacts(word);
                        if (!w) return null;
                        return (
                          <li
                            key={word}
                            className="flex items-center justify-between gap-2 text-sm"
                          >
                            <span className="min-w-0">
                              <span
                                className="font-medium text-gray-900 dark:text-[#eceff4]"
                                lang="ja"
                              >
                                {w.word}
                              </span>
                              <span
                                className="ml-1.5 text-gray-500 dark:text-[#81a1c1]"
                                lang="ja"
                              >
                                {w.kana}
                              </span>
                              <span className="block text-xs text-gray-600 dark:text-[#d8dee9] line-clamp-1">
                                {w.english}
                              </span>
                            </span>
                            {w.audio && (
                              <PlayButton src={w.audio} label={w.word} />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Deferred: notes, neighbours, sources */}
          <details className="group mt-6 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg">
            <summary className="cursor-pointer list-none px-5 sm:px-6 py-4 flex items-center justify-between text-sm font-medium text-gray-700 dark:text-[#d8dee9]">
              More about {pairTitle(group)}
              <span
                className="text-gray-400 dark:text-[#81a1c1] transition-transform group-open:rotate-180"
                aria-hidden="true"
              >
                ▾
              </span>
            </summary>
            <div className="px-5 sm:px-6 pb-5 space-y-4 text-sm text-gray-700 dark:text-[#d8dee9]">
              {group.note && <p>{group.note}</p>}
              {related.length > 0 && (
                <div>
                  <p className="font-semibold text-gray-900 dark:text-[#eceff4]">
                    Also mixed up with
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {related.map((g) => (
                      <Link
                        key={g.slug}
                        href={`/japanese/mix-ups/${g.slug}`}
                        lang="ja"
                        className="inline-flex items-center px-2.5 py-1 rounded-md text-sm border border-gray-200 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                      >
                        {pairTitle(g)}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <p className="font-semibold text-gray-900 dark:text-[#eceff4]">
                  Kanji pages
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {kanjiChars.map((ch) => (
                    <Link
                      key={ch}
                      href={`/kanji/${encodeURIComponent(ch)}`}
                      lang="ja"
                      className="inline-flex items-center px-2.5 py-1 rounded-md text-sm border border-gray-200 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                    >
                      {ch} →
                    </Link>
                  ))}
                </div>
              </div>
              <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                {isKanji ? (
                  <>
                    Stroke data:{" "}
                    <a
                      href="https://kanjivg.tagaini.net"
                      className="underline hover:text-indigo-600 dark:hover:text-[#88c0d0]"
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      KanjiVG
                    </a>{" "}
                    by Ulrich Apel (CC BY-SA 3.0). Readings: KANJIDIC (EDRDG, CC
                    BY-SA). Example words from the JLPT vocabulary lists.
                  </>
                ) : (
                  <>
                    Pitch accent: Kanjium (CC BY-SA 4.0), Tokyo standard.
                    {group.family === "dojikun" &&
                      " Usage follows the Agency for Cultural Affairs report 「異字同訓」の漢字の使い分け例 (2014); explanations are ours."}
                  </>
                )}{" "}
                {photos.length > 0 && (
                  <>
                    Photography:{" "}
                    {photos.map((ph, n) => (
                      <Fragment key={ph.src}>
                        {n > 0 && ", "}
                        <a
                          href={ph.creditUrl}
                          className="underline hover:text-indigo-600 dark:hover:text-[#88c0d0]"
                          rel="noopener noreferrer"
                          target="_blank"
                        >
                          Photo by {ph.credit} on Unsplash
                        </a>
                      </Fragment>
                    ))}
                    .{" "}
                  </>
                )}
                Audio is AI-generated.
              </p>
            </div>
          </details>
        </GroupHero>
      </main>
    </WheelsShell>
  );
}

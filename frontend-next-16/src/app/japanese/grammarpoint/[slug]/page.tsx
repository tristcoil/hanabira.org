// pages/GrammarPoint.tsx

import GuidedPathCallout from "@/components/GuidedPathCallout";
import { canonicalGrammarSlug } from "@/lib/grammar-slug";
import { QuestionMarkCircleIcon } from "@heroicons/react/24/outline";
import { Metadata } from "next";
import { cache } from "react";
import fs from "fs";
import path from "path";
import Link from "next/link";
import MarkdownContent from "@/components-markdown/MarkdownContent";
import GrammarBreadcrumb from "@/components/GrammarBreadcrumb";
import type { QuizItem } from "@/components/GrammarQuiz";
import type { ClozeItem } from "@/components/GrammarCloze";
import JapaneseExampleList from "@/components/JapaneseExampleList";
import GrammarPractice from "@/features/grammarpoint/GrammarPractice";
import GrammarLinkStateDot from "@/features/grammarpoint/GrammarLinkStateDot";
import MoreGrammarExamples from "@/features/grammarpoint/MoreGrammarExamples";
import SignedInEncounters from "@/features/grammarpoint/SignedInEncounters";
import { slimIchiranParagraph, type SegToken } from "@/utils/readingSegmentation";
import GrammarToolbar from "@/components/GrammarToolbar";
import GrammarTableOfContents from "@/components/GrammarTableOfContents";
import DemoCallout from "@/components/DemoCallout";
//import GrammarExplanations from "@/components/GrammarExplanations";

type GrammarPointProps = {
  params: Promise<{ slug: string }>;
};

// Authored cloze (fill-in-the-blank) items, keyed by grammar title.
const getClozeItems = cache((title: string): ClozeItem[] => {
  try {
    const file = path.join(process.cwd(), "content", "cloze_grammar_japanese.json");
    const data = JSON.parse(fs.readFileSync(file, "utf8")) as {
      title: string;
      cloze: ClozeItem[];
    }[];
    return data.find((e) => e.title === title)?.cloze ?? [];
  } catch {
    return [];
  }
});

// Authored interactive-quiz items, keyed by grammar title. Read once per request.
const getQuizItems = cache((title: string): QuizItem[] => {
  try {
    const file = path.join(process.cwd(), "content", "quiz_grammar_japanese.json");
    const data = JSON.parse(fs.readFileSync(file, "utf8")) as {
      title: string;
      quiz: QuizItem[];
    }[];
    return data.find((e) => e.title === title)?.quiz ?? [];
  } catch {
    return [];
  }
});

// Authored FAQ, keyed by grammar title. Rendered on the page AND mirrored in
// FAQPage JSON-LD below - the two must stay in sync, so both read this one file.
const getFaqItems = cache((title: string): { q: string; a: string }[] => {
  try {
    const file = path.join(process.cwd(), "content", "faq_grammar_japanese.json");
    const data = JSON.parse(fs.readFileSync(file, "utf8")) as {
      title: string;
      faq: { q: string; a: string }[];
    }[];
    return data.find((e) => e.title === title)?.faq ?? [];
  } catch {
    return [];
  }
});

// Authored "easily confused with" cross-links, keyed by grammar title. Each
// target is a verified canonical grammar-point title.
const getSimilarGrammar = cache((title: string): string[] => {
  try {
    const file = path.join(process.cwd(), "content", "similar_grammar_japanese.json");
    const data = JSON.parse(fs.readFileSync(file, "utf8")) as {
      title: string;
      similar: string[];
    }[];
    return data.find((e) => e.title === title)?.similar ?? [];
  } catch {
    return [];
  }
});

// "X vs Y" comparison pages that involve this grammar point.
const getComparisonsFor = cache(
  (title: string): { slug: string; otherTerm: string }[] => {
    try {
      const file = path.join(process.cwd(), "content", "grammar_comparisons_japanese.json");
      const data = JSON.parse(fs.readFileSync(file, "utf8")) as {
        slug: string;
        a: { title: string; term: string };
        b: { title: string; term: string };
      }[];
      const out: { slug: string; otherTerm: string }[] = [];
      for (const c of data) {
        if (c.a.title === title) out.push({ slug: c.slug, otherTerm: c.b.term });
        else if (c.b.title === title) out.push({ slug: c.slug, otherTerm: c.a.term });
      }
      return out;
    } catch {
      return [];
    }
  }
);

const apiBase = () =>
  process.env.REACT_APP_HOST_IP
    ? `http://${process.env.REACT_APP_HOST_IP}:8000`
    : `http://127.0.0.1:8000`;

// Build a grammar-point URL slug the same way the grammar list pages do.
function encodeTitle(title: string): string {
  return encodeURIComponent(title.replace(/\//g, "-"));
}

// Extract the core Japanese term from a grammar title (drop romaji, POS labels,
// tildes, punctuation) for use in external dictionary/example-sentence lookups.
function grammarTerm(title: string): string {
  return title
    .replace(/\([^)]*\)/g, "")
    .replace(/[～〜]/g, "")
    .replace(/\b(Verb|Noun|Adjective|Adj)\b/gi, "")
    .replace(/[。、？！]/g, "")
    .replace(/\s+/g, "")
    .trim();
}

// Fetch grammar details once per request. React's cache() dedupes the call so
// generateMetadata and the page render share a single e-api request.
const getGrammarDetails = cache(async (title: string) => {
  const res = await fetch(`${apiBase()}/e-api/v1/grammar-details`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title }),
    next: { revalidate: 86400 },
  });

  if (!res.ok) {
    return null;
  }

  const data = await res.json();
  return data.grammar as GrammarDetails | null;
});

// All grammar titles for a JLPT level. Cached/deduped; falls back to [].
const getGrammarTitles = cache(async (pTag: string): Promise<string[]> => {
  try {
    const res = await fetch(
      `${apiBase()}/e-api/v1/grammar-titles?p_tag=${pTag}`,
      { next: { revalidate: 86400 } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.titles) ? data.titles : [];
  } catch {
    return [];
  }
});

// URL slugs spell "/" as "-" (canonicalGrammarSlug), but grammar-details
// matches titles exactly, so the points whose titles contain "/" (e.g.
// "～ても/でも (〜te mo/demo)") resolved to nothing and soft-404ed. When the
// slug's spelling finds nothing, find the real title in the JLPT level lists
// (already cached) and fetch that. Shared by generateMetadata and the page.
const JLPT_TAGS = ["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"];

const resolveGrammar = cache(
  async (decodedTitle: string): Promise<{ title: string; details: GrammarDetails | null }> => {
    const direct = await getGrammarDetails(decodedTitle);
    if (direct || !decodedTitle.includes("-")) return { title: decodedTitle, details: direct };
    for (const tag of JLPT_TAGS) {
      const real = (await getGrammarTitles(tag)).find(
        (t) => t.includes("/") && t.replace(/\//g, "-") === decodedTitle
      );
      if (real) return { title: real, details: await getGrammarDetails(real) };
    }
    return { title: decodedTitle, details: null };
  }
);

// Ichiran segmentation of each example sentence, precomputed at ISR render
// (cached a day, like the reading page) so signed-in learners can tap words
// without a client round-trip. An example ichiran cannot segment gets null
// and keeps its plain line.
const getExampleSegments = cache(
  async (sentences: string[]): Promise<(SegToken[] | null)[]> =>
    Promise.all(
      sentences.map(async (text) => {
        if (!text) return null;
        try {
          const res = await fetch(`${apiBase()}/i-api/v1/ichiran`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, format: "full" }),
            next: { revalidate: 86400 },
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) return null;
          return slimIchiranParagraph(await res.json());
        } catch {
          return null;
        }
      })
    )
);

// Pick related grammar points: the next `max` siblings in the same level,
// wrapping around. The ring topology spreads internal links evenly so every
// page receives inbound links (good for crawl depth + PageRank flow).
function getRelatedTitles(all: string[], current: string, max = 10): string[] {
  const others = all.filter((t) => t !== current);
  if (others.length <= max) return others;
  const idx = all.indexOf(current);
  if (idx === -1) return others.slice(0, max);
  const related: string[] = [];
  for (let i = 1; related.length < max && i < all.length; i++) {
    const candidate = all[(idx + i) % all.length];
    if (candidate !== current) related.push(candidate);
  }
  return related;
}

// On-demand ISR: pages are NOT pre-rendered at build (the DB is unreachable
// during build while seeding). Each page is generated on its first request -
// when the DB is up - then cached and served statically, revalidated daily.
// This avoids baking "not found" pages from a build-time DB outage.
export const revalidate = 86400;

// Build a unique, click-worthy meta description from the real grammar meaning.
function buildDescription(decodedTitle: string, g: GrammarDetails | null): string {
  if (g?.short_explanation) {
    const base = `${decodedTitle} - ${g.short_explanation}`.replace(/\s+/g, " ").trim();
    const full = `${base} Example sentences with audio, romaji & English translation. JLPT Japanese grammar.`;
    return full.length > 160 ? `${full.slice(0, 157).trimEnd()}…` : full;
  }
  return `Learn the Japanese grammar point "${decodedTitle}": meaning, formation, and example sentences with audio, romaji and English translations.`;
}

// Generate dynamic metadata
export async function generateMetadata(props: GrammarPointProps): Promise<Metadata> {
  const params = await props.params;
  const { title: decodedTitle, details: grammarDetails } = await resolveGrammar(
    params.slug ? decodeURIComponent(params.slug) : ""
  );

  // No grammar point resolved (genuinely missing, or the DB was unreachable for
  // this on-demand render). Keep the URL out of the index instead of serving a
  // thin "not found" page with a 200 (a soft-404). noindex - rather than a hard
  // notFound() - avoids ISR caching a 404 for a real page during a transient DB
  // outage; once the DB is back, revalidation restores a normal indexable page.
  // Canonicalize to the spelling the sitemap and internal links use. Echoing
  // the request slug back produced a minimally-encoded href that disagreed with
  // both of them (see canonicalGrammarSlug).
  const canonicalSlug = canonicalGrammarSlug(params.slug ?? "");

  if (!grammarDetails) {
    return {
      title: `${decodedTitle} – Japanese Grammar`,
      robots: { index: false, follow: false },
      alternates: { canonical: `/japanese/grammarpoint/${canonicalSlug}` },
    };
  }

  return {
    title: `${decodedTitle} – Meaning, Examples & Usage`,
    description: buildDescription(decodedTitle, grammarDetails),
    alternates: {
      canonical: `/japanese/grammarpoint/${canonicalSlug}`,
    },
  };
}

export default async function GrammarPoint(props: GrammarPointProps) {
  const params = await props.params;
  let decodedTitle = params.slug ? decodeURIComponent(params.slug) : "";
  // Same single spelling generateMetadata declares canonical, so the JSON-LD
  // url and the breadcrumb agree with the canonical tag.
  const canonicalSlug = canonicalGrammarSlug(params.slug ?? "");

  const resolved = await resolveGrammar(decodedTitle);
  const grammarDetails = resolved.details;
  decodedTitle = resolved.title;
  const exampleSegments = grammarDetails
    ? await getExampleSegments(grammarDetails.examples.map((e) => e.jp))
    : undefined;

  // Related grammar points from the same JLPT level for internal linking.
  const levelTag = grammarDetails?.p_tag;
  const levelTitles = levelTag ? await getGrammarTitles(levelTag) : [];
  const relatedTitles = getRelatedTitles(levelTitles, grammarDetails?.title ?? decodedTitle);
  const levelLabel = levelTag?.replace("JLPT_", "");

  // Authored interactive quiz for this point (empty for points not yet covered).
  const quizItems = getQuizItems(grammarDetails?.title ?? decodedTitle);

  // Authored fill-in-the-blank (cloze) items.
  const clozeItems = getClozeItems(grammarDetails?.title ?? decodedTitle);

  // "Easily confused with" cross-links to confusable grammar points.
  const similarTitles = getSimilarGrammar(grammarDetails?.title ?? decodedTitle);

  // Core Japanese term for external dictionary / example-sentence references.
  const term = grammarTerm(grammarDetails?.title ?? decodedTitle);

  // "X vs Y" comparison pages involving this point.
  const comparisons = getComparisonsFor(grammarDetails?.title ?? decodedTitle);

  // Authored FAQ for this point (empty for points not yet covered).
  const faqItems = getFaqItems(grammarDetails?.title ?? decodedTitle);

  // Previous / next grammar point within the same JLPT level.
  const levelIndex = grammarDetails ? levelTitles.indexOf(grammarDetails.title) : -1;
  const prevTitle = levelIndex > 0 ? levelTitles[levelIndex - 1] : null;
  const nextTitle =
    levelIndex >= 0 && levelIndex < levelTitles.length - 1 ? levelTitles[levelIndex + 1] : null;

  const jsonLd = grammarDetails
    ? {
        "@context": "https://schema.org",
        "@type": "LearningResource",
        name: decodedTitle,
        description: grammarDetails.short_explanation,
        learningResourceType: "Grammar lesson",
        teaches: decodedTitle,
        inLanguage: "ja",
        educationalUse: "JLPT preparation",
        educationalLevel: levelLabel ? `JLPT ${levelLabel}` : undefined,
        url: `https://hanabira.org/japanese/grammarpoint/${canonicalSlug}`,
        isPartOf: {
          "@type": "WebSite",
          name: "Hanabira",
          url: "https://hanabira.org",
        },
        publisher: {
          "@type": "Organization",
          name: "Hanabira",
          url: "https://hanabira.org",
          logo: {
            "@type": "ImageObject",
            url: "https://hanabira.org/hanabira-icon-180.png",
          },
        },
      }
    : null;

  // FAQPage schema, mirroring the visible FAQ section rendered below. Emitted
  // only when this point actually has authored questions, so we never claim a
  // rich result for an empty section.
  const faqJsonLd =
    faqItems.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqItems.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }
      : null;

  // Breadcrumb trail (Home › JLPT grammar list › this point). GrammarBreadcrumb
  // renders both the visible trail and the matching BreadcrumbList JSON-LD.
  const crumbs = [
    { name: "Home", href: "/" },
    {
      name: levelLabel ? `JLPT ${levelLabel} Grammar` : "Japanese Grammar",
      href: levelLabel
        ? `/japanese/grammarlist?level=${levelLabel}`
        : "/japanese/grammarlist",
    },
    { name: decodedTitle, href: `/japanese/grammarpoint/${canonicalSlug}` },
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-nord0 transition-colors">
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
      )}
      <div className="container mx-auto px-1 py-4">
        <GrammarBreadcrumb crumbs={crumbs} />

        <GuidedPathCallout className="mt-3" />

        <div className="bg-gradient-to-br from-blue-50 to-gray-100 dark:from-nord1 dark:to-nord2 shadow-lg rounded-xl p-2 md:p-2 mt-4 transition-colors">
          {/* <h1 className="text-2xl md:text-3xl font-bold text-gray-600 mb-4">
            Japanese JLPT Grammar Point
            <br />
            <span className="text-blue-600">{decodedTitle}</span>
          </h1> */}

          {grammarDetails ? (
            <div className="lg:flex lg:gap-6">
              {/* Sticky scroll-spy table of contents (lesson sections) */}
              <GrammarTableOfContents contentId="grammar-lesson" />

              <div id="grammar-main" className="flex-1 min-w-0">
              <GrammarExplanations
                grammarDetails={grammarDetails}
                levelLabel={levelLabel}
                slug={params.slug}
                exampleSegments={exampleSegments}
              />

              {/* Detailed Grammar Notes */}
              <div className="bg-white dark:bg-nord1 shadow-md rounded-lg p-2 md:p-2 mt-6 transition-colors">
                <h2 className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-3">
                  Detailed Grammar Notes
                </h2>
                <div id="grammar-lesson">
                  <MarkdownContent lang="jap" slug={params.slug} />
                </div>
              </div>

              {/* Interactive practice quiz + fill-in-the-blank (cloze), both
                  authored; first-try answers are grammar practice evidence */}
              <GrammarPractice
                title={grammarDetails.title}
                p_tag={grammarDetails.p_tag}
                s_tag={grammarDetails.s_tag}
                quizItems={quizItems}
                clozeItems={clozeItems}
              />

              {/* Easily confused with - semantic cross-links to confusable points */}
              {(similarTitles.length > 0 || comparisons.length > 0) && (
                <section className="bg-white dark:bg-nord1 shadow-md rounded-lg p-2 md:p-3 mt-6 transition-colors">
                  <h2 className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-1">
                    Easily Confused With
                  </h2>
                  <p className="text-xs text-gray-400 dark:text-nord4/70 mb-3">
                    Grammar points learners often mix up with this one - compare the nuances.
                  </p>

                  {comparisons.length > 0 && (
                    <div className="mb-3">
                      <p className="text-sm font-semibold text-gray-800 dark:text-nord6 mb-2">
                        Side-by-side comparisons
                      </p>
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {comparisons.map((cmp) => (
                          <li key={cmp.slug}>
                            <Link
                              href={`/japanese/grammar-compare/${cmp.slug}`}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-emerald-50 dark:bg-[#a3be8c]/10 border border-emerald-200 dark:border-[#a3be8c]/30 text-gray-800 dark:text-nord6 hover:bg-emerald-100 dark:hover:bg-[#a3be8c]/20 transition-colors"
                            >
                              <span>{term} vs {cmp.otherTerm}</span>
                              <span aria-hidden className="text-emerald-600 dark:text-[#a3be8c]">⇄</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {similarTitles.map((title) => (
                      <li key={title}>
                        <Link
                          href={`/japanese/grammarpoint/${encodeTitle(title)}`}
                          className="relative flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-amber-50 dark:bg-[#ebcb8b]/10 border border-amber-200 dark:border-[#ebcb8b]/30 text-gray-800 dark:text-nord6 hover:bg-amber-100 dark:hover:bg-[#ebcb8b]/20 transition-colors"
                        >
                          <span>{title}</span>
                          <span aria-hidden className="text-amber-600 dark:text-[#ebcb8b]">→</span>
                          <GrammarLinkStateDot title={title} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Practice in context - funnel into reading practice + the parser */}
              <section className="bg-gradient-to-br from-blue-50 to-emerald-50 dark:from-nord2 dark:to-nord1 shadow-md rounded-lg p-3 md:p-4 mt-6 transition-colors">
                <h2 className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-1">
                  Practice This Grammar in Context
                </h2>
                <p className="text-sm text-gray-600 dark:text-nord4 mb-3">
                  See how it works in real Japanese, then analyze your own sentences.
                </p>
                {/* where you met this pattern + bank sentences you can read (signed in) */}
                <SignedInEncounters title={grammarDetails.title} />
                <MoreGrammarExamples title={grammarDetails.title} className="mb-3" />
                <DemoCallout lang="ja" />
                <div className="flex flex-col sm:flex-row gap-2">
                  <Link
                    href="/japanese/flashcards"
                    className="flex-1 px-3 py-2 rounded-md bg-white dark:bg-nord1 border border-emerald-300 dark:border-[#a3be8c]/40 hover:bg-emerald-50 dark:hover:bg-[#a3be8c]/10 transition-colors text-sm text-gray-800 dark:text-nord6"
                  >
                    🎴 Review with our <span className="font-semibold text-emerald-700 dark:text-[#a3be8c]">free SRS</span> →
                  </Link>
                  <Link
                    href="/japanese/reading"
                    className="flex-1 px-3 py-2 rounded-md bg-white dark:bg-nord1 border border-gray-200 dark:border-nord3 hover:bg-gray-50 dark:hover:bg-nord2 transition-colors text-sm text-gray-800 dark:text-nord6"
                  >
                    📖 {levelLabel ? `JLPT ${levelLabel} reading practice` : "Japanese reading practice"} →
                  </Link>
                  <Link
                    href="/ichiran"
                    className="flex-1 px-3 py-2 rounded-md bg-white dark:bg-nord1 border border-gray-200 dark:border-nord3 hover:bg-gray-50 dark:hover:bg-nord2 transition-colors text-sm text-gray-800 dark:text-nord6"
                  >
                    🔍 Analyze any Japanese sentence →
                  </Link>
                </div>
                <Link
                  href="/japanese/grammar-srs"
                  className="inline-block mt-2 text-xs text-gray-500 dark:text-nord4/70 hover:text-blue-600 dark:hover:text-nord8 hover:underline"
                >
                  What is grammar SRS? Learn about our free spaced-repetition system →
                </Link>
              </section>

              {/* References & further reading - verified, always-resolving lookups */}
              {term && (
                <section className="bg-white dark:bg-nord1 shadow-md rounded-lg p-2 md:p-3 mt-6 transition-colors">
                  <h2 className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-1">
                    References &amp; Further Reading
                  </h2>
                  <p className="text-xs text-gray-400 dark:text-nord4/70 mb-3">
                    Look up 「{term}」 in trusted external dictionaries and example-sentence banks.
                  </p>
                  <ul className="space-y-2 text-sm">
                    <li>
                      <a
                        href={`https://jisho.org/search/${encodeURIComponent(term)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 dark:text-nord8 hover:underline"
                      >
                        Jisho.org - dictionary entry &amp; readings for 「{term}」 ↗
                      </a>
                    </li>
                    <li>
                      <a
                        href={`https://tatoeba.org/en/sentences/search?from=jpn&to=eng&query=${encodeURIComponent(term)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 dark:text-nord8 hover:underline"
                      >
                        Tatoeba - real example sentences using 「{term}」 ↗
                      </a>
                    </li>
                  </ul>
                </section>
              )}

              {/* Previous / next grammar point in this level */}
              {(prevTitle || nextTitle) && (
                <nav
                  aria-label="Grammar point navigation"
                  className="mt-6 flex flex-col sm:flex-row gap-2 justify-between"
                >
                  {prevTitle ? (
                    <Link
                      href={`/japanese/grammarpoint/${encodeTitle(prevTitle)}`}
                      className="relative flex-1 px-3 py-2 rounded-md bg-white dark:bg-nord1 border border-gray-200 dark:border-nord3 hover:bg-gray-50 dark:hover:bg-nord2 transition-colors"
                    >
                      <span className="block text-xs text-gray-400 dark:text-nord4/70">← Previous</span>
                      <span className="block text-sm text-blue-600 dark:text-nord8 truncate">{prevTitle}</span>
                      <GrammarLinkStateDot title={prevTitle} />
                    </Link>
                  ) : (
                    <span className="flex-1" />
                  )}
                  {nextTitle ? (
                    <Link
                      href={`/japanese/grammarpoint/${encodeTitle(nextTitle)}`}
                      className="relative flex-1 px-3 py-2 rounded-md bg-white dark:bg-nord1 border border-gray-200 dark:border-nord3 hover:bg-gray-50 dark:hover:bg-nord2 transition-colors sm:text-right"
                    >
                      <span className="block text-xs text-gray-400 dark:text-nord4/70">Next →</span>
                      <span className="block text-sm text-blue-600 dark:text-nord8 truncate">{nextTitle}</span>
                      <GrammarLinkStateDot title={nextTitle} className="top-1.5 left-1.5" />
                    </Link>
                  ) : (
                    <span className="flex-1" />
                  )}
                </nav>
              )}

              {/* FAQ - unique, question-shaped content on an already-ranking
                  URL. Rendered plainly (not collapsed) so it matches the
                  FAQPage JSON-LD emitted above, which must mirror what is
                  actually on screen. */}
              {faqItems.length > 0 && (
                <section
                  aria-labelledby="grammar-faq-heading"
                  className="bg-white dark:bg-nord1 shadow-md rounded-lg p-3 md:p-4 mt-6 transition-colors"
                >
                  <h2
                    id="grammar-faq-heading"
                    className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-3 flex items-center gap-2"
                  >
                    <QuestionMarkCircleIcon className="w-5 h-5 shrink-0" />
                    Frequently asked questions
                  </h2>
                  <dl className="space-y-4">
                    {faqItems.map((f) => (
                      <div key={f.q}>
                        <dt className="text-base font-semibold text-gray-800 dark:text-nord6 mb-1">
                          {f.q}
                        </dt>
                        <dd className="text-sm text-gray-600 dark:text-nord4">{f.a}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}

              {/* Related grammar points - internal linking for topical clustering */}
              {relatedTitles.length > 0 && (
                <nav
                  aria-label="Related grammar points"
                  className="bg-white dark:bg-nord1 shadow-md rounded-lg p-2 md:p-3 mt-6 transition-colors"
                >
                  <h2 className="text-xl md:text-2xl font-semibold text-blue-600 dark:text-nord8 mb-3">
                    Related Grammar Points{levelLabel ? ` (JLPT ${levelLabel})` : ""}
                  </h2>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {relatedTitles.map((title) => (
                      <li key={title}>
                        <Link
                          href={`/japanese/grammarpoint/${encodeTitle(title)}`}
                          className="block px-3 py-2 rounded-md bg-blue-50 dark:bg-nord2 text-gray-800 dark:text-nord6 hover:bg-blue-100 dark:hover:bg-nord3 transition-colors"
                        >
                          {title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {levelLabel && (
                    <Link
                      href={`/japanese/grammarlist?level=${levelLabel}`}
                      className="inline-block mt-3 text-sm text-blue-600 dark:text-nord8 hover:underline"
                    >
                      View all JLPT {levelLabel} grammar points →
                    </Link>
                  )}
                </nav>
              )}
              </div>
            </div>
          ) : (
            <p className="text-center text-gray-500 dark:text-nord4/70">
              Grammar details not found.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// ----------------
// components/GrammarExplanations.tsx


type Example = {
  jp: string;
  romaji: string;
  en: string;
  grammar_audio: string;
};

type GrammarDetails = {
  title: string;
  short_explanation: string;
  formation: string;
  examples: Example[];
  long_explanation: string;
  p_tag?: string;
  s_tag?: string;
};

type GrammarExplanationsProps = {
  grammarDetails: GrammarDetails;
  levelLabel?: string;
  slug: string;
  /** Ichiran tokens per example (tappable for signed-in learners). */
  exampleSegments?: (SegToken[] | null)[];
};

const GrammarExplanations: React.FC<GrammarExplanationsProps> = ({
  grammarDetails,
  levelLabel,
  slug,
  exampleSegments,
}) => {
  return (
    <div className="bg-white dark:bg-nord1 shadow-md rounded-lg p-3 md:p-4 mb-6 transition-colors">
      {/* Hero header */}
      <div className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          {levelLabel && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-[#5e81ac]/30 dark:text-nord8">
              JLPT {levelLabel}
            </span>
          )}
          <span className="text-xs text-gray-400 dark:text-nord4/70">Japanese Grammar</span>
        </div>
        <h1 className="text-2xl md:text-3xl font-bold text-blue-600 dark:text-nord8 mt-2">
          {grammarDetails.title}
        </h1>
        <p className="text-gray-700 dark:text-nord4 mt-2">
          {grammarDetails.short_explanation}
        </p>
        <GrammarToolbar
          contentId="grammar-main"
          slug={slug}
          lang="ja"
          target={
            grammarDetails.p_tag
              ? { title: grammarDetails.title, p_tag: grammarDetails.p_tag, s_tag: grammarDetails.s_tag }
              : undefined
          }
        />
      </div>

      <div className="space-y-4">
        {/* Formation */}
        <section>
          <p className="text-sm md:text-base font-semibold text-gray-800 dark:text-nord6">
            Formation
          </p>
          <p className="text-gray-700 dark:text-nord4 mt-1">{grammarDetails.formation}</p>
        </section>

        {/* Examples - with audio + lazy furigana toggle */}
        <JapaneseExampleList examples={grammarDetails.examples} segments={exampleSegments} />

        {/* Long Explanation */}
        <section>
          <p className="text-sm md:text-base font-semibold text-gray-800 dark:text-nord6">
            Long Explanation
          </p>
          <p className="text-gray-700 dark:text-nord4 mt-1">
            {grammarDetails.long_explanation}
          </p>
        </section>
      </div>
    </div>
  );
};

//export default GrammarExplanations;

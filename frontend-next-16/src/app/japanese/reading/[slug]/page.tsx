import { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import JapaneseStoryClient, { type ReadingData } from "./JapaneseStoryClient";
import {
  getStoryMeta,
  getNextStory,
  formatJlptLevel,
  getDifficulty,
} from "@/data/readingStories";
import {
  slimIchiranParagraph,
  type SegToken,
} from "@/utils/readingSegmentation";

// Render on-demand with ISR (matches the grammarpoint pages). No
// generateStaticParams, so the build does not depend on the backend being up;
// each story is rendered server-side on first request and cached for a day.
export const revalidate = 86400;

// Server-side service base URLs. In containers REACT_APP_HOST_IP is the express
// service name (express-db); DICTIONARY_SERVICE_URL points at the furigana
// service. Both fall back to 127.0.0.1 for local dev (never "localhost").
const expressBase = () =>
  process.env.REACT_APP_HOST_IP
    ? `http://${process.env.REACT_APP_HOST_IP}:8000`
    : `http://127.0.0.1:8000`;

const dictionaryBase = () =>
  process.env.DICTIONARY_SERVICE_URL || `http://127.0.0.1:5200`;

// Fetch a story once per request. cache() dedupes so generateMetadata and the
// page render share a single e-api call. Distinguishes "backend said no such
// story" (missing: true) from "backend unreachable" so only the former 404s.
const getReadingResult = cache(
  async (slug: string): Promise<{ data: ReadingData | null; missing: boolean }> => {
    try {
      const res = await fetch(
        `${expressBase()}/e-api/v1/reading?key=${encodeURIComponent(slug)}`,
        { next: { revalidate: 86400 }, signal: AbortSignal.timeout(15000) }
      );
      if (!res.ok) return { data: null, missing: res.status === 404 };
      const data = (await res.json()) as ReadingData;
      // The endpoint answers 200 with an empty body for unknown keys.
      if (!data || !data.key) return { data: null, missing: true };
      return { data, missing: false };
    } catch {
      return { data: null, missing: false };
    }
  }
);

const getReading = async (slug: string): Promise<ReadingData | null> =>
  (await getReadingResult(slug)).data;

// Precompute furigana ruby HTML for each Japanese paragraph server-side, so the
// reading text is present in the initial HTML (crawlable) and the client no
// longer fires one furigana request per paragraph on every page load.
const getFurigana = cache(
  async (paragraphs: string[]): Promise<Record<number, string>> => {
    if (!paragraphs?.length) return {};
    const entries = await Promise.all(
      paragraphs.map(async (text, index) => {
        try {
          const res = await fetch(`${dictionaryBase()}/d-api/v1/convert/furigana`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
            next: { revalidate: 86400 },
            signal: AbortSignal.timeout(10000),
          });
          if (!res.ok) return null;
          const data = await res.json();
          const furigana = data?.furigana as string | undefined;
          return furigana ? ([index, furigana] as const) : null;
        } catch {
          // Omit on failure so the client retries this paragraph rather than
          // treating the unconverted text as "already done".
          return null;
        }
      })
    );
    return Object.fromEntries(
      entries.filter((e): e is readonly [index: number, furigana: string] => e !== null)
    );
  }
);

// Precompute ichiran word segmentation per paragraph (slimmed to the fields
// the tap-to-lookup popover needs) so words are tappable without any client
// round-trips. Paragraphs are omitted when ichiran is unavailable; the reader
// falls back to plain furigana text for those.
const getSegmentation = cache(
  async (paragraphs: string[]): Promise<Record<number, SegToken[]>> => {
    if (!paragraphs?.length) return {};
    const entries = await Promise.all(
      paragraphs.map(async (text, index) => {
        try {
          const res = await fetch(`${expressBase()}/i-api/v1/ichiran`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, format: "full" }),
            next: { revalidate: 86400 },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) return null;
          const data = await res.json();
          const tokens = slimIchiranParagraph(data);
          return tokens ? ([index, tokens] as const) : null;
        } catch {
          return null;
        }
      })
    );
    return Object.fromEntries(
      entries.filter((e): e is readonly [index: number, tokens: SegToken[]] => e !== null)
    );
  }
);

// Map each story grammar entry (e.g. "です - Desu - The copula …") to an
// internal grammar-point page when a confidently matching title exists.
// Slug scheme mirrors the grammar list pages / sitemap (encodeGrammarTitle).
const getGrammarLinks = cache(
  async (grammarEntries: string[]): Promise<({ href: string; title: string } | null)[]> => {
    if (!grammarEntries?.length) return [];

    const normalize = (s: string) =>
      s.split(" (")[0].replace(/[〜～\s]/g, "").trim();

    const titles: string[] = [];
    await Promise.all(
      ["N5", "N4", "N3", "N2", "N1"].map(async (lvl) => {
        try {
          const res = await fetch(
            `${expressBase()}/e-api/v1/grammar-titles?p_tag=JLPT_${lvl}`,
            { next: { revalidate: 86400 }, signal: AbortSignal.timeout(10000) }
          );
          if (!res.ok) return;
          const data = await res.json();
          if (Array.isArray(data?.titles)) titles.push(...data.titles);
        } catch {
          // Missing level list just means fewer links.
        }
      })
    );
    if (!titles.length) return grammarEntries.map(() => null);

    const byNormalized = new Map<string, string>();
    for (const title of titles) {
      const key = normalize(title);
      if (key && !byNormalized.has(key)) byNormalized.set(key, title);
    }

    const linkFor = (title: string) => ({
      href: `/japanese/grammarpoint/${encodeURIComponent(title.replace(/\//g, "-"))}`,
      title,
    });

    return grammarEntries.map((entry) => {
      const head = normalize(entry.split(" - ")[0] ?? "");
      if (head.length < 2) return null;
      const exact = byNormalized.get(head);
      if (exact) return linkFor(exact);
      // Otherwise accept only titles that list the head as one alternate form
      // (e.g. "てしまう/ちゃう") - a bare prefix like です→ですから would link
      // to a different grammar point.
      for (const [key, title] of byNormalized) {
        if (key.startsWith(head) && /^[/・(（]/.test(key.slice(head.length))) {
          return linkFor(title);
        }
      }
      return null;
    });
  }
);

// Generate dynamic metadata based on the story
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const staticStory = getStoryMeta(slug);

  // DB-only stories (present in Mongo but not the static catalog) still get
  // real metadata derived from the fetched document instead of "Not Found".
  const dbStory = staticStory ? null : await getReading(slug);

  if (!staticStory && !dbStory) {
    return {
      title: "Story Not Found | Japanese Reading Practice",
      description: "The requested Japanese reading story was not found.",
      robots: { index: false, follow: false },
    };
  }

  const story = staticStory ?? {
    title: dbStory!.title,
    titleJp: dbStory!.titleJp,
    titleRomaji: dbStory!.titleRomaji,
    p_tag: dbStory!.p_tag,
    s_tag: dbStory!.s_tag,
    description: (dbStory!.englishTranslation?.[0] ?? "A graded Japanese story").slice(0, 155),
    sentences: dbStory!.sentencePayload?.length ?? dbStory!.japaneseText?.length ?? 0,
  };

  const jlptLevel = formatJlptLevel(story.p_tag);
  const difficulty = getDifficulty(story.p_tag);

  return {
    title: `${story.title} (${story.titleJp}) - ${jlptLevel} Japanese Reading`,
    description: `${story.description} ${story.sentences} sentences with audio, furigana, vocabulary, and grammar notes for ${jlptLevel} learners.`,
    keywords: [
      story.title,
      story.titleJp,
      story.titleRomaji,
      jlptLevel,
      "Japanese reading",
      "Japanese story",
      "learn Japanese",
      `${difficulty} Japanese`,
      story.s_tag,
      "Japanese audio",
      "furigana",
      "日本語読解",
    ],
    // og:image / twitter:image come from the file-based opengraph-image.tsx
    // in this route segment (a per-story generated card).
    openGraph: {
      title: `${story.title} (${story.titleJp}) - Japanese Reading`,
      description: story.description,
      type: "article",
      locale: "en_US",
      url: `/japanese/reading/${slug}`,
      siteName: "Hanabira",
    },
    twitter: {
      card: "summary_large_image",
      title: `${story.title} - ${jlptLevel} Japanese Story`,
      description: story.description,
    },
    alternates: {
      canonical: `/japanese/reading/${slug}`,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
  };
}

// Generate JSON-LD structured data for the story
function generateJsonLd(slug: string, dbStory: ReadingData | null) {
  const staticStory = getStoryMeta(slug);
  const story = staticStory ?? (dbStory
    ? {
        title: dbStory.title,
        titleJp: dbStory.titleJp,
        titleRomaji: dbStory.titleRomaji,
        p_tag: dbStory.p_tag,
        description: (dbStory.englishTranslation?.[0] ?? "A graded Japanese story").slice(0, 155),
      }
    : null);

  if (!story) return null;

  const jlptLevel = formatJlptLevel(story.p_tag);
  const difficulty = getDifficulty(story.p_tag);

  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${story.title} (${story.titleJp})`,
    alternativeHeadline: story.titleRomaji,
    description: story.description,
    inLanguage: ["en", "ja"],
    url: `https://hanabira.org/japanese/reading/${slug}`,
    isPartOf: {
      "@type": "CollectionPage",
      name: "Japanese Reading Practice",
      url: "https://hanabira.org/japanese/reading",
    },
    about: {
      "@type": "Thing",
      name: "Japanese Language",
    },
    educationalLevel: difficulty,
    learningResourceType: "Reading Practice",
    provider: {
      "@type": "Organization",
      name: "Hanabira",
      url: "https://hanabira.org",
    },
    teaches: [
      "Japanese reading comprehension",
      "Japanese vocabulary",
      "Japanese grammar",
      `${jlptLevel} level Japanese`,
    ],
    accessMode: ["textual", "auditory"],
    accessibilityFeature: ["audioDescription", "readingOrder", "rubyAnnotations"],
    mainEntity: {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: "https://hanabira.org",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Japanese",
          item: "https://hanabira.org/japanese",
        },
        {
          "@type": "ListItem",
          position: 3,
          name: "Reading Practice",
          item: "https://hanabira.org/japanese/reading",
        },
        {
          "@type": "ListItem",
          position: 4,
          name: story.title,
          item: `https://hanabira.org/japanese/reading/${slug}`,
        },
      ],
    },
  };
}

export default async function JapaneseStoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  // Fetch the story server-side so the reading text is in the initial HTML
  // (crawlable) and the page is fast. Precompute furigana, word segmentation,
  // and grammar links for the same reason. If the backend is unreachable,
  // initialData is null and the client falls back to its own fetch.
  const { data: initialData, missing } = await getReadingResult(slug);

  // Unknown slug (not in the catalog, and the backend confirmed it doesn't
  // exist): real 404 instead of a cached, indexable soft-404 page.
  if (!initialData && !getStoryMeta(slug) && missing) notFound();

  const jsonLd = generateJsonLd(slug, initialData);
  const [precomputedFurigana, precomputedSegmentation, grammarMatches] =
    initialData
      ? await Promise.all([
          getFurigana(initialData.japaneseText),
          getSegmentation(initialData.japaneseText),
          getGrammarLinks(initialData.readingGrammar ?? []),
        ])
      : [{}, {}, []];
  const grammarLinks = grammarMatches.map((m) => m?.href ?? null);
  // The matched titles, for the Grammar tab's status words.
  const grammarTitles = grammarMatches.map((m) => m?.title ?? null);

  const next = getNextStory(slug);
  const nextStory = next
    ? {
        key: next.key,
        title: next.title,
        titleJp: next.titleJp,
        p_tag: next.p_tag,
      }
    : null;

  return (
    <>
      {/* JSON-LD Structured Data */}
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}

      {/* Client Component with Story Content (data injected server-side) */}
      <JapaneseStoryClient
        initialData={initialData}
        precomputedFurigana={precomputedFurigana}
        precomputedSegmentation={precomputedSegmentation}
        grammarLinks={grammarLinks}
        grammarTitles={grammarTitles}
        nextStory={nextStory}
      />
    </>
  );
}

import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  QuestionMarkCircleIcon,
} from "@heroicons/react/24/outline";
import { cache } from "react";
import { conversationCatalog } from "@/data/conversationCatalog";
import { conversationScenarios, getConversationScenario, nextScenarioCandidates } from "@/data/conversations";
import { stripFurigana, type ConversationScenario } from "@/data/conversations/types";
import ConversationPlayer from "@/components/conversations/ConversationPlayer";
import { slimIchiranParagraph, type SegToken } from "@/utils/readingSegmentation";

// Server-side fetches need an absolute origin (same convention as the
// graded-reading page).
const expressBase = () =>
  process.env.REACT_APP_HOST_IP
    ? `http://${process.env.REACT_APP_HOST_IP}:8000`
    : `http://127.0.0.1:8000`;

/** Lines segmented at once - kind to ichiran on a cold build. */
const SEGMENT_CONCURRENCY = 6;

// Ichiran segmentation of every line the learner reads (both registers),
// keyed by the plain line text, precomputed at render (cached a day, like
// the reading page) so the lines are tappable without a client round-trip.
// A line ichiran cannot segment is simply left out and stays plain text.
const getLineSegmentation = cache(
  async (scenario: ConversationScenario): Promise<Record<string, SegToken[]>> => {
    const lines = new Set<string>();
    for (const variant of Object.values(scenario.variants))
      for (const node of variant.nodes) if (node.kind === "line") lines.add(stripFurigana(node.jp));
    const queue = Array.from(lines);
    const out: Record<string, SegToken[]> = {};
    const worker = async () => {
      for (let text = queue.shift(); text !== undefined; text = queue.shift()) {
        try {
          const res = await fetch(`${expressBase()}/i-api/v1/ichiran`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, format: "full" }),
            next: { revalidate: 86400 },
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) continue;
          const tokens = slimIchiranParagraph(await res.json());
          if (tokens) out[text] = tokens;
        } catch {
          /* ichiran unreachable - this line stays plain */
        }
      }
    };
    await Promise.all(Array.from({ length: SEGMENT_CONCURRENCY }, worker));
    return out;
  }
);

export function generateStaticParams() {
  return conversationCatalog.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const entry = conversationCatalog.find((c) => c.slug === slug);
  if (!entry) {
    return {
      title: "Conversation Not Found | Japanese Conversation Practice",
      description: "The requested Japanese conversation scenario was not found.",
    };
  }
  return {
    title: `${entry.title} (${entry.titleJp}) - Japanese Conversation Practice`,
    description: `${entry.description} Interactive branching dialogue with audio, furigana, romaji, choices with consequences and ${entry.endings} endings, for ${entry.jlptBand} learners.`,
    keywords: [
      entry.title,
      entry.titleJp,
      "Japanese conversation practice",
      "Japanese dialogue",
      "learn Japanese",
      "survival Japanese",
      ...entry.tags,
      entry.jlptBand,
      "日本語会話",
    ],
    openGraph: {
      title: `${entry.title} - Japanese Conversation Practice`,
      description: entry.description,
      type: "article",
      locale: "en_US",
      url: `/japanese/conversations/${slug}`,
      siteName: "Hanabira",
      images: [
        {
          url: `/img/og/og-conversation-${slug}.png`,
          width: 1200,
          height: 630,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${entry.title} - Japanese Conversation Practice`,
      description: entry.description,
      images: [`/img/og/og-conversation-${slug}.png`],
    },
    alternates: { canonical: `/japanese/conversations/${slug}` },
    robots: { index: true, follow: true },
  };
}

export default async function ConversationScenarioPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const scenario = getConversationScenario(slug);
  if (!scenario) notFound();

  const order = conversationCatalog.findIndex((c) => c.slug === slug);
  const nextEntry = conversationCatalog[(order + 1) % conversationCatalog.length];
  const nextScenario =
    nextEntry && nextEntry.slug !== slug
      ? {
          slug: nextEntry.slug,
          title: nextEntry.title,
          heroEmoji: nextEntry.heroEmoji,
        }
      : undefined;

  const entry = conversationCatalog[order];
  const lineTokens = await getLineSegmentation(scenario);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: `${scenario.title} (${scenario.titleJp})`,
    description: scenario.description,
    learningResourceType: "Interactive dialogue",
    educationalLevel: scenario.jlptBand,
    inLanguage: ["ja", "en"],
    teaches: scenario.keyVocab.map((v) => v.word).join(", "),
    timeRequired: `PT${scenario.estMinutes}M`,
    provider: { "@type": "Organization", name: "Hanabira" },
  };

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entry.faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/japanese/conversations"
              aria-label="Back to all conversations"
              className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors shrink-0"
            >
              <ArrowLeftIcon className="w-5 h-5" />
            </Link>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] truncate">
              <span aria-hidden="true" className="mr-2">
                {scenario.heroEmoji}
              </span>
              {scenario.title}
            </h1>
          </div>
          <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b] shrink-0">
            ⚡ with a twist
          </span>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
        <ConversationPlayer
          scenario={scenario}
          nextScenario={nextScenario}
          nextCandidates={nextScenarioCandidates(conversationCatalog, conversationScenarios)}
          lineTokens={lineTokens}
          image={entry.image}
        />

        <div className="mt-8 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <QuestionMarkCircleIcon className="w-5 h-5 mr-2" />
              Traveler FAQ
            </h2>
          </div>
          <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
            {entry.faq.map((f) => (
              <details key={f.q} className="group">
                <summary className="px-4 py-3 sm:px-6 cursor-pointer list-none [&::-webkit-details-marker]:hidden flex items-center justify-between gap-3 hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors">
                  <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
                    {f.q}
                  </span>
                  <ChevronDownIcon className="w-4 h-4 shrink-0 text-gray-400 dark:text-[#81a1c1] transform transition-transform group-open:rotate-180" />
                </summary>
                <p className="px-4 pb-4 sm:px-6 text-sm text-gray-600 dark:text-[#d8dee9]">
                  {f.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}

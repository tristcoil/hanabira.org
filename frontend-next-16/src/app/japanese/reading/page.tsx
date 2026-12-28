import { Metadata } from "next";
import Image from "next/image";
import ReadingCards, { type ReadingCardData } from "@/components/ReadingCards";
import {
  readingStories,
  estimatedMinutes,
  getStoryMeta,
} from "@/data/readingStories";
import {
  BookOpenIcon,
  SparklesIcon,
  SpeakerWaveIcon,
  DocumentTextIcon,
  ClipboardDocumentListIcon,
  LanguageIcon,
  ChartBarIcon,
  LightBulbIcon,
  QuestionMarkCircleIcon,
  MagnifyingGlassIcon,
} from "@heroicons/react/24/outline";

// The story list is server-rendered so every story link is crawlable in the
// initial HTML (this page ranks; the links must not depend on client JS).
export const revalidate = 3600;

const expressBase = () =>
  process.env.REACT_APP_HOST_IP
    ? `http://${process.env.REACT_APP_HOST_IP}:8000`
    : `http://127.0.0.1:8000`;

// Reading time from the catalog's sentence counts; level heuristic for
// DB stories not in the static catalog.
const minutesFor = (key: string, p_tag: string): number => {
  const story = getStoryMeta(key);
  if (story) return estimatedMinutes(story);
  const level = p_tag?.toLowerCase() || "";
  if (level.includes("n5")) return 4;
  if (level.includes("n4")) return 6;
  if (level.includes("n3")) return 8;
  if (level.includes("n2")) return 8;
  if (level.includes("n1")) return 10;
  return 8;
};

// Fetch the story list server-side; fall back to the static catalog so the
// links are in the HTML even when the backend is unreachable.
async function getReadingCards(): Promise<ReadingCardData[]> {
  try {
    const res = await fetch(`${expressBase()}/e-api/v1/readings`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) throw new Error(`readings fetch failed: ${res.status}`);
    const data = (await res.json()) as ReadingCardData[];
    // DB tags are inconsistently cased (jlpt_n2 vs JLPT_N2); normalize so the
    // level filter doesn't split one level into two chips.
    return data.map((card) => ({
      ...card,
      p_tag: card.p_tag?.toLowerCase() || card.p_tag,
      estimatedMinutes: minutesFor(card.key, card.p_tag),
    }));
  } catch {
    return readingStories.map((s) => ({
      key: s.key,
      title: s.title,
      titleRomaji: s.titleRomaji,
      titleJp: s.titleJp,
      p_tag: s.p_tag,
      s_tag: s.s_tag,
      shortDescription: s.description,
      estimatedMinutes: estimatedMinutes(s),
    }));
  }
}

export const metadata: Metadata = {
  title: "Japanese Reading Practice - JLPT Graded Stories with Audio & Furigana",
  description:
    "Master Japanese reading with graded stories for JLPT N5 to N2 levels. Features audio, furigana support, tap-to-lookup dictionary, vocabulary lists, and grammar explanations. Free Japanese reading practice for all levels.",
  keywords: [
    "Japanese reading practice",
    "Japanese stories",
    "JLPT reading",
    "learn Japanese",
    "Japanese graded readers",
    "furigana stories",
    "Japanese audio stories",
    "JLPT N5 reading",
    "JLPT N4 reading",
    "JLPT N3 reading",
    "JLPT N2 reading",
    "日本語読解",
    "Japanese language learning",
  ],
  openGraph: {
    title: "Japanese Reading Practice - JLPT Graded Stories | Hanabira",
    description: "Master Japanese reading with graded stories featuring audio, furigana, vocabulary lists, and grammar explanations for JLPT N5-N2 levels.",
    type: "website",
    locale: "en_US",
    url: "/japanese/reading",
    siteName: "Hanabira",
    images: [
      {
        url: "/img/screenshots/hanabira_landing.png",
        width: 1200,
        height: 630,
        alt: "Japanese Reading Practice - Graded Stories with Audio & Furigana",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Japanese Reading Practice - JLPT Stories | Hanabira",
    description: "Graded Japanese stories with audio, furigana & vocabulary for JLPT N5-N2 levels.",
    images: ["/img/screenshots/hanabira_landing.png"],
  },
  alternates: {
    canonical: "/japanese/reading",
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

// FAQ content rendered on the page and mirrored in FAQPage JSON-LD (must stay
// in sync - Google requires visible content to match the structured data).
const faqs = [
  {
    q: "How should I start practicing Japanese reading as a beginner?",
    a: "Start with JLPT N5 graded stories that use basic grammar (です/ます form) and everyday vocabulary. Read with furigana turned on, listen to the audio while you read, and don't worry about understanding every word - finishing short stories regularly matters more than perfection.",
  },
  {
    q: "What are Japanese graded readers?",
    a: "Graded readers are stories written specifically for learners at a defined level - here aligned with the JLPT (N5 easiest to N1 hardest). Each Hanabira story controls its grammar and vocabulary to its level and comes with audio, furigana, a vocabulary list, and grammar notes.",
  },
  {
    q: "Do I need to know kanji before reading Japanese stories?",
    a: "No - every story supports furigana (small kana readings above each kanji), so you can read before you've studied kanji. As you improve, switch furigana to 'above my level' mode so you only see readings for kanji you haven't learned yet.",
  },
  {
    q: "How much Japanese reading should I do daily?",
    a: "Ten to fifteen minutes a day beats a long session once a week. One short graded story a day at your level (or slightly below) builds reading speed, reinforces vocabulary in context, and prepares you for the JLPT reading section.",
  },
  {
    q: "Is Hanabira's Japanese reading practice free?",
    a: "Yes. All graded stories, audio, furigana, and the tap-to-lookup dictionary are free. You can also save words to your vocabulary, track reading progress across devices, and review with spaced repetition.",
  },
];

// JSON-LD structured data for the reading collection
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "Japanese Reading Practice - JLPT Graded Stories",
  description: "Collection of graded Japanese reading stories for JLPT N5 to N2 levels with audio, furigana, and vocabulary.",
  url: "https://hanabira.org/japanese/reading",
  inLanguage: ["en", "ja"],
  isPartOf: {
    "@type": "WebSite",
    name: "Hanabira",
    url: "https://hanabira.org",
  },
  about: {
    "@type": "Thing",
    name: "Japanese Language Learning",
  },
  educationalLevel: ["Beginner", "Intermediate", "Advanced"],
  learningResourceType: "Reading Practice",
  provider: {
    "@type": "Organization",
    name: "Hanabira",
    url: "https://hanabira.org",
  },
};

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

export default async function ReadingPage() {
  const initialCards = await getReadingCards();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      {/* JSON-LD Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      {/* Hero Section with Background Image */}
      <div className="relative overflow-hidden">
        {/* Background Image */}
        <div className="absolute inset-0">
          <Image
            src="/img/best_pictures/jezael-melgoza-alY6_OpdwRQ-unsplash.jpg"
            alt="Japanese temple scenery"
            fill
            sizes="100vw"
            className="object-cover"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-br from-[#5e81ac]/90 to-[#81a1c1]/80 dark:from-[#2e3440]/95 dark:to-[#3b4252]/90" />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-12 md:pt-8 md:pb-16">
          <div className="flex items-center justify-center mb-4">
            <div className="p-3 bg-white/20 rounded-2xl backdrop-blur-md shadow-lg">
              <BookOpenIcon className="h-10 w-10 text-white" />
            </div>
          </div>
          <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold text-center text-white mb-4 drop-shadow-lg">
            Japanese Reading Practice
          </h1>
          <p className="text-lg md:text-xl text-center text-white/95 max-w-2xl mx-auto mb-8 drop-shadow-md">
            Immerse yourself in graded Japanese stories with audio, furigana, and
            detailed explanations for every level.
          </p>

          {/* Feature Pills */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {[
              { icon: SpeakerWaveIcon, label: "Audio" },
              { icon: DocumentTextIcon, label: "Furigana Support" },
              { icon: MagnifyingGlassIcon, label: "Tap-to-Lookup Dictionary" },
              { icon: ClipboardDocumentListIcon, label: "Vocabulary Lists" },
              { icon: LanguageIcon, label: "Grammar Notes" },
              { icon: ChartBarIcon, label: "JLPT Aligned" },
            ].map((feature) => (
              <div
                key={feature.label}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white/20 backdrop-blur-md rounded-full text-white text-sm font-medium shadow-sm border border-white/20"
              >
                <feature.icon className="h-4 w-4" />
                <span>{feature.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Decorative Image Gallery Strip */}
      <div className="relative -mt-6 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-4 gap-2 md:gap-4">
            {[
              "/img/best_pictures/jezael-melgoza-layMbSJ3YOE-unsplash.jpg",
              "/img/best_pictures/tianshu-liu-SBK40fdKbAg-unsplash.jpg",
              "/img/best_pictures/susann-schuster-YFUTzI9lY5Q-unsplash.jpg",
              "/img/best_pictures/shoichiro-kono-UjMtt61cwvc-unsplash.jpg",
            ].map((src, index) => (
              <div
                key={index}
                className="relative aspect-[4/3] rounded-xl overflow-hidden shadow-lg ring-2 ring-white dark:ring-[#3b4252]"
              >
                <Image
                  src={src}
                  alt={`Japan scenery ${index + 1}`}
                  fill
                  sizes="(max-width: 768px) 25vw, 20vw"
                  className="object-cover hover:scale-110 transition-transform duration-500"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Stories Section */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-12">
        {/* Section Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <SparklesIcon className="h-6 w-6 text-[#88c0d0]" />
            <h2 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
              Graded Stories
            </h2>
          </div>
          <div className="text-sm text-gray-500 dark:text-[#81a1c1]">
            Select a story to begin reading
          </div>
        </div>

        {/* Reading Cards Component (list server-rendered for SEO) */}
        <ReadingCards initialCards={initialCards} />

        {/* Tips Section */}
        <div className="mt-12 p-6 bg-white dark:bg-[#3b4252] rounded-2xl shadow-sm border border-gray-200 dark:border-[#4c566a]">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-[#eceff4] mb-4 flex items-center gap-2">
            <LightBulbIcon className="h-5 w-5 text-[#ebcb8b]" />
            Reading Tips
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-sm text-gray-600 dark:text-[#d8dee9]">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-6 h-6 bg-[#a3be8c]/20 rounded-full flex items-center justify-center text-[#a3be8c] font-bold text-xs">
                1
              </div>
              <p>Start with stories at your current JLPT level or slightly below</p>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-6 h-6 bg-[#88c0d0]/20 rounded-full flex items-center justify-center text-[#88c0d0] font-bold text-xs">
                2
              </div>
              <p>Listen to the audio while reading to improve pronunciation</p>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-6 h-6 bg-[#5e81ac]/20 rounded-full flex items-center justify-center text-[#5e81ac] font-bold text-xs">
                3
              </div>
              <p>Use the vocabulary tab to learn new words in context</p>
            </div>
          </div>
        </div>

        {/* FAQ Section (mirrored in FAQPage JSON-LD above) */}
        <div className="mt-8 p-6 bg-white dark:bg-[#3b4252] rounded-2xl shadow-sm border border-gray-200 dark:border-[#4c566a]">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-[#eceff4] mb-4 flex items-center gap-2">
            <QuestionMarkCircleIcon className="h-5 w-5 text-[#88c0d0]" />
            Frequently Asked Questions
          </h3>
          <div className="space-y-5">
            {faqs.map((f) => (
              <div key={f.q}>
                <h4 className="text-base font-semibold text-gray-800 dark:text-[#eceff4] mb-1">
                  {f.q}
                </h4>
                <p className="text-sm text-gray-600 dark:text-[#d8dee9]">{f.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

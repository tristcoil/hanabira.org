import { Metadata } from "next";
import fs from "fs";
import path from "path";
import { notFound } from "next/navigation";
import VocabularyPageClient from "./VocabularyPageClient";
import BreadcrumbJsonLd from "@/components/BreadcrumbJsonLd";
import { VocabularyData } from "./types";

const OG_IMAGE = "/img/screenshots/hanabira_jlpt_vocab.png";

// Get vocabulary data directory
const getVocabDir = () => {
  return path.join(process.cwd(), "public", "data", "vocabulary");
};

// Built on the first visit, then cached. Building all of them in advance made
// the Docker image 50 MB larger.
export async function generateStaticParams() {
  return [];
}

// Generate metadata for SEO
export async function generateMetadata(
  props: {
    params: Promise<{ word: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;
  const word = decodeURIComponent(params.word);
  const vocabDir = getVocabDir();
  const filePath = path.join(vocabDir, `${word}.json`);

  try {
    if (!fs.existsSync(filePath)) {
      return {
        title: "Vocabulary Not Found",
        description: "The requested vocabulary word was not found.",
      };
    }

    const data: VocabularyData = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const meanings = data.jmdict?.englishTranslations?.slice(0, 3).join(", ") || data.english;
    
    return {
      title: `${data.word} (${data.reading}) - ${meanings} | JLPT ${data.jlptLevel} Vocabulary`,
      description: `Learn the Japanese word ${data.word} (${data.reading}): ${meanings}. JLPT ${data.jlptLevel} vocabulary with example sentences, kanji breakdown, synonyms, and conjugations.`,
      keywords: [
        data.word,
        data.reading,
        `JLPT ${data.jlptLevel}`,
        "Japanese vocabulary",
        "learn Japanese",
        data.wordType.toLowerCase(),
        ...(data.jmdict?.englishTranslations || []),
      ],
      openGraph: {
        title: `${data.word} (${data.reading}) - Japanese Vocabulary`,
        description: `Learn ${data.word}: ${meanings}. JLPT ${data.jlptLevel} ${data.wordType.toLowerCase()} with examples and detailed breakdown.`,
        type: "article",
        locale: "en_US",
        images: [OG_IMAGE],
      },
      twitter: {
        card: "summary_large_image",
        title: `${data.word} - JLPT ${data.jlptLevel} Vocabulary`,
        description: `${data.reading}: ${meanings}`,
        images: [OG_IMAGE],
      },
      alternates: {
        canonical: `/japanese/vocabulary/${encodeURIComponent(data.word)}`,
      },
    };
  } catch (error) {
    console.error("Error generating metadata:", error);
    return {
      title: "Japanese Vocabulary",
      description: "Learn Japanese vocabulary with Hanabira.",
    };
  }
}

// Server Component
export default async function VocabularyPage(
  props: {
    params: Promise<{ word: string }>;
  }
) {
  const params = await props.params;
  const word = decodeURIComponent(params.word);
  const vocabDir = getVocabDir();
  const filePath = path.join(vocabDir, `${word}.json`);

  // Check if file exists
  if (!fs.existsSync(filePath)) {
    notFound();
  }

  try {
    const data: VocabularyData = JSON.parse(fs.readFileSync(filePath, "utf8"));

    const meanings =
      data.jmdict?.englishTranslations?.slice(0, 5).join(", ") || data.english;

    // LearningResource structured data - emitted server-side so crawlers get it
    // in the initial HTML (the rich UI is a client component).
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "LearningResource",
      name: `${data.word} (${data.reading})`,
      description: `Japanese vocabulary word ${data.word} (${data.reading}): ${meanings}.`,
      learningResourceType: "Vocabulary entry",
      teaches: data.word,
      inLanguage: "ja",
      educationalUse: "JLPT preparation",
      educationalLevel: data.jlptLevel ? `JLPT ${data.jlptLevel}` : undefined,
      url: `https://hanabira.org/japanese/vocabulary/${encodeURIComponent(data.word)}`,
      isPartOf: { "@type": "WebSite", name: "Hanabira", url: "https://hanabira.org" },
      publisher: {
        "@type": "Organization",
        name: "Hanabira",
        url: "https://hanabira.org",
        logo: {
          "@type": "ImageObject",
          url: "https://hanabira.org/hanabira-icon-180.png",
        },
      },
    };

    const crumbs = [
      { name: "Home", href: "/" },
      { name: "Japanese Vocabulary", href: "/japanese/vocabulary" },
      { name: data.word, href: `/japanese/vocabulary/${encodeURIComponent(data.word)}` },
    ];

    return (
      <>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <BreadcrumbJsonLd crumbs={crumbs} />
        <VocabularyPageClient data={data} />
      </>
    );
  } catch (error) {
    console.error("Error loading vocabulary data:", error);
    notFound();
  }
}

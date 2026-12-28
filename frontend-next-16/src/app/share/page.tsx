import type { Metadata } from "next";
import Link from "next/link";
import {
  parseShareCard,
  shareCardDescription,
  shareCardImagePath,
  shareCardTitle,
} from "@/data/shareCards";

// Public landing page for shared progress cards. This is where pasted links
// (Discord, Reddit, X) unfurl and land - no auth, noindex (params make every
// URL unique), single job: show the card and convert the visitor.

type SearchParams = { [key: string]: string | string[] | undefined };

const FALLBACK_TITLE = "Learn Japanese with Hanabira";
const FALLBACK_DESCRIPTION =
  "Track streaks, master kanji and JLPT vocabulary with SRS flashcards, and learn through real immersion - free and open-source.";

export async function generateMetadata(
  props: {
    searchParams: Promise<SearchParams>;
  }
): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const card = parseShareCard(searchParams);
  // Root layout's title template appends "| Hanabira" - no suffix here.
  const title = card ? shareCardTitle(card) : FALLBACK_TITLE;
  const description = card ? shareCardDescription(card) : FALLBACK_DESCRIPTION;
  const image = shareCardImagePath(card);
  return {
    title,
    description,
    robots: { index: false, follow: true },
    openGraph: {
      type: "website",
      siteName: "Hanabira",
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default async function SharePage(
  props: {
    searchParams: Promise<SearchParams>;
  }
) {
  const searchParams = await props.searchParams;
  const card = parseShareCard(searchParams);
  const title = card ? shareCardTitle(card) : FALLBACK_TITLE;
  const description = card ? shareCardDescription(card) : FALLBACK_DESCRIPTION;

  // Rendered inside the global layout (sidebar + site footer) - no own shell.
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <main className="w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={shareCardImagePath(card)}
          alt={title}
          width={1200}
          height={630}
          className="w-full rounded-xl shadow-lg dark:border dark:border-[#4c566a]"
        />

        <h1 className="mt-8 text-2xl font-bold text-center text-gray-900 dark:text-[#eceff4]">
          {title}
        </h1>
        <p className="mt-2 text-sm text-center text-gray-600 dark:text-[#d8dee9] max-w-xl">
          {description}
        </p>

        <div className="mt-8 flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
          <Link
            href="/"
            className="inline-flex items-center justify-center px-6 py-3 text-sm font-medium rounded-lg shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
          >
            Start learning Japanese - free
          </Link>
          <Link
            href="/resources"
            className="inline-flex items-center justify-center px-6 py-3 text-sm font-medium rounded-lg border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
          >
            Free study resources
          </Link>
        </div>

        <p className="mt-10 text-xs text-center text-gray-400 dark:text-[#81a1c1] max-w-md">
          Progress cards are earned by learners on hanabira.org - streaks,
          flashcard reviews, quiz results, and achievements. No ads, no
          paywalled lessons, open source.
        </p>
      </main>
    </div>
  );
}

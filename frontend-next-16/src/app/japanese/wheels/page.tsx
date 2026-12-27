// /japanese/wheels - the home of the Pattern Wheels (verbs, counting, kanji
// sounds, mix-ups). A Labs page for now: noindex until it replaces the four
// separate entries in the main Japanese menu.

import type { Metadata } from "next";
import HomeWheel from "@/features/wheels/HomeWheel";
import WheelsShell from "@/features/wheels/WheelsShell";
import { mixupSlugsByLevel } from "@/features/wheels/pools";

const title = "Japanese Pattern Wheels - Verbs, Counters, Kanji Sounds and Mix-ups";
const description =
  "Four wheels, one idea: the centre is what they share, the ring is how they differ. Conjugate by the last kana, count with 本 and 匹, read kanji by their sound part, and tell look-alikes apart. Spin for a quick question.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/japanese/wheels" },
  robots: { index: false, follow: true },
  openGraph: { title, description, type: "website", siteName: "Hanabira" },
};

export default function PatternWheelsPage() {
  return (
    <WheelsShell active="home">
      <header className="mb-2 lg:mb-4">
        <h1 className="text-3xl font-normal tracking-tight text-gray-900 dark:text-[#eceff4] font-serif">Japanese, by pattern</h1>
        <p className="mt-2 max-w-2xl text-sm text-gray-600 dark:text-[#d8dee9]">
          Four wheels, one idea: the centre is what they share, the ring is how they differ.
        </p>
      </header>
      <HomeWheel mixupSlugs={mixupSlugsByLevel()} />
    </WheelsShell>
  );
}

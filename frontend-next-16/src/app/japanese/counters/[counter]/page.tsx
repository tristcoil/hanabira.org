import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CountersPage from "@/features/counters/CountersPage";
import { ALL_COUNTERS, getCounter } from "@/features/counters/counters";

type Params = { params: Promise<{ counter: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return ALL_COUNTERS.map((c) => ({ counter: c.id }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = getCounter((await params).counter);
  if (!c) return {};
  const first = c.cells.slice(0, 3).map((x) => x.kana).join(", ");
  const title =
    c.id === "youbi"
      ? "Japanese Days of the Week: 月曜日 げつようび to 日曜日 にちようび"
      : `Counting with ${c.glyph} (${c.romaji}): ${first} - Japanese Counter`;
  const description = `${c.gloss[0].toUpperCase()}${c.gloss.slice(1)} in Japanese: ${c.cells
    .map((x) => `${x.kanji} ${x.kana}`)
    .join(", ")}. Every sound change explained, with audio.`.slice(0, 300);
  return {
    title,
    description,
    alternates: { canonical: `/japanese/counters/${c.id}` },
    openGraph: { title, description, type: "article", siteName: "Hanabira" },
  };
}

export default async function CounterRoute({ params }: Params) {
  const counter = getCounter((await params).counter);
  if (!counter) notFound();
  return <CountersPage counter={counter} isIndex={false} />;
}

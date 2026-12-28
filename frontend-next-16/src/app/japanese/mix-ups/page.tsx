import fs from "fs";
import path from "path";
import type { Metadata } from "next";
import WheelsShell from "@/features/wheels/WheelsShell";
import MixupsClient, { type GrammarPair } from "./MixupsClient";

export const metadata: Metadata = {
  title: "Japanese Mix-ups - Look-alike Kanji, Homophones and Confusing Words by JLPT Level",
  description:
    "What Japanese learners confuse most, by JLPT level: look-alike kanji (未 末, 待 持 特 時), homophones (橋 箸 端, 以外 意外), one word with several kanji (暑い 熱い 厚い) and one spelling with two readings (人気). The one thing that tells them apart, with audio and a drill. Free.",
  keywords: [
    "similar kanji",
    "Japanese homophones",
    "異字同訓",
    "暑い 熱い 違い",
    "look-alike kanji",
    "confusing kanji",
    "kanji that look the same",
    "未 末 difference",
    "JLPT kanji practice",
  ],
  alternates: { canonical: "/japanese/mix-ups" },
  openGraph: {
    title: "Japanese Mix-ups",
    description: "The kanji and words learners confuse most - and the one thing that tells them apart.",
    type: "website",
    siteName: "Hanabira",
  },
};

/** The grammar look-alikes, slimmed for the hub's 文 plates (the full entries stay on their pages). */
function loadGrammarPairs(): GrammarPair[] {
  try {
    const file = path.join(process.cwd(), "content", "grammar_comparisons_japanese.json");
    const all = JSON.parse(fs.readFileSync(file, "utf8")) as { slug: string; a: { term: string; meaning: string }; b: { term: string; meaning: string } }[];
    return all.map((c) => ({ slug: c.slug, terms: [c.a.term, c.b.term], meanings: `${c.a.meaning.split(" / ")[0]} · ${c.b.meaning.split(" / ")[0]}` }));
  } catch {
    return [];
  }
}

export default function MixupsPage() {
  return (
    <WheelsShell active="mixups">
      <MixupsClient grammar={loadGrammarPairs()} />
    </WheelsShell>
  );
}

import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import fs from "fs";
import path from "path";
import GrammarBreadcrumb from "@/components/GrammarBreadcrumb";
import WheelsShell from "@/features/wheels/WheelsShell";
import SideStatus, { SideContrast } from "../SideStatus";

type Side = {
  title: string;
  term: string;
  romaji: string;
  meaning: string;
};
type Comparison = {
  slug: string;
  a: Side;
  b: Side;
  shared: string;
  difference: string;
  whenA: string;
  whenB: string;
  exampleA: { jp: string; en: string };
  exampleB: { jp: string; en: string };
};

function loadComparisons(): Comparison[] {
  try {
    const file = path.join(process.cwd(), "content", "grammar_comparisons_japanese.json");
    return JSON.parse(fs.readFileSync(file, "utf8")) as Comparison[];
  } catch {
    return [];
  }
}

function getComparison(slug: string): Comparison | null {
  return loadComparisons().find((c) => c.slug === slug) ?? null;
}

// The review deck each compared point belongs to (p_tag, s_tag), from the
// grammar seed data (prod/backend/express/json_data/grammar_ja_JLPT_N*). A
// point listed at two levels takes the easier one. A title missing here only
// loses its "Add to review" control; its state dot still shows.
const DECK: Record<string, [string, string]> = {
  "Noun の 間に (〜no aida ni)": ["JLPT_N4", "25"],
  "Verb た あとで (ta ato de)": ["JLPT_N5", "50"],
  "Verb たほうがいい (〜ta hou ga ii)": ["JLPT_N4", "25"],
  "Verb てから～ (〜te kara)": ["JLPT_N5", "50"],
  "Verb てしまう (〜te shimau)": ["JLPT_N4", "50"],
  "Verb ように (〜you ni)": ["JLPT_N4", "75"],
  "Verb ようにする (Verb ~you ni suru)": ["JLPT_N4", "75"],
  "Verb ようになる (〜you ni naru)": ["JLPT_N4", "75"],
  "Verb る ことになる (〜ru koto ni naru)": ["JLPT_N4", "75"],
  "のために (no tame ni)": ["JLPT_N4", "25"],
  "～いかがですか。 (〜ikaga desu ka.)": ["JLPT_N5", "75"],
  "～うちに (〜uchi ni)": ["JLPT_N3", "25"],
  "～かけ (〜kake)": ["JLPT_N3", "25"],
  "～からこそ (〜kara koso)": ["JLPT_N2", "75"],
  "～からです (〜kara desu)": ["JLPT_N5", "75"],
  "～ざるを得ない (〜zaru wo enai)": ["JLPT_N2", "75"],
  "～ずに (〜zu ni)": ["JLPT_N3", "25"],
  "～ずにはいられない (〜zu ni wa irarenai)": ["JLPT_N2", "75"],
  "～せいで (〜sei de)": ["JLPT_N3", "50"],
  "～そうだ (〜sou da)": ["JLPT_N4", "100"],
  "～たて (～tate)": ["JLPT_N3", "50"],
  "～だけしか (～dake shika)": ["JLPT_N3", "50"],
  "～ちゃった (〜chatta)": ["JLPT_N3", "50"],
  "～っぱなし (〜ppanashi)": ["JLPT_N3", "50"],
  "～ということだ (〜to iu koto da)": ["JLPT_N3", "75"],
  "～どうですか。 (〜dou desu ka.)": ["JLPT_N5", "100"],
  "～ないといけない (〜nai to ikenai)": ["JLPT_N4", "125"],
  "～なければ ならない (〜nakereba naranai)": ["JLPT_N4", "125"],
  "～など (〜nado)": ["JLPT_N3", "75"],
  "～なんか (〜nanka)": ["JLPT_N3", "75"],
  "～にしては (〜ni shite wa)": ["JLPT_N3", "100"],
  "～について (〜ni tsuite)": ["JLPT_N3", "100"],
  "～にとって (〜ni totte)": ["JLPT_N3", "100"],
  "～に対して (〜ni taishite)": ["JLPT_N2", "125"],
  "～に関して (〜ni kanshite)": ["JLPT_N3", "100"],
  "～はずだ (〜hazu da)": ["JLPT_N3", "100"],
  "～ばかり (〜bakari)": ["JLPT_N3", "100"],
  "～べきだ (〜beki da)": ["JLPT_N3", "100"],
  "～まま (〜mama)": ["JLPT_N4", "125"],
  "～ようだ (〜you da)": ["JLPT_N4", "125"],
  "～らしい (〜rashii)": ["JLPT_N3", "125"],
  "～わけがない (〜wake ga nai)": ["JLPT_N3", "125"],
  "～わけだ (〜wake da)": ["JLPT_N3", "125"],
  "～わけではない (〜wake dewa nai)": ["JLPT_N3", "125"],
  "～わけにはいかない (〜wake ni wa ikanai)": ["JLPT_N3", "125"],
  "～わりには (〜wari ni wa)": ["JLPT_N3", "125"],
};

function reviewTarget(title: string) {
  const deck = DECK[title];
  return deck ? { title, p_tag: deck[0], s_tag: deck[1] } : null;
}

function encodeTitle(title: string): string {
  return encodeURIComponent(title.replace(/\//g, "-"));
}

// Fully static - content is local JSON, so these pre-render at build with no DB.
export function generateStaticParams() {
  return loadComparisons().map((c) => ({ slug: c.slug }));
}

export async function generateMetadata(
  props: {
    params: Promise<{ slug: string }>;
  }
): Promise<Metadata> {
  const params = await props.params;
  const c = getComparison(params.slug);
  if (!c) return { title: "Japanese Grammar Comparison" };
  const title = `${c.a.term} vs ${c.b.term} (${c.a.romaji} vs ${c.b.romaji}) – What's the Difference?`;
  const description = `${c.a.term} vs ${c.b.term}: ${c.difference}`.replace(/\s+/g, " ").slice(0, 160);
  return {
    title,
    description,
    alternates: { canonical: `/japanese/grammar-compare/${c.slug}` },
  };
}

function SideCard({
  side,
  when,
  example,
}: {
  side: Side;
  when: string;
  example: { jp: string; en: string };
}) {
  return (
    <div className="flex-1 bg-white dark:bg-nord1 rounded-lg shadow-md p-4 transition-colors">
      <SideStatus title={side.title} target={reviewTarget(side.title)} />
      <h2 className="text-xl md:text-2xl font-bold text-blue-600 dark:text-nord8">
        {side.term}
      </h2>
      <p className="text-xs italic text-gray-500 dark:text-nord4/70">{side.romaji}</p>
      <p className="text-gray-700 dark:text-nord4 mt-2">{side.meaning}</p>
      <p className="text-sm font-semibold text-gray-800 dark:text-nord6 mt-3">When to use</p>
      <p className="text-gray-700 dark:text-nord4 mt-1">{when}</p>
      <div className="bg-blue-50 dark:bg-nord2 rounded-md p-3 mt-3">
        <p className="text-base text-gray-800 dark:text-nord6">{example.jp}</p>
        <p className="text-sm text-gray-700 dark:text-nord4 mt-0.5">{example.en}</p>
      </div>
      <Link
        href={`/japanese/grammarpoint/${encodeTitle(side.title)}`}
        className="inline-block mt-3 text-sm text-blue-600 dark:text-nord8 hover:underline"
      >
        Full {side.term} grammar lesson →
      </Link>
    </div>
  );
}

export default async function GrammarComparePage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const c = getComparison(params.slug);
  if (!c) notFound();

  const heading = `${c.a.term} vs ${c.b.term}`;
  const crumbs = [
    { name: "Home", href: "/" },
    { name: "Japanese Grammar", href: "/japanese/grammarlist" },
    { name: heading, href: `/japanese/grammar-compare/${c.slug}` },
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: `${heading} - What's the difference?`,
    description: c.difference,
    learningResourceType: "Grammar comparison",
    inLanguage: "ja",
    educationalUse: "JLPT preparation",
    url: `https://hanabira.org/japanese/grammar-compare/${c.slug}`,
    isPartOf: { "@type": "WebSite", name: "Hanabira", url: "https://hanabira.org" },
  };

  return (
    <WheelsShell active="mixups">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="max-w-4xl">
        <GrammarBreadcrumb crumbs={crumbs} />

        <div className="bg-gradient-to-br from-blue-50 to-gray-100 dark:from-nord1 dark:to-nord2 shadow-lg rounded-xl p-3 md:p-5 mt-4 transition-colors">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-[#5e81ac]/30 dark:text-nord8">
            Japanese Grammar Comparison
          </span>
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-nord6 mt-2">
            {heading}: What&apos;s the difference?
          </h1>
          <p className="text-sm italic text-gray-500 dark:text-nord4/70">
            {c.a.romaji} vs {c.b.romaji}
          </p>

          {/* Shared + key difference */}
          <div className="bg-white dark:bg-nord1 rounded-lg shadow-md p-4 mt-4 transition-colors">
            <p className="text-gray-700 dark:text-nord4">
              <span className="font-semibold text-gray-800 dark:text-nord6">In common: </span>
              {c.shared}
            </p>
            <p className="text-gray-700 dark:text-nord4 mt-2">
              <span className="font-semibold text-gray-800 dark:text-nord6">
                The key difference:{" "}
              </span>
              {c.difference}
            </p>
          </div>

          {/* Side by side */}
          <div className="flex flex-col md:flex-row gap-4 mt-4">
            <SideCard side={c.a} when={c.whenA} example={c.exampleA} />
            <SideCard side={c.b} when={c.whenB} example={c.exampleB} />
          </div>
          <SideContrast a={c.a} b={c.b} />
        </div>
      </div>
    </WheelsShell>
  );
}

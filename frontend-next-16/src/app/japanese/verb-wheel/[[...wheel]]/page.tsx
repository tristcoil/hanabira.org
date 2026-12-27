// /japanese/verb-wheel (the te-form wheel) and /japanese/verb-wheel/vowel-rows.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import BreadcrumbJsonLd from "@/components/BreadcrumbJsonLd";
import WheelsShell from "@/features/wheels/WheelsShell";
import VerbWheelExplorer, { type WheelId } from "@/features/verb-wheel/VerbWheelExplorer";

type Params = { params: Promise<{ wheel?: string[] }> };

const WHEELS: Record<WheelId, { title: string; h1: string; notice: string; description: string; tab: string; glyph: string }> = {
  "te-form": {
    title: "Japanese Te-Form Wheel: う・つ・る → って, む・ぶ・ぬ → んで",
    h1: "The te-form wheel",
    tab: "Te-form",
    glyph: "て",
    notice: "What to notice: the last kana decides everything. う・つ・る all become って, む・ぶ・ぬ become んで - five sounds, not a hundred verbs. Flip to た: the same wheel.",
    description:
      "Learn the Japanese te-form and past tense by pattern: the verb's last kana decides the sound (う・つ・る → って, む・ぶ・ぬ → んで, く → いて, ぐ → いで, す → して). Turn the wheel, then test yourself.",
  },
  "vowel-rows": {
    title: "Japanese Verb Conjugation by Vowel Row: 書かない 書きます 書く 書けば 書こう",
    h1: "The vowel wheel",
    tab: "Vowel rows",
    glyph: "あ",
    notice: "What to notice: a godan verb walks down its kana row - か き く け こ - and each row carries its own endings. Ichidan verbs like 食べる never move.",
    description:
      "See how godan verbs conjugate by walking the kana row: 書かない, 書きます, 書く, 書けば, 書こう. Compare with ichidan verbs, spot the う → わ trap, and test yourself.",
  },
};

const idOf = (seg?: string[]): WheelId | null => {
  const s = seg?.[0];
  if (!s) return "te-form";
  return s === "vowel-rows" ? "vowel-rows" : null;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ wheel: [] }, { wheel: ["vowel-rows"] }];
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const id = idOf((await params).wheel);
  if (!id) return {};
  const w = WHEELS[id];
  const canonical = id === "te-form" ? "/japanese/verb-wheel" : "/japanese/verb-wheel/vowel-rows";
  return { title: w.title, description: w.description, alternates: { canonical }, openGraph: { title: w.title, description: w.description, type: "website", siteName: "Hanabira" } };
}

export default async function VerbWheelPage({ params }: Params) {
  const id = idOf((await params).wheel);
  if (!id) notFound();
  const w = WHEELS[id];
  const href = (x: WheelId) => (x === "te-form" ? "/japanese/verb-wheel" : "/japanese/verb-wheel/vowel-rows");

  return (
    <WheelsShell active="verbs">
      <BreadcrumbJsonLd
        crumbs={[
          { name: "Home", href: "/" },
          { name: "Verb wheel", href: "/japanese/verb-wheel" },
          ...(id === "vowel-rows" ? [{ name: "Vowel rows", href: "/japanese/verb-wheel/vowel-rows" }] : []),
        ]}
      />
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Verb wheels" className="flex gap-2">
            {(Object.keys(WHEELS) as WheelId[]).map((x) => (
              <Link
                key={x}
                href={href(x)}
                aria-current={x === id ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm transition-colors ${
                  x === id
                    ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-blue-300 dark:border-[#5e81ac] text-gray-900 dark:text-[#eceff4]"
                    : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                }`}
              >
                <span lang="ja">{WHEELS[x].glyph}</span>
                {WHEELS[x].tab}
              </Link>
            ))}
          </nav>
          <Link href="/japanese/conjugation-practice" className="text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
            Drill every form →
          </Link>
        </div>

        <header className="mt-4 mb-2 lg:mb-4">
          <h1 className="text-3xl font-normal tracking-tight text-gray-900 dark:text-[#eceff4] font-serif">{w.h1}</h1>
          <p className="mt-3 max-w-3xl text-sm text-gray-700 dark:text-[#d8dee9] rounded-md bg-blue-50/90 dark:bg-[#5e81ac]/30 px-3 py-2">{w.notice}</p>
        </header>

        <VerbWheelExplorer key={id} wheel={id} />

        <p className="mt-10 text-xs text-gray-500 dark:text-[#81a1c1]">
          Forms come from the same engine as Conjugation Practice. Look-up covers {"2,700"} common verbs from JMdict (EDRDG, CC BY-SA 4.0). Audio is
          AI-generated. Your progress stays in this browser.
        </p>
      </div>
    </WheelsShell>
  );
}

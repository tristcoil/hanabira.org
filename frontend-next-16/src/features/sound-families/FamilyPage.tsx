// Server shell for the kanji sound-family pages (/kanji/sound-families[/…]).

import Link from "next/link";
import type { ReactNode } from "react";
import BreadcrumbJsonLd from "@/components/BreadcrumbJsonLd";
import DataCredit from "@/components/DataCredit";
import { ComponentGlyph, MINCHO } from "./ComponentGlyph";
import { FAMILIES, FAMILY_INDEX, familyHref, kanjiWithPages, type FamilyIndexEntry } from "./data";
import type { FamilyLang } from "./sound";
import SoundFamilyExplorer from "./SoundFamilyExplorer";
import WheelsShell from "@/features/wheels/WheelsShell";
import type { SoundFamily } from "./types";

const J = ({ children }: { children: ReactNode }) => <span lang="ja">{children}</span>;

const COPY = {
  ja: {
    crumbs: [
      { name: "Kanji", href: "/kanji" },
      { name: "Sound families", href: "/kanji/sound-families" },
    ],
    title: "Kanji sound families",
    native: "形声",
    noun: "kanji",
    joiner: "・",
    font: MINCHO,
    intro: "In most kanji one part carries the meaning and the other the sound. Learn the sound part once and read the whole family.",
    notice: "What to notice: every kanji on the ring shares the part in the centre, and most of them share its sound too - read the ring and the same reading comes round again and again. Green keeps the sound, orange shifted, grey drifted.",
    how: (
      <>
        <p>
          Most kanji are <J>形声文字</J> (keisei moji): a meaning part such as <J>氵</J> water or <J>言</J> words, plus a sound part borrowed
          for its Chinese pronunciation. <J>清 晴 精 請</J> all carry <J>青</J>, and all read <J>セイ</J>.
        </p>
        <p>
          The sounds arrived in Japan more than a thousand years ago, some of them twice (<J>セイ</J> and <J>ショウ</J> are one sound from
          two eras), and not every member kept its voice. The colours say how far each one travelled:
        </p>
      </>
    ),
    keeps: (
      <>
        its main on&apos;yomi is the family sound. Voicing does not count against it: <J>方 ホウ</J> and <J>防 ボウ</J> are the same sound.
      </>
    ),
    shifted: (
      <>
        the family sound survives as a secondary reading (<J>情</J> is mostly <J>ジョウ</J>, but <J>セイ</J> in <J>風情</J>).
      </>
    ),
    drifted: (
      <>
        the sound moved on (<J>待 タイ</J> in the <J>寺 ジ</J> family). Worth knowing, so the trick never misleads you.
      </>
    ),
    credit: <DataCredit what="Sound components, readings and words" sources={["kanjivg", "kanjidic", "jmdict"]} own />,
  },
} as const;

export default function FamilyPage({ family, isIndex, lang = "ja" }: { family: SoundFamily; isIndex: boolean; lang?: FamilyLang }) {
  const c = COPY[lang];
  const families = FAMILIES;
  const index: FamilyIndexEntry[] = FAMILY_INDEX;
  const href = familyHref;
  const at = families.findIndex((f) => f.id === family.id);
  const neighbour = (i: number) => {
    const f = index[(i + index.length) % index.length];
    return { id: f.id, glyph: f.glyph, sounds: f.sounds, ...(f.strokes ? { strokes: f.strokes } : {}) };
  };
  const crumbs = [{ name: "Home", href: "/" }, ...c.crumbs, ...(isIndex ? [] : [{ name: family.glyph, href: href(family.id) }])];
  const kept = family.members.filter((m) => m.fit === "keeps").length;
  const h1Class =
    "text-3xl font-normal tracking-tight font-serif text-gray-900 dark:text-[#eceff4]";

  const body = (
    <>
      <BreadcrumbJsonLd crumbs={crumbs} />
      

      <header className={"mb-2 lg:mb-4"}>
        {isIndex ? (
          <h1 className={h1Class}>
            {c.title}{" "}
            <span lang={lang} className="text-base font-normal text-gray-400 dark:text-[#81a1c1]">
              {c.native}
            </span>
          </h1>
        ) : (
          <h1 className={h1Class}>
            The <ComponentGlyph glyph={family.glyph} strokes={family.strokes} font={c.font} className="font-normal" /> family{" "}
            <span lang={lang} className="font-normal text-indigo-600 dark:text-[#88c0d0]">
              {family.sounds.join(c.joiner)}
            </span>
          </h1>
        )}
        <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
          {isIndex
            ? c.intro
            : `${kept} of ${family.members.length} ${c.noun} built on this part still read ${family.sounds.join(" or ")}. Turn the wheel to meet them.`}
        </p>
        <p className="mt-2 max-w-3xl text-sm text-gray-700 dark:text-[#d8dee9] rounded-md bg-blue-50 dark:bg-[#5e81ac]/30 px-3 py-2">{c.notice}</p>
      </header>

      <SoundFamilyExplorer
        key={family.id}
        family={family}
        prev={neighbour(at - 1)}
        next={neighbour(at + 1)}
        position={at + 1}
        total={families.length}
        linked={kanjiWithPages(family)}
        lang={lang}
      />

      <div className="mt-14 space-y-3">
        <details className="group rounded-lg bg-white dark:bg-[#3b4252] shadow dark:shadow-lg dark:border dark:border-[#4c566a]">
          <summary className="cursor-pointer list-none flex items-center justify-between px-4 py-3 sm:px-6 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
            How sound families work
            <span className="text-gray-400 dark:text-[#81a1c1] transition-transform group-open:rotate-180" aria-hidden="true">
              ⌄
            </span>
          </summary>
          <div className="px-4 pb-5 sm:px-6 text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9] space-y-3">
            {c.how}
            <ul className="space-y-1.5">
              {(
                [
                  ["bg-green-400 dark:bg-[#a3be8c]", "Keeps the sound", c.keeps],
                  ["bg-orange-400 dark:bg-[#d08770]", "Shifted", c.shifted],
                  ["bg-gray-300 dark:bg-[#4c566a]", "Drifted", c.drifted],
                ] as const
              ).map(([dot, label, text]) => (
                <li key={label} className="flex gap-2">
                  <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${dot}`} aria-hidden="true" />
                  <span>
                    <strong className="font-medium">{label}</strong> - {text}
                  </span>
                </li>
              ))}
            </ul>
            {c.credit}
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">Components reviewed by hand. Word audio is AI-generated.</p>
          </div>
        </details>

        <details id="all-families" className="group rounded-lg bg-white dark:bg-[#3b4252] shadow dark:shadow-lg dark:border dark:border-[#4c566a] scroll-mt-4">
          <summary className="cursor-pointer list-none flex items-center justify-between px-4 py-3 sm:px-6 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
            All {families.length} sound families
            <span className="text-gray-400 dark:text-[#81a1c1] transition-transform group-open:rotate-180" aria-hidden="true">
              ⌄
            </span>
          </summary>
          <ul className="px-4 pb-5 sm:px-6 grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9 gap-2">
            {index.map((f) => {
              const current = f.id === family.id;
              return (
                <li key={f.id}>
                  <Link
                    href={href(f.id)}
                    aria-current={current ? "page" : undefined}
                    className={`flex flex-col items-center rounded-md border px-1 py-2 transition-colors ${
                      current
                        ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-blue-300 dark:border-[#5e81ac]"
                        : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                    }`}
                  >
                    <span className="h-9 flex items-center">
                      <ComponentGlyph glyph={f.glyph} strokes={f.strokes} font={c.font} className="text-3xl text-gray-900 dark:text-[#eceff4]" />
                    </span>
                    <span lang={lang} className="mt-1 text-xs text-indigo-600 dark:text-[#88c0d0]">
                      {f.sounds.join(c.joiner)}
                    </span>
                    <span lang={lang} className="mt-0.5 text-xs text-gray-400 dark:text-[#81a1c1] tracking-wider line-clamp-1" style={{ fontFamily: c.font }}>
                      {f.members.slice(0, 4)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </details>
      </div>
    </>
  );

  // The Japanese families are one of the Pattern Wheels.
  if (lang === "ja") return <WheelsShell active="sounds">{body}</WheelsShell>;
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-16">{body}</div>
    </div>
  );
}

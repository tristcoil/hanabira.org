"use client";

// Mix-ups on a wheel, like the other Pattern Wheels: the ring holds the seven
// kinds of mix-up (形 look alike, 音 sound alike, 訓 which kanji, 読 which
// reading, 耳 the ear, 自 が or を, 文 grammar pairs), each with an arc for
// the groups you can tell apart at your level; the centre is today's pair.
// Four bonsai: the wheel, the panel beside it (today's pair, or the selected
// kind's plates), the level chips and the drill. The learner's own mix-ups
// sit with today's pair; every group is also listed, folded, at the bottom.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import Comparator from "@/components/mixups/Comparator";
import MixupDrill from "@/components/mixups/MixupDrill";
import SpecimenPlate, { Plate } from "@/components/mixups/SpecimenPlate";
import Tell from "@/components/mixups/Tell";
import WordHero from "@/components/mixups/WordHero";
import { mincho } from "@/components/mixups/fonts";
import { useQuizStore } from "@/components/quiz/useQuizStore";
import Dial, { type DialItem } from "@/features/dial/Dial";
import { MINCHO } from "@/features/sound-families/ComponentGlyph";
import type { MixupFamily, MixupGroup, MixupLevel } from "@/data/mixups/types";
import {
  ACTIVE_FAMILIES,
  FAMILY_META,
  MIXUP_LEVELS,
  MIXUP_LEVEL_KEY,
  groupBySlug,
  groupGlyphs,
  groupsAtLevel,
  isToldApart,
  pairOfTheDay,
} from "@/features/mixups/data";
import { mergeConfusions, summarizeMine, type ConfusionCount } from "@/features/mixups/mine";
import { useMixupSync } from "@/features/mixups/sync";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";

/** Remembers the selected slice: a family, "grammar", or "all" for the centre. */
const KIND_KEY = "hanabira_mixups_family_v1";
const ROUND_SIZE = 12;

type Kind = MixupFamily | "grammar";
const KINDS: Kind[] = [...ACTIVE_FAMILIES, "grammar"];

const KIND_COPY: Record<Kind, { glyph: string; short: string; title: string; lead: string }> = {
  kanji: { glyph: FAMILY_META.kanji.glyph, short: "look alike", title: FAMILY_META.kanji.label, lead: "The one stroke, dot or part that tells them apart." },
  homophone: {
    glyph: FAMILY_META.homophone.glyph,
    short: "sound alike",
    title: FAMILY_META.homophone.label,
    lead: "Different words that share a sound: the kanji, the context and often the pitch tell them apart.",
  },
  dojikun: {
    glyph: FAMILY_META.dojikun.glyph,
    short: "which kanji",
    title: FAMILY_META.dojikun.label,
    lead: "One word on the tongue, several kanji on paper, each with its own shade of meaning.",
  },
  dokei: { glyph: FAMILY_META.dokei.glyph, short: "which reading", title: FAMILY_META.dokei.label, lead: "One spelling, two readings, two meanings." },
  minimal: {
    glyph: FAMILY_META.minimal.glyph,
    short: "ear",
    title: FAMILY_META.minimal.label,
    lead: "Words one sound apart: a long vowel, a small っ, a dakuten. Best heard, not read.",
  },
  tadoushi: {
    glyph: FAMILY_META.tadoushi.glyph,
    short: "が or を",
    title: FAMILY_META.tadoushi.label,
    lead: "It happens by itself (が) or someone does it (を): one kanji, two verbs.",
  },
  grammar: { glyph: "文", short: "grammar", title: "Grammar that looks alike", lead: "Two patterns side by side, with when to use each. Not tied to a level." },
};

const chip = (active: boolean) =>
  `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium border transition-colors whitespace-nowrap ${
    active
      ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
      : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-300 dark:hover:border-[#5e81ac]"
  }`;

const primary =
  "inline-flex items-center px-5 py-2.5 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]";

/** A grammar look-alike, slimmed by the page for its 文 plate. */
export interface GrammarPair {
  slug: string;
  terms: string[];
  meanings: string;
}

function useWideScreen(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return wide;
}

/** Today's pair as the centre of the wheel: glyphs sized to fit the hub. */
function HubPair({ group }: { group: MixupGroup }) {
  const text = group.family === "dokei" ? group.members[0].text : group.members.map((m) => m.text).join(group.family === "kanji" ? "" : " ");
  const size = Math.min(124, 420 / Math.max(2, [...text].length));
  return (
    <g className="pointer-events-none max-lg:-translate-y-[30px]">
      <text y={-14} fontSize={size} textAnchor="middle" dominantBaseline="central" style={{ fontFamily: MINCHO }} className="fill-gray-900 dark:fill-[#eceff4]" lang="ja">
        {text}
      </text>
      <text y={92} fontSize={26} letterSpacing={7} textAnchor="middle" dominantBaseline="central" className="fill-gray-500 dark:fill-[#81a1c1]">
        TODAY
      </text>
    </g>
  );
}

export default function MixupsClient({ grammar }: { grammar: GrammarPair[] }) {
  const store = useQuizStore();
  useMixupSync(store);
  const wide = useWideScreen();
  const [level, setLevel] = useState<MixupLevel>("N5");
  /** index into KINDS, or -1 for the centre (today's pair) */
  const [sel, setSel] = useState(-1);
  // Groups being drilled right now (a level, a kind, or the learner's own mix-ups).
  const [drill, setDrill] = useState<{ key: string; groups: MixupGroup[] } | null>(null);
  const [today, setToday] = useState<Date | null>(null);
  const [serverPairs, setServerPairs] = useState<ConfusionCount[]>([]);
  const [serverDone, setServerDone] = useState(false);
  const { user } = useUser();
  const userId = user?.sub || "";
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });

  useEffect(() => {
    if (!userId) {
      setServerDone(true);
      return;
    }
    getTokens(setTokens).catch(() => setServerDone(true));
  }, [userId]);

  // Cross-device history of wrong picks (logged-in only; local slips need no fetch).
  useEffect(() => {
    if (!tokens.idToken) return;
    let cancelled = false;
    makeAuthenticatedRequest("GET", "/f-api/v1/my-confusions?min=1", tokens.idToken)
      .then((res) => {
        if (!cancelled && Array.isArray(res?.pairs)) setServerPairs(res.pairs);
      })
      .catch(() => {
        /* the local half still works */
      })
      .finally(() => {
        if (!cancelled) setServerDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [tokens.idToken]);

  useEffect(() => {
    setToday(new Date());
    try {
      const saved = localStorage.getItem(MIXUP_LEVEL_KEY) as MixupLevel | null;
      if (saved && MIXUP_LEVELS.includes(saved)) setLevel(saved);
      const kind = localStorage.getItem(KIND_KEY);
      if (kind && kind !== "all") setSel(KINDS.indexOf(kind as Kind));
    } catch {}
  }, []);

  const pickLevel = (l: MixupLevel) => {
    setLevel(l);
    setDrill(null);
    try {
      localStorage.setItem(MIXUP_LEVEL_KEY, l);
    } catch {}
  };

  const pickKind = (i: number) => {
    setSel(i);
    setDrill(null);
    try {
      localStorage.setItem(KIND_KEY, i < 0 ? "all" : KINDS[i]);
    } catch {}
  };

  const levelGroups = useMemo(() => groupsAtLevel(level), [level]);
  const kind: Kind | null = sel >= 0 ? KINDS[sel] : null;
  const kindGroups = useMemo(() => kind && kind !== "grammar" ? levelGroups.filter((g) => g.family === kind) : [], [kind, levelGroups]);
  const toldIn = (gs: MixupGroup[]) => store.mounted ? gs.filter((g) => isToldApart(store.stats.mastery, g.slug)).length : 0;
  const tested = store.mounted && Object.keys(store.stats.mastery).some((k) => k.startsWith("mixup:"));
  // The daily pair needs the client clock; until then show the level's first group.
  const hero = (today && pairOfTheDay(level, today)) || levelGroups[0];
  const levelsWithContent = MIXUP_LEVELS.filter((l) => groupsAtLevel(l).length > 0);

  const mine = useMemo(() => summarizeMine(mergeConfusions(store.stats.confusions ?? {}, serverPairs)), [store.stats.confusions, serverPairs]);
  const mineGroups = useMemo(() => mine.groups.map((g) => groupBySlug(g.slug)).filter((g): g is MixupGroup => !!g), [mine.groups]);

  // /japanese/mix-ups?mine=1 (e.g. from a quiz result) opens straight into the personal drill.
  const [mineRequested, setMineRequested] = useState(false);
  useEffect(() => {
    setMineRequested(new URLSearchParams(window.location.search).get("mine") === "1");
  }, []);
  useEffect(() => {
    if (!mineRequested || !store.mounted || !serverDone) return;
    setMineRequested(false);
    if (mineGroups.length) {
      setSel(-1);
      setDrill({ key: "mine", groups: mineGroups });
    }
  }, [mineRequested, store.mounted, serverDone, mineGroups]);

  const items: DialItem[] = KINDS.map((k) => {
    const c = KIND_COPY[k];
    const gs = k === "grammar" ? [] : levelGroups.filter((g) => g.family === k);
    const n = k === "grammar" ? grammar.length : gs.length;
    return {
      key: k,
      label: c.glyph,
      sub: `${c.short}\n${n}`,
      subSize: 25,
      ariaLabel: k === "grammar" ? `${c.title}: ${n} pairs` : `${c.title}: ${n} groups at ${level}`,
      sectorClass: "fill-white dark:fill-[#3b4252]",
      selectedClass: "fill-indigo-50 dark:fill-[#5e81ac]/40",
      subClass: "fill-gray-500 dark:fill-[#d8dee9]",
      progress: k !== "grammar" && tested && gs.length ? toldIn(gs) / gs.length : undefined,
    };
  });

  const drillButton = (groups: MixupGroup[], key: string, label: string) =>
    groups.length > 0 && (
      <div className="mt-5 pt-4 border-t border-gray-100 dark:border-[#4c566a] flex flex-wrap items-center gap-4">
        <button type="button" onClick={() => setDrill({ key, groups })} className={primary}>
          {label}
        </button>
        <span className="text-sm text-gray-500 dark:text-[#81a1c1]">
          {toldIn(groups)} of {groups.length} told apart
        </span>
      </div>
    );

  const todayPanel = (
    <>
      {(mine.groups.length > 0 || mine.others.length > 0) && (
        <section className="mb-5 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg p-4 sm:p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold text-gray-900 dark:text-[#eceff4]">Your mix-ups</h2>
            <span className="text-xs text-gray-400 dark:text-[#81a1c1]">from your quiz answers</span>
          </div>
          {mine.groups.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {mine.groups.slice(0, 8).map((g) => (
                <Link
                  key={g.slug}
                  href={`/japanese/mix-ups/${g.slug}`}
                  className="inline-flex items-baseline gap-2 px-3 py-1.5 rounded-md border border-gray-200 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
                >
                  <span className={`text-lg font-bold text-gray-900 dark:text-[#eceff4] ${mincho.className}`} lang="ja">
                    {g.title.replace(/ vs /g, " ")}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-[#81a1c1]">×{g.count}</span>
                </Link>
              ))}
            </div>
          )}
          {mine.others.length > 0 && (
            <p className="mt-3 text-xs text-gray-500 dark:text-[#81a1c1]">
              Other repeat slips: <span lang="ja">{mine.others.map((o) => `${o.word} → ${o.picked} ×${o.count}`).join(" · ")}</span>
            </p>
          )}
          {mineGroups.length > 0 && (
            <button
              type="button"
              onClick={() => setDrill({ key: "mine", groups: mineGroups })}
              className="mt-4 inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            >
              Drill my mix-ups
            </button>
          )}
        </section>
      )}
      {hero && (
        <section className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg p-4 sm:p-6">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-400 dark:text-[#81a1c1]">Pair of the day · {level}</p>
          <div className="mt-3 bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4 sm:p-6">
            {hero.family === "kanji" ? (
              <Comparator key={hero.slug} cycles={3} members={hero.members.map((m) => ({ text: m.text, meaning: m.meaning, paths: [], diff: [] }))} />
            ) : (
              <WordHero group={hero} size="md" />
            )}
          </div>
          <Link href={`/japanese/mix-ups/${hero.slug}`} className="group block mt-4">
            <Tell text={hero.tell} className="text-base leading-relaxed text-gray-900 dark:text-[#eceff4]" />
            <span className="mt-2 inline-block text-sm text-indigo-600 dark:text-[#88c0d0] group-hover:text-indigo-800 dark:group-hover:text-[#5e81ac]">
              See the difference →
            </span>
          </Link>
          {drillButton(levelGroups, level, `Drill ${level} mix-ups`)}
        </section>
      )}
    </>
  );

  const kindPanel = kind && (
    <section aria-labelledby="kind-title">
      <p className="flex items-center gap-2 text-xs uppercase tracking-[0.14em] text-gray-500 dark:text-[#81a1c1]">
        <span lang="ja" className={`text-xl normal-case tracking-normal text-gray-900 dark:text-[#eceff4] ${mincho.className}`}>
          {KIND_COPY[kind].glyph}
        </span>
        {kind === "grammar" ? `${grammar.length} pairs · every level` : `${level} · ${kindGroups.length} ${kindGroups.length === 1 ? "group" : "groups"}`}
      </p>
      <h2 id="kind-title" className="mt-2 text-2xl font-normal tracking-tight font-serif text-gray-900 dark:text-[#eceff4]">
        {KIND_COPY[kind].title}
      </h2>
      <p className="mt-2 text-sm text-gray-600 dark:text-[#d8dee9]">{KIND_COPY[kind].lead}</p>
      {kind === "grammar" ? (
        <>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
            {grammar.map((c) => (
              <Plate key={c.slug} href={`/japanese/grammar-compare/${c.slug}`} glyphs={c.terms} size="text-lg sm:text-xl" stack meanings={c.meanings} />
            ))}
          </div>
          <p className="mt-4 text-sm text-gray-500 dark:text-[#81a1c1]">
            Practise them in the{" "}
            <Link href="/japanese/grammar-quiz" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
              grammar quiz
            </Link>
            .
          </p>
        </>
      ) : kindGroups.length ? (
        <>
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
            {kindGroups.map((g) => (
              <SpecimenPlate key={g.slug} group={g} done={store.mounted && isToldApart(store.stats.mastery, g.slug)} />
            ))}
          </div>
          {drillButton(kindGroups, `${level}-${kind}`, `Drill ${level} · ${KIND_COPY[kind].short}`)}
        </>
      ) : (
        <p className="mt-4 col-span-full bg-gray-50 dark:bg-[#2e3440] p-4 rounded-md text-sm text-gray-500 dark:text-[#81a1c1]">
          No {KIND_COPY[kind].short} mix-ups open at {level}. Try another level above.
        </p>
      )}
    </section>
  );

  return (
    <div>
      <div className="-mx-4 px-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="JLPT level">
        {levelsWithContent.map((l) => (
          <button key={l} type="button" role="tab" aria-selected={l === level} className={chip(l === level)} onClick={() => pickLevel(l)}>
            {l}
            <span className="text-xs opacity-60">{groupsAtLevel(l).length}</span>
          </button>
        ))}
      </div>

      <header className="mt-4 mb-2 lg:mb-4">
        <h1 className="text-3xl font-normal tracking-tight font-serif text-gray-900 dark:text-[#eceff4]">
          Mix-ups{" "}
          <span lang="ja" className="text-base text-gray-400 dark:text-[#81a1c1]">
            紛らわしい
          </span>
        </h1>
        <p className="mt-3 max-w-3xl text-sm text-gray-700 dark:text-[#d8dee9] rounded-md bg-blue-50 dark:bg-[#5e81ac]/30 px-3 py-2">
          What to notice: every mix-up has one tell - a stroke, a dot, a sound, a particle. The ring holds the seven kinds of mix-up; the centre is
          today&apos;s pair.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-4 lg:gap-14 items-start">
        <section aria-label="Kinds of mix-up" className="min-w-0 lg:sticky lg:top-6">
          <div className="relative mx-auto w-full max-w-[34rem] overflow-hidden aspect-[100/72] lg:aspect-square lg:overflow-visible">
            <div className="absolute inset-x-0 top-0 aspect-square">
              <Dial
                items={items}
                selected={sel}
                onSelect={pickKind}
                pointerAngle={wide ? 0 : 90}
                ariaLabel="Seven kinds of mix-up. Arrow keys turn the wheel; the centre is today's pair."
                hubLabel={hero ? `Today's pair: ${groupGlyphs(hero)}` : undefined}
                labelFont={MINCHO}
                labelSize={92}
                hub={hero ? <HubPair group={hero} /> : null}
              />
            </div>
            <div className="lg:hidden pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-b from-gray-50/0 to-gray-50 dark:from-[#2e3440]/0 dark:to-[#2e3440]" />
          </div>
          {tested && <p className="mt-2 text-center text-[11px] text-gray-400 dark:text-[#81a1c1]">The arcs show the {level} groups you can tell apart</p>}
        </section>

        <section aria-live="polite" className="min-w-0">
          {drill ? (
            <MixupDrill key={drill.key} groups={drill.groups} size={ROUND_SIZE} store={store} onClose={() => setDrill(null)} />
          ) : sel < 0 ? (
            todayPanel
          ) : (
            kindPanel
          )}
        </section>
      </div>

      {/* Every group, folded: one tap away for browsing, and in the page for search. */}
      <details className="group mt-14 rounded-lg bg-white dark:bg-[#3b4252] shadow dark:shadow-lg dark:border dark:border-[#4c566a]">
        <summary className="cursor-pointer list-none flex items-center justify-between px-4 py-3 sm:px-6 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
          All {levelsWithContent.reduce((n, l) => n + groupsAtLevel(l).length, 0)} mix-ups and {grammar.length} grammar pairs
          <span className="text-gray-400 dark:text-[#81a1c1] transition-transform group-open:rotate-180" aria-hidden="true">
            ⌄
          </span>
        </summary>
        <div className="px-4 pb-5 sm:px-6 space-y-5">
          {levelsWithContent.map((l) => (
            <div key={l}>
              <p className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1]">{l}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm leading-relaxed">
                {groupsAtLevel(l).map((g) => (
                  <Link key={g.slug} href={`/japanese/mix-ups/${g.slug}`} lang="ja" className="text-gray-700 dark:text-[#d8dee9] hover:text-indigo-600 dark:hover:text-[#88c0d0]">
                    {groupGlyphs(g)}
                  </Link>
                ))}
              </p>
            </div>
          ))}
          <div>
            <p className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1]">Grammar</p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm leading-relaxed">
              {grammar.map((c) => (
                <Link key={c.slug} href={`/japanese/grammar-compare/${c.slug}`} lang="ja" className="text-gray-700 dark:text-[#d8dee9] hover:text-indigo-600 dark:hover:text-[#88c0d0]">
                  {c.terms.join(" / ")}
                </Link>
              ))}
            </p>
          </div>
        </div>
      </details>

      <p className="mt-8 text-sm text-gray-500 dark:text-[#81a1c1]">
        Mixing up kana instead? See the{" "}
        <Link href="/japanese/kana" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
          kana look-alikes
        </Link>
        . More practice:{" "}
        <Link href="/japanese/kanji-quiz" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
          kanji quiz
        </Link>
        ,{" "}
        <Link href="/japanese/jlpt-drills" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
          JLPT drills
        </Link>
        . Stroke data from KanjiVG (CC BY-SA 3.0); audio is AI-generated.
      </p>
    </div>
  );
}

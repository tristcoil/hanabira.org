"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon, SpeakerWaveIcon, Squares2X2Icon } from "@heroicons/react/24/outline";
import Dial, { type DialItem } from "@/features/dial/Dial";
import { playAudio } from "@/components/scripts/audio";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import { KANJI_STATE_META } from "@/features/coverage/kanjiState";
import type { StudyLang } from "@/lib/studyLang";
import { ComponentGlyph, ComponentGlyphSvg, MINCHO } from "./ComponentGlyph";
import { soundKey as keyFor, type FamilyLang } from "./sound";
import type { SoundFamily, SoundFit, SoundMember, SoundWord } from "./types";

interface Neighbour {
  id: string;
  glyph: string;
  sounds: string[];
  strokes?: SoundFamily["strokes"];
}

interface Props {
  family: SoundFamily;
  prev: Neighbour;
  next: Neighbour;
  position: number;
  total: number;
  /** members with a character page (/kanji/…) */
  linked: string[];
  lang?: FamilyLang;
}

/** The Japanese wheel knows which members the learner knows (the kanji plane). */
function useKnownKanjiSet(): ReadonlySet<string> | null {
  return useKnownKanji()?.known ?? null;
}

interface LangSpec {
  font: string;
  joiner: string;
  reading: string;
  noun: string;
  base: string;
  page: (k: string) => string;
  more: (k: string) => string;
  audio: (w: SoundWord) => string;
  /** the study language a member word is tracked in */
  study: StudyLang;
  /** a member word's knowledge key */
  wordKey: (w: SoundWord) => string;
  /** optional: the members the learner knows (a hook) */
  knownSet?: () => ReadonlySet<string> | null;
  /** inline style of a member word */
  wordStyle?: { fontFamily: string };
}

const enc = encodeURIComponent;
/** Everything a wheel's language decides. */
const LANG: Record<FamilyLang, LangSpec> = {
  ja: {
    font: MINCHO,
    joiner: "・",
    reading: "On",
    noun: "kanji",
    base: "/kanji/sound-families",
    page: (k: string) => `/kanji/${enc(k)}`,
    more: (k: string) => `Stroke order and more for ${k}`,
    audio: (w: SoundWord) => `/d-api/v1/audio/v_${enc(w.w)}.mp3`,
    study: "ja",
    wordKey: (w: SoundWord) => w.w,
    knownSet: useKnownKanjiSet,
  },
};

const FIT: Record<SoundFit, { sector: string; selected: string; text: string; dot: string; chip: string; legend: string }> = {
  keeps: {
    sector: "fill-green-100 dark:fill-[#a3be8c]/25",
    selected: "fill-green-200 dark:fill-[#a3be8c]/45",
    text: "fill-green-700 dark:fill-[#a3be8c]",
    dot: "bg-green-400 dark:bg-[#a3be8c]",
    chip: "bg-green-50 text-green-700 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]",
    legend: "keep the sound",
  },
  shifted: {
    sector: "fill-orange-100 dark:fill-[#d08770]/25",
    selected: "fill-orange-200 dark:fill-[#d08770]/45",
    text: "fill-orange-700 dark:fill-[#d08770]",
    dot: "bg-orange-400 dark:bg-[#d08770]",
    chip: "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]",
    legend: "shifted",
  },
  drifted: {
    sector: "fill-gray-100 dark:fill-[#4c566a]/50",
    selected: "fill-gray-200 dark:fill-[#4c566a]",
    text: "fill-gray-500 dark:fill-[#81a1c1]",
    dot: "bg-gray-300 dark:bg-[#4c566a]",
    chip: "bg-gray-100 text-gray-600 dark:bg-[#4c566a]/60 dark:text-[#d8dee9]",
    legend: "drifted",
  },
};

const CSS = `
@keyframes sf-brush{from{clip-path:inset(0 0 100% 0);opacity:.2;transform:translateY(-6px)}to{clip-path:inset(0 0 0 0);opacity:1;transform:none}}
@keyframes sf-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.sf-brush{animation:sf-brush .85s cubic-bezier(.3,.7,.2,1) both}
.sf-rise{animation:sf-rise .35s ease both}
@media (prefers-reduced-motion:reduce){.sf-brush,.sf-rise{animation:none}}
`;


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

function WordAudio({ word, lang }: { word: SoundWord; lang: FamilyLang }) {
  const [playing, setPlaying] = useState(false);
  const fallback = LANG[lang].audio(word);
  return (
    <button
      type="button"
      onClick={() => playAudio(word.audio ?? fallback, word.audio ? fallback : undefined, setPlaying)}
      aria-label={`Play ${word.w}`}
      className={`p-1.5 rounded-md transition-colors ${
        playing ? "text-indigo-600 dark:text-[#88c0d0]" : "text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
      }`}
    >
      <SpeakerWaveIcon className="w-4 h-4" />
    </button>
  );
}

function Kana({ word }: { word: SoundWord }) {
  if (!word.hl) return <>{word.kana}</>;
  const [a, b] = word.hl;
  return (
    <>
      {word.kana.slice(0, a)}
      <span className="text-indigo-600 dark:text-[#88c0d0] font-medium">{word.kana.slice(a, b)}</span>
      {word.kana.slice(b)}
    </>
  );
}

/** KANJIDIC kun notation → display: は.れる → は + muted れる; affix dashes dropped. */
function kunForms(kun: string[]): { stem: string; oku: string }[] {
  const seen = new Set<string>();
  const out: { stem: string; oku: string }[] = [];
  for (const k of kun) {
    const [stem, oku = ""] = k.replace(/-/g, "").split(".");
    if (!stem || seen.has(stem + oku)) continue;
    seen.add(stem + oku);
    out.push({ stem, oku });
  }
  return out;
}

function FitChip({ member, sounds, lang }: { member: SoundMember; sounds: string[]; lang: FamilyLang }) {
  const main = member.on[0];
  const kept = member.on.find((o) => sounds.includes(o)) ?? member.on.find((o) => sounds.some((s) => keyFor(s, lang) === keyFor(o, lang)));
  const text = member.fit === "keeps" ? `Keeps the sound ${main}` : member.fit === "shifted" ? `Mostly ${main} now - ${kept} survives` : `Drifted to ${main}`;
  return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${FIT[member.fit].chip}`}>{text}</span>;
}

function Detail({ family, member, isHead, linked, lang }: { family: SoundFamily; member: SoundMember; isHead: boolean; linked: boolean; lang: FamilyLang }) {
  const L = LANG[lang];
  const soundKey = (s: string) => keyFor(s, lang);
  const soundKeys = new Set(family.sounds.map(soundKey));
  const { get: wordState } = useLexemeStates(member.words.map(L.wordKey), L.study, { flags: true });
  // the family sound this member carries (残 ザン is the サン half of セン・サン)
  const carried = family.sounds.find((s) => member.on.some((o) => soundKey(o) === soundKey(s))) ?? family.sounds[0];
  return (
    <div key={member.k} className="min-w-0">
      <div className="flex items-start gap-5">
        <div className="shrink-0 w-28 h-28 sm:w-36 sm:h-36 rounded-2xl bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg flex items-center justify-center">
          <span lang={lang} className="sf-brush text-7xl sm:text-8xl leading-none text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: L.font }}>
            {member.k}
          </span>
        </div>
        <div className="min-w-0 pt-1 sf-rise">
          <p className="text-xl sm:text-2xl font-medium text-gray-900 dark:text-[#eceff4] line-clamp-2">{member.meaning}</p>
          {isHead ? (
            <p className="mt-2 text-sm text-gray-600 dark:text-[#d8dee9]">
              The sound component itself. Its family reads{" "}
              <span lang={lang} className="text-indigo-600 dark:text-[#88c0d0] font-medium">
                {family.sounds.join(L.joiner)}
              </span>
              .
            </p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-sm" aria-label={`${member.parts.map((p) => p.m).join(" and ")} plus the sound ${carried}`}>
                {member.parts.map((p) => (
                  <span key={p.c} className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 dark:bg-[#5e81ac]/30 px-2 py-1">
                    <span lang={lang} className="text-lg leading-none text-gray-900 dark:text-[#eceff4]">
                      {p.c}
                    </span>
                    <span className="text-xs text-gray-600 dark:text-[#d8dee9]">{p.m}</span>
                  </span>
                ))}
                <span className="text-gray-400 dark:text-[#81a1c1]">+</span>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-orange-50 dark:bg-[#d08770]/30 px-2 py-1">
                  <ComponentGlyph glyph={family.glyph} strokes={family.strokes} font={L.font} className="text-lg leading-none text-gray-900 dark:text-[#eceff4]" />
                  <span lang={lang} className="text-xs text-orange-700 dark:text-[#d08770]">
                    {carried}
                  </span>
                </span>
              </div>
              <div className="mt-3">
                <FitChip member={member} sounds={family.sounds} lang={lang} />
              </div>
            </>
          )}
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm sf-rise">
        <dt className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1] pt-0.5">{L.reading}</dt>
        <dd lang={lang} className="flex flex-wrap gap-1.5">
          {member.on.map((o) => (
            <span
              key={o}
              className={`px-2 py-0.5 rounded-md ${
                soundKeys.has(soundKey(o))
                  ? "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770] font-medium"
                  : "text-gray-600 dark:text-[#d8dee9]"
              }`}
            >
              {o}
            </span>
          ))}
        </dd>
        {member.kun.length > 0 && (
          <>
            <dt className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1] pt-0.5">Kun</dt>
            <dd lang="ja" className="flex flex-wrap gap-x-3 gap-y-1 px-2 text-gray-700 dark:text-[#d8dee9]">
              {kunForms(member.kun).map(({ stem, oku }) => (
                <span key={stem + oku}>
                  {stem}
                  {oku && <span className="text-gray-400 dark:text-[#81a1c1]">{oku}</span>}
                </span>
              ))}
            </dd>
          </>
        )}
      </dl>

      {member.words.length > 0 ? (
        <ul className="mt-5 divide-y divide-gray-200 dark:divide-[#4c566a] border-y border-gray-200 dark:border-[#4c566a] sf-rise">
          {member.words.map((w) => (
            <li key={w.w} className="flex items-center gap-3 py-2.5">
              <span lang={lang} className="relative text-lg text-gray-900 dark:text-[#eceff4] shrink-0" style={L.wordStyle}>
                {w.w}
                {/* absolute, so the row reads the same with no state */}
                <WordStateDot word={L.wordKey(w)} lang={L.study} state={wordState(L.wordKey(w))} dossier className="absolute -right-2 top-0" />
              </span>
              <span lang={lang} className="text-sm text-gray-600 dark:text-[#d8dee9] shrink-0">
                <Kana word={w} />
              </span>
              <span className="text-sm text-gray-500 dark:text-[#81a1c1] truncate min-w-0 flex-1">{w.en}</span>
              {w.level && <span className="text-[10px] text-gray-400 dark:text-[#81a1c1] shrink-0">{w.level}</span>}
              <WordAudio word={w} lang={lang} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-sm text-gray-500 dark:text-[#81a1c1] italic">No common words with {member.k} in our lists yet</p>
      )}

      {linked && (
        <Link
          href={L.page(member.k)}
          className="inline-flex mt-4 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
        >
          {L.more(member.k)} →
        </Link>
      )}
    </div>
  );
}

export default function SoundFamilyExplorer(props: Props) {
  const knownSet = LANG[props.lang ?? "ja"].knownSet;
  return knownSet ? <WithKnownSet {...props} useKnownSet={knownSet} /> : <Explorer {...props} known={null} />;
}

/** Mounted only for a language whose table entry can say which members are known. */
function WithKnownSet({ useKnownSet, ...props }: Props & { useKnownSet: () => ReadonlySet<string> | null }) {
  const known = useKnownSet();
  return <Explorer {...props} known={known} />;
}

function Explorer({ family, prev, next, position, total, linked, lang = "ja", known }: Props & { known: ReadonlySet<string> | null }) {
  const L = LANG[lang];
  const [selected, setSelected] = useState(0);
  const wide = useWideScreen();
  const linkedSet = useMemo(() => new Set(linked), [linked]);

  // ?k=清 preselects a member (links from the kanji pages); keep it in sync.
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get("k");
    if (!k) return;
    if (family.head?.k === k) setSelected(-1);
    else {
      const i = family.members.findIndex((m) => m.k === k);
      if (i >= 0) setSelected(i);
    }
  }, [family]);

  const select = (i: number) => {
    setSelected(i);
    const k = i < 0 ? family.head?.k : family.members[i]?.k;
    const url = new URL(window.location.href);
    if (k && i !== 0) url.searchParams.set("k", k);
    else url.searchParams.delete("k");
    window.history.replaceState(window.history.state, "", url);
  };

  const items: DialItem[] = family.members.map((m) => ({
    key: m.k,
    label: m.k,
    sub: m.on[0],
    ariaLabel: `${m.k}, ${m.meaning.split(",")[0]}, read ${m.on[0]} - ${m.fit === "keeps" ? "keeps the family sound" : m.fit === "shifted" ? "family sound is a secondary reading" : "sound drifted"}${known?.has(m.k) ? " - you know it" : ""}`,
    sectorClass: FIT[m.fit].sector,
    selectedClass: FIT[m.fit].selected,
    subClass: FIT[m.fit].text,
    ...(known?.has(m.k) ? { mark: KANJI_STATE_META.known.text } : {}),
  }));
  const knownCount = known ? family.members.filter((m) => known.has(m.k)).length : 0;

  const counts = (["keeps", "shifted", "drifted"] as SoundFit[]).map((f) => [f, family.members.filter((m) => m.fit === f).length] as const);
  const isHead = selected < 0 && !!family.head;
  const member = isHead ? family.head! : family.members[Math.max(0, selected)];
  const nav = "w-11 h-11 rounded-full grid place-items-center border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]";

  return (
    <>
      <style>{CSS}</style>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-4 lg:gap-14 items-center">
        <section aria-label={`The ${family.glyph} sound family`} className="min-w-0">
          <div className="relative mx-auto w-full max-w-[34rem] overflow-hidden aspect-[100/72] lg:aspect-square lg:overflow-visible">
            {/* in the dial's empty corner, so nothing moves when it arrives */}
            {knownCount > 0 && (
              <p className="absolute left-0 top-0 z-10 pointer-events-none inline-flex items-center gap-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">
                <span className={`w-1.5 h-1.5 rounded-full ${KANJI_STATE_META.known.dot}`} aria-hidden="true" />
                You know {knownCount} of {family.members.length}
              </p>
            )}
            <div className="absolute inset-x-0 top-0 aspect-square">
              <Dial
                items={items}
                selected={selected < 0 && !family.head ? 0 : selected}
                onSelect={select}
                pointerAngle={wide ? 0 : 90}
                ariaLabel={`Kanji sharing ${family.glyph}. Arrow keys turn the wheel.`}
                hubLabel={family.head ? `${family.glyph} itself, read ${family.head.on[0]}` : undefined}
                labelFont={L.font}
                hub={
                  <g className="pointer-events-none max-lg:-translate-y-[30px]">
                    <ComponentGlyphSvg
                      glyph={family.glyph}
                      strokes={family.strokes}
                      size={180}
                      y={-24}
                      font={L.font}
                      className="fill-gray-900 text-gray-900 dark:fill-[#eceff4] dark:text-[#eceff4]"
                    />
                    <text y={104} fontSize={40} letterSpacing={6} textAnchor="middle" dominantBaseline="central" className="fill-indigo-600 dark:fill-[#88c0d0]" lang={lang}>
                      {family.sounds.join(L.joiner)}
                    </text>
                  </g>
                }
              />
            </div>
            <div className="lg:hidden pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-b from-gray-50/0 to-gray-50 dark:from-[#2e3440]/0 dark:to-[#2e3440]" />
          </div>

          <p className="mt-1 lg:mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-[#81a1c1]">
            {counts
              .filter(([, c]) => c > 0)
              .map(([f, c]) => (
                <span key={f} className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${FIT[f].dot}`} aria-hidden="true" />
                  {c} {FIT[f].legend}
                </span>
              ))}
          </p>

          <div className="mt-4 flex items-center justify-center gap-3">
            <Link href={`${L.base}/${enc(prev.id)}`} className={nav} aria-label={`Previous family: ${prev.glyph} ${prev.sounds.join("/")}`}>
              <ChevronLeftIcon className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={() => {
                const el = document.getElementById("all-families") as HTMLDetailsElement | null;
                if (!el) return;
                el.open = true;
                el.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="h-11 px-4 rounded-full inline-flex items-center gap-2 border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-sm text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            >
              <Squares2X2Icon className="w-4 h-4 text-gray-400 dark:text-[#81a1c1]" />
              {position} of {total}
            </button>
            <Link href={`${L.base}/${enc(next.id)}`} className={nav} aria-label={`Next family: ${next.glyph} ${next.sounds.join("/")}`}>
              <ChevronRightIcon className="w-4 h-4" />
            </Link>
          </div>
        </section>

        <section aria-label={`Selected ${L.noun}`} className="min-w-0">
          <p className="sr-only" aria-live="polite">
            {member.k}, {member.meaning}, read {member.on.join(", ")}
          </p>
          <Detail family={family} member={member} isHead={isHead} linked={linkedSet.has(member.k)} lang={lang} />
        </section>
      </div>
    </>
  );
}

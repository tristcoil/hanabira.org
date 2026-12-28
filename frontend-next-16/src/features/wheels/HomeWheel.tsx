"use client";

// The home wheel: one slice per Pattern Wheel. Tap a slice to see what it
// teaches (tap it again, or Open, to go in). Tap 回す in the centre - or flick
// the ring - and it spins like a prize wheel, lands on a wheel and asks one
// quick question from that wheel's own engine. Answers feed the same arcs the
// wheels show, so a spin is practice, not a side game.

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import Dial, { type DialHandle, type DialItem } from "@/features/dial/Dial";
import PetalBurst, { type PetalBurstHandle } from "@/features/dial/PetalBurst";
import { useMastery } from "@/features/dial/mastery";
import { useQuizStore } from "@/components/quiz/useQuizStore";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { playAudio } from "@/components/scripts/audio";
import { MINCHO } from "@/features/sound-families/ComponentGlyph";
import { MIXUP_LEVELS, MIXUP_LEVEL_KEY, isToldApart } from "@/features/mixups/mastery";
import type { MixupLevel } from "@/data/mixups/types";
import { LAST_WHEEL_KEY, WHEELS, wheelIndex, type WheelId } from "./registry";
import {
  COUNT_KEYS,
  VERB_KEYS,
  countQuestion,
  mixupQuestion,
  nextWheel,
  soundQuestion,
  verbQuestion,
  type SpinPools,
  type SpinQuestion,
} from "./spin";

const CSS = `
@keyframes hw-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes hw-shake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
.hw-rise{animation:hw-rise .35s ease both}
.hw-shake{animation:hw-shake .3s ease}
@media (prefers-reduced-motion:reduce){.hw-rise,.hw-shake{animation:none}}
`;

type Phase = "browse" | "spinning" | "question";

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

function Meter({ value, text }: { value: number; text: string }) {
  return (
    <div className="mt-5 max-w-xs">
      <div className="flex justify-between gap-3 text-xs text-gray-500 dark:text-[#81a1c1]">
        <span>Your wheel</span>
        <span>{text}</span>
      </div>
      <div className="mt-1.5 h-1.5 rounded-full bg-gray-200 dark:bg-[#434c5e] overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width] duration-700 ${value >= 0.8 ? "bg-green-500 dark:bg-[#a3be8c]" : "bg-indigo-500 dark:bg-[#88c0d0]"}`}
          style={{ width: `${Math.round(Math.min(1, value) * 100)}%` }}
        />
      </div>
    </div>
  );
}

const EMPTY: SpinPools = { sounds: [], mixups: [], grammar: [] };

export default function HomeWheel({ mixupSlugs }: { mixupSlugs: Record<MixupLevel, string[]> }) {
  const router = useRouter();
  const wide = useWideScreen();
  const dial = useRef<DialHandle>(null);
  const petals = useRef<PetalBurstHandle>(null);
  const { record, progress } = useMastery();
  const store = useQuizStore();

  const [selected, setSelected] = useState(0);
  const [shown, setShown] = useState(0); // the wheel the browse panel describes
  const [phase, setPhase] = useState<Phase>("browse");
  const [q, setQ] = useState<SpinQuestion | null>(null);
  const [wrong, setWrong] = useState<number[]>([]);
  const [solved, setSolved] = useState(false);
  const [hint, setHint] = useState(false);
  const [streak, setStreak] = useState(0);
  const [spins, setSpins] = useState(0);
  const [level, setLevel] = useState<MixupLevel>("N5");
  const lastLanded = useRef<WheelId | null>(null);
  const pools = useRef<SpinPools | null>(null);
  const poolsLoading = useRef<Promise<SpinPools> | null>(null);

  // Face the wheel used last; fetch the question pools in the background.
  useEffect(() => {
    try {
      const last = wheelIndex(localStorage.getItem(LAST_WHEEL_KEY) as WheelId);
      if (last >= 0) {
        setSelected(last);
        setShown(last);
      }
      const l = localStorage.getItem(MIXUP_LEVEL_KEY) as MixupLevel | null;
      if (l && MIXUP_LEVELS.includes(l)) setLevel(l);
    } catch {
      /* first visit or private mode: start at 動 */
    }
    poolsLoading.current = fetch("/api/wheels/pools")
      .then((r) => (r.ok ? (r.json() as Promise<SpinPools>) : EMPTY))
      .catch(() => EMPTY)
      .then((p) => (pools.current = p));
  }, []);

  // ---- progress: the same keys the wheels write ----
  const known = (keys: string[]) => keys.filter((k) => (progress(k) ?? 0) >= 0.8).length;
  const touched = (keys: string[]) => keys.some((k) => progress(k) !== undefined);
  const levelSlugs = mixupSlugs[level] ?? [];
  const told = store.mounted ? levelSlugs.filter((s) => isToldApart(store.stats.mastery, s)).length : 0;
  const mixTouched = store.mounted && levelSlugs.some((s) => store.stats.mastery[`mixup:${s}`]);
  const meters: ({ value: number; text: string } | null)[] = [
    touched(VERB_KEYS) ? { value: known(VERB_KEYS) / VERB_KEYS.length, text: `${known(VERB_KEYS)} of ${VERB_KEYS.length} slices known` } : null,
    touched(COUNT_KEYS) ? { value: known(COUNT_KEYS) / COUNT_KEYS.length, text: `${known(COUNT_KEYS)} of ${COUNT_KEYS.length} slices known` } : null,
    null, // the sound wheel is for reading; its spins still count toward this later
    mixTouched && levelSlugs.length ? { value: told / levelSlugs.length, text: `${told} of ${levelSlugs.length} ${level} groups told apart` } : null,
  ];

  const items: DialItem[] = WHEELS.map((w, i) => ({
    key: w.id,
    label: w.glyph,
    sub: w.label,
    subSize: 30,
    ariaLabel: `${w.name}: ${w.title}`,
    sectorClass: w.tint.sector,
    selectedClass: w.tint.selected,
    subClass: w.tint.sub,
    progress: meters[i]?.value,
  }));

  // ---- the spin ----
  const makeQuestion = useCallback(
    async (wheel: WheelId): Promise<SpinQuestion> => {
      const r = Math.random;
      if (wheel === "verbs") return verbQuestion(r, progress);
      if (wheel === "counting") return countQuestion(r, progress);
      const p = pools.current ?? (await poolsLoading.current) ?? EMPTY;
      if (wheel === "sounds" && p.sounds.length) return soundQuestion(p.sounds, r, progress);
      if (wheel === "mixups" && (p.mixups.length || p.grammar.length))
        return mixupQuestion(p, level, r, (slug) => isToldApart(store.stats.mastery, slug));
      return verbQuestion(r, progress);
    },
    [progress, level, store.stats.mastery]
  );

  const spin = useCallback(
    async (dir: 1 | -1 = 1) => {
      if (phase === "spinning") return;
      // Until the pools arrive, land only where a question can be made.
      const ready = !!pools.current && (pools.current.sounds.length > 0 || pools.current.mixups.length > 0);
      let wheel = nextWheel(Math.random, lastLanded.current);
      if (!ready && (wheel === "sounds" || wheel === "mixups")) wheel = lastLanded.current === "verbs" ? "counting" : "verbs";
      lastLanded.current = wheel;
      setPhase("spinning");
      setSelected(-1);
      setWrong([]);
      setSolved(false);
      setHint(false);
      const turns = dir * (2 + Math.floor(Math.random() * 2));
      const [question] = await Promise.all([makeQuestion(wheel), dial.current?.spin(wheelIndex(wheel), turns, 2600)]);
      const i = wheelIndex(question.wheel);
      setSelected(i);
      setShown(i);
      setQ(question);
      setSpins((n) => n + 1);
      setPhase("question");
    },
    [phase, makeQuestion]
  );

  const select = (i: number) => {
    if (phase === "spinning") return;
    if (i < 0) return void spin(1);
    if (i === selected && phase === "browse") return router.push(WHEELS[i].href);
    setSelected(i);
    setShown(i);
    setPhase("browse");
    setQ(null);
  };

  const answer = (i: number, el: Element | null) => {
    if (!q || solved || wrong.includes(i)) return;
    const right = i === q.answer;
    const first = wrong.length === 0;
    if (first && q.store === "dial") record(q.key, right);
    if (first && q.store === "quiz") store.recordAnswer(q.key, right, true, undefined, { lang: "ja" });
    // A grammar pair tests one grammar point: its first answer is practice evidence.
    if (first && q.grammarTitle) vocabularyActivityLogger.logGrammarPractice(q.grammarTitle, right, { lang: "ja" });
    if (!right) {
      if (q.store === "quiz" && q.target)
        store.recordConfusion(q.target, q.choices[i], first, { lang: "ja", ...(q.targetSubject ? { subject: q.targetSubject } : {}) });
      setWrong((w) => [...w, i]);
      return;
    }
    setSolved(true);
    setStreak((s) => (first ? s + 1 : 0));
    if (el) {
      const r = el.getBoundingClientRect();
      petals.current?.burst(r.left + r.width / 2, r.top + r.height / 2, WHEELS[wheelIndex(q.wheel)].tint.hex);
    }
    if (q.audio) playAudio(q.audio);
  };

  // Keys 1-4 answer a question.
  const answerRef = useRef(answer);
  answerRef.current = answer;
  useEffect(() => {
    if (phase !== "question") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input, textarea")) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 4) answerRef.current(n - 1, document.querySelector(`[data-choice="${n - 1}"]`));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  const w = WHEELS[shown];
  const glowHex = selected >= 0 ? WHEELS[selected].tint.hex : "#a5b4fc";

  const hub = (
    <g className="pointer-events-none max-lg:-translate-y-[30px]">
      <text y={-22} fontSize={92} textAnchor="middle" dominantBaseline="central" style={{ fontFamily: MINCHO }} className="fill-gray-900 dark:fill-[#eceff4]" lang="ja">
        回す
      </text>
      <text y={70} fontSize={26} letterSpacing={8} textAnchor="middle" dominantBaseline="central" className="fill-gray-500 dark:fill-[#81a1c1]">
        SPIN
      </text>
    </g>
  );

  const choiceClass = (i: number) => {
    const base = "relative min-h-[3.25rem] px-3 py-2 rounded-lg border text-xl transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]";
    if (solved && q && i === q.answer) return `${base} bg-green-50 dark:bg-[#a3be8c]/30 border-green-500 dark:border-[#a3be8c] text-green-700 dark:text-[#a3be8c]`;
    if (wrong.includes(i)) return `${base} hw-shake bg-red-50 dark:bg-[#bf616a]/20 border-red-300 dark:border-[#bf616a] text-red-600 dark:text-[#bf616a]`;
    return `${base} bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-900 dark:text-[#eceff4] hover:border-indigo-400 dark:hover:border-[#88c0d0] ${solved ? "opacity-50" : ""}`;
  };

  const promptClass = (size: SpinQuestion["prompt"]["size"]) =>
    size === "glyph" ? "text-5xl sm:text-6xl leading-none" : size === "word" ? "text-2xl sm:text-3xl italic" : "text-lg leading-relaxed max-w-md";

  return (
    <div>
      <style>{CSS}</style>
      <PetalBurst ref={petals} />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-4 lg:gap-14 items-center">
        <section aria-label="The four wheels" className="min-w-0">
          <div className="relative mx-auto w-full max-w-[34rem] overflow-hidden aspect-[100/72] lg:aspect-square lg:overflow-visible">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 aspect-square rounded-full opacity-70 dark:opacity-30 transition-[background] duration-700"
              style={{ background: `radial-gradient(closest-side, ${glowHex}40, ${glowHex}00)` }}
            />
            <div className="absolute inset-x-0 top-0 aspect-square">
              <Dial
                ref={dial}
                items={items}
                selected={selected}
                onSelect={select}
                onFlick={(dir) => void spin(dir)}
                pointerAngle={wide ? 0 : 90}
                ariaLabel="The four pattern wheels. Arrow keys turn it; Enter opens a wheel."
                hubLabel="Spin all four wheels"
                labelFont={MINCHO}
                hub={hub}
              />
            </div>
            <div className="lg:hidden pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-b from-gray-50/0 to-gray-50 dark:from-[#2e3440]/0 dark:to-[#2e3440]" />
          </div>
        </section>

        <section aria-live="polite" className="min-w-0 lg:min-h-[34rem] flex flex-col justify-center">
          {phase === "question" && q ? (
            <div key={spins} className="hw-rise">
              <p className={`flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.14em] ${WHEELS[wheelIndex(q.wheel)].tint.ink}`}>
                <span lang="ja" className="text-xl normal-case tracking-normal" style={{ fontFamily: MINCHO }}>
                  {WHEELS[wheelIndex(q.wheel)].glyph}
                </span>
                Landed on {WHEELS[wheelIndex(q.wheel)].name}
                {streak >= 2 && (
                  <span className="ml-1 px-2 py-0.5 rounded-full normal-case tracking-normal bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]">
                    {streak} in a row
                  </span>
                )}
              </p>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-2">
                <span
                  lang={q.prompt.lang}
                  className={`text-gray-900 dark:text-[#eceff4] ${promptClass(q.prompt.size)}`}
                  style={q.prompt.lang === "ja" ? { fontFamily: MINCHO } : undefined}
                >
                  {q.prompt.text}
                </span>
                <span className="text-base text-gray-700 dark:text-[#d8dee9]">{q.ask}</span>
              </div>
              {q.note && <p className="mt-2 text-sm text-gray-500 dark:text-[#81a1c1]">{q.note}</p>}
              {q.hint && !solved && (
                <p className="mt-2 text-sm">
                  {hint ? (
                    <span lang="ja" className="text-gray-700 dark:text-[#d8dee9]">
                      {q.hint}
                    </span>
                  ) : (
                    <button type="button" onClick={() => setHint(true)} className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                      Hint
                    </button>
                  )}
                </p>
              )}
              <div className="mt-5 grid grid-cols-2 gap-2 max-w-md">
                {q.choices.map((c, i) => (
                  <button
                    key={`${spins}-${c}`}
                    type="button"
                    data-choice={i}
                    lang="ja"
                    disabled={solved}
                    onClick={(e: MouseEvent<HTMLButtonElement>) => answer(i, e.currentTarget)}
                    className={choiceClass(i)}
                    style={{ fontFamily: MINCHO }}
                  >
                    <span className="absolute top-1 left-2 text-[10px] font-sans text-gray-400 dark:text-[#81a1c1] hidden sm:block" aria-hidden="true">
                      {i + 1}
                    </span>
                    {c}
                  </button>
                ))}
              </div>
              {wrong.length > 0 && !solved && <p className="mt-3 text-sm text-red-600 dark:text-[#bf616a]">Not that one. Try again.</p>}
              {solved && (
                <div className="hw-rise mt-5 max-w-md">
                  <p lang="ja" className="text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">
                    {q.explain}
                  </p>
                  {q.example && (
                    <p lang="ja" className="mt-2 text-sm text-gray-500 dark:text-[#81a1c1]">
                      {q.example}
                    </p>
                  )}
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void spin(1)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                    >
                      <span lang="ja" style={{ fontFamily: MINCHO }}>
                        回す
                      </span>
                      Spin again
                    </button>
                    <Link
                      href={q.href}
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                    >
                      {q.open}
                      <ArrowRightIcon className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div key={w.id} className={`hw-rise transition-opacity duration-300 ${phase === "spinning" ? "opacity-40" : ""}`}>
              <p className={`flex items-center gap-2 text-xs uppercase tracking-[0.14em] ${w.tint.ink}`}>
                <span lang="ja" className="text-xl normal-case tracking-normal" style={{ fontFamily: MINCHO }}>
                  {w.glyph}
                </span>
                {w.name}
              </p>
              <h2 className="mt-2 text-2xl font-normal tracking-tight font-serif text-gray-900 dark:text-[#eceff4]">{w.title}</h2>
              <p lang="ja" className="mt-3 max-w-md text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">
                {w.lead}
              </p>
              <div className="mt-5 inline-flex items-center gap-3 rounded-xl bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] pl-4 pr-2 py-2">
                <span lang="ja" className="text-3xl text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
                  {w.example.from}
                </span>
                <ArrowRightIcon className="w-4 h-4 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
                <span lang="ja" className={`text-lg ${w.tint.ink}`}>
                  {w.example.to}
                </span>
                {w.example.audio ? (
                  <button
                    type="button"
                    onClick={() => playAudio(w.example.audio!)}
                    aria-label={`Play ${w.example.to}`}
                    className="ml-1 w-9 h-9 grid place-items-center rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
                  >
                    <SpeakerWaveIcon className="w-5 h-5" />
                  </button>
                ) : (
                  <span className="w-1" />
                )}
              </div>
              <p className="mt-3 text-xs text-gray-500 dark:text-[#81a1c1]">{w.meta}</p>
              {meters[shown] && <Meter value={meters[shown]!.value} text={meters[shown]!.text} />}
              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link
                  href={w.href}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                >
                  {w.open}
                  <ArrowRightIcon className="w-4 h-4" />
                </Link>
                <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
                  or tap{" "}
                  <span lang="ja" className="text-gray-500 dark:text-[#d8dee9]" style={{ fontFamily: MINCHO }}>
                    回す
                  </span>{" "}
                  to spin all four
                </span>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

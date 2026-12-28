"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowPathIcon, BoltIcon, CheckIcon, ClockIcon, PencilSquareIcon, SpeakerWaveIcon, Squares2X2Icon } from "@heroicons/react/24/outline";
import Dial, { type DialItem } from "@/features/dial/Dial";
import PetalBurst, { type PetalBurstHandle } from "@/features/dial/PetalBurst";
import { useBest, useMastery } from "@/features/dial/mastery";
import { playAudio } from "@/components/scripts/audio";
import { MINCHO } from "@/features/sound-families/ComponentGlyph";
import { normalizeAnswer } from "@/app/japanese/conjugation-practice/conjugation";
import { AUDIO_DIR, COUNT_EMOJI, WEEKDAYS, clipId, countRange, dayClip, dayKana, distractors, numKana, rule, type Change, type CountCell, type Counter } from "./counters";
import CountVisual from "./CountVisual";
import NumberReader from "./NumberReader";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";

const HEX: Record<Change, string> = { plain: "#9ca3af", sokuon: "#60a5fa", p: "#c084fc", voiced: "#fb923c", special: "#facc15" };
type Mode = "see" | "choose" | "type" | "sprint";
interface CQ {
  c: Counter;
  x: CountCell;
  idx: number;
  choices: string[];
}
const shuffleBy = <T,>(xs: T[], seed: number) =>
  xs.map((x, i) => ({ x, k: Math.sin(seed * 9301 + i * 49297) })).sort((a, b) => a.k - b.k).map((o) => o.x);
const makeQ = (c: Counter, idx: number, seed: number): CQ => ({ c, x: c.cells[idx], idx, choices: shuffleBy([c.cells[idx].kana, ...distractors(c, c.cells[idx])], seed) });
const mkey = (c: Counter, n: number) => `counter:${c.id}:${n}`;

/**
 * Counted forms that are words of the vocabulary corpus with the same
 * reading (wordsTanos: 一つ, 二人, 二日 ふつか, 月曜日...). Only these are
 * logged as word evidence - 三本 or 五分 is a number plus a counter, not a
 * word anyone studies. Left out on purpose: 十分 (the corpus word is
 * じゅうぶん, "enough"), 一時 (corpus sense "a moment"), 一月 (corpus
 * ひとつき, "one month") and 一日 (corpus いちにち, "one day", not ついたち).
 * corpusForms.test.ts checks the list against the corpus.
 */
export const CORPUS_FORMS: ReadonlySet<string> = new Set([
  "一つ|ひとつ", "二つ|ふたつ", "三つ|みっつ", "四つ|よっつ", "五つ|いつつ",
  "六つ|むっつ", "七つ|ななつ", "八つ|やっつ", "九つ|ここのつ", "十|とお",
  "一人|ひとり", "二人|ふたり",
  "二日|ふつか", "三日|みっか", "四日|よっか", "五日|いつか",
  "六日|むいか", "七日|なのか", "八日|ようか", "九日|ここのか", "十日|とおか", "二十日|はつか",
  "月曜日|げつようび", "火曜日|かようび", "水曜日|すいようび", "木曜日|もくようび",
  "金曜日|きんようび", "土曜日|どようび", "日曜日|にちようび",
]);

/** The corpus word a counted form is, or null (see CORPUS_FORMS). */
export const corpusWordOf = (x: CountCell): string | null => (CORPUS_FORMS.has(`${x.kanji}|${x.kana}`) ? x.kanji : null);

const loggedWords = new Set<string>();

/** The first answer this session about a counted form that is a word: quiz
 *  evidence for it (the roulette repeats cells, and a repeat is not news). */
function logCountedWord(x: CountCell, right: boolean, production: boolean) {
  const word = corpusWordOf(x);
  if (!word || loggedWords.has(word)) return;
  loggedWords.add(word);
  const mode = production ? "production" : undefined;
  if (right) vocabularyActivityLogger.logQuizCorrect(word, "", mode, { lang: "ja" });
  else vocabularyActivityLogger.logQuizWrong(word, "", mode, undefined, { lang: "ja" });
}

const CHANGE: Record<Change, { sector: string; selected: string; text: string; dot: string; chip: string; cell: string; ink: string; label: string }> = {
  plain: {
    sector: "fill-gray-100 dark:fill-[#4c566a]/50",
    selected: "fill-gray-200 dark:fill-[#4c566a]",
    text: "fill-gray-500 dark:fill-[#d8dee9]",
    dot: "bg-gray-300 dark:bg-[#4c566a]",
    chip: "bg-gray-100 text-gray-600 dark:bg-[#4c566a]/60 dark:text-[#d8dee9]",
    cell: "bg-gray-50 dark:bg-[#2e3440]",
    ink: "text-gray-700 dark:text-[#d8dee9]",
    label: "No change",
  },
  sokuon: {
    sector: "fill-blue-100 dark:fill-[#5e81ac]/30",
    selected: "fill-blue-200 dark:fill-[#5e81ac]/55",
    text: "fill-blue-700 dark:fill-[#88c0d0]",
    dot: "bg-blue-400 dark:bg-[#5e81ac]",
    chip: "bg-blue-50 text-blue-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]",
    cell: "bg-blue-50 dark:bg-[#5e81ac]/30",
    ink: "text-blue-700 dark:text-[#88c0d0]",
    label: "Small っ",
  },
  p: {
    sector: "fill-purple-100 dark:fill-[#b48ead]/30",
    selected: "fill-purple-200 dark:fill-[#b48ead]/55",
    text: "fill-purple-700 dark:fill-[#b48ead]",
    dot: "bg-purple-400 dark:bg-[#b48ead]",
    chip: "bg-purple-50 text-purple-700 dark:bg-[#b48ead]/30 dark:text-[#b48ead]",
    cell: "bg-purple-50 dark:bg-[#b48ead]/30",
    ink: "text-purple-700 dark:text-[#b48ead]",
    label: "h becomes p",
  },
  voiced: {
    sector: "fill-orange-100 dark:fill-[#d08770]/30",
    selected: "fill-orange-200 dark:fill-[#d08770]/55",
    text: "fill-orange-700 dark:fill-[#d08770]",
    dot: "bg-orange-400 dark:bg-[#d08770]",
    chip: "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]",
    cell: "bg-orange-50 dark:bg-[#d08770]/30",
    ink: "text-orange-700 dark:text-[#d08770]",
    label: "Voiced",
  },
  special: {
    sector: "fill-yellow-100 dark:fill-[#ebcb8b]/30",
    selected: "fill-yellow-200 dark:fill-[#ebcb8b]/55",
    text: "fill-yellow-700 dark:fill-[#ebcb8b]",
    dot: "bg-yellow-400 dark:bg-[#ebcb8b]",
    chip: "bg-yellow-50 text-yellow-800 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]",
    cell: "bg-yellow-50 dark:bg-[#ebcb8b]/30",
    ink: "text-yellow-800 dark:text-[#ebcb8b]",
    label: "Special reading",
  },
};

/** つ and the weekdays are their own systems: shown neutral, not as "special". */
const shownChange = (c: Counter, x: { change: Change }): Change => (c.native || c.id === "youbi" ? "plain" : x.change);

const CSS = `
@keyframes cn-brush{from{clip-path:inset(0 0 100% 0);opacity:.2;transform:translateY(-6px)}to{clip-path:inset(0 0 0 0);opacity:1;transform:none}}
@keyframes cn-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.cn-brush{animation:cn-brush .8s cubic-bezier(.3,.7,.2,1) both}
.cn-rise{animation:cn-rise .35s ease both}
@keyframes cn-shake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
.cn-shake{animation:cn-shake .3s ease}
@media (prefers-reduced-motion:reduce){.cn-brush,.cn-rise,.cn-shake{animation:none}}
`;

const SMALL = "ゃゅょぁぃぅぇぉっー";
/** Long readings wrap to two lines inside a narrow sector: にじゅう / よっか. */
function subText(kana: string, width: number): { text: string; size: number } {
  const one = Math.min(36, width / kana.length);
  if (one >= 24 || kana.length < 5) return { text: kana, size: one };
  let cut = Math.ceil(kana.length / 2);
  while (cut < kana.length - 1 && SMALL.includes(kana[cut])) cut++;
  const lines = [kana.slice(0, cut), kana.slice(cut)];
  return { text: lines.join("\n"), size: Math.min(32, width / Math.max(...lines.map((l) => l.length))) };
}

/** The part of the reading that is not plain number + counter: い[っぽ]ん, さん[ぼ]ん, [よ]じ. */
function changedSpan(c: Counter, cell: CountCell): [number, number] | null {
  if (c.native || c.id === "youbi" || cell.change === "plain") return null;
  const k = cell.kana;
  if (cell.change === "special") return k.endsWith(c.kana) && k.length > c.kana.length ? [0, k.length - c.kana.length] : [0, k.length];
  const plain = numKana(cell.n) + c.kana;
  let a = 0;
  while (a < k.length && k[a] === plain[a]) a++;
  let b = 0;
  while (b < k.length - a && k[k.length - 1 - b] === plain[plain.length - 1 - b]) b++;
  return a < k.length - b ? [a, k.length - b] : null;
}

const clip = (id: string) => `${AUDIO_DIR}/${id}.mp3`;

function PlayButton({ src, label, size = "w-5 h-5" }: { src: string | string[]; label: string; size?: string }) {
  const [playing, setPlaying] = useState(false);
  const play = () => {
    const urls = Array.isArray(src) ? src : [src];
    let i = 0;
    const next = () => {
      if (i >= urls.length) return setPlaying(false);
      playAudio(urls[i++], undefined, (on) => (on ? setPlaying(true) : next()));
    };
    next();
  };
  return (
    <button
      type="button"
      onClick={play}
      aria-label={`Play ${label}`}
      className={`p-1.5 rounded-md transition-colors ${
        playing ? "text-indigo-600 dark:text-[#88c0d0]" : "text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
      }`}
    >
      <SpeakerWaveIcon className={size} />
    </button>
  );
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

function nowIndex(c: Counter, d: Date): number {
  if (c.now === "hour") return (d.getHours() + 11) % 12; // 1時 … 12時
  if (c.now === "month") return d.getMonth();
  if (c.now === "weekday") return (d.getDay() + 6) % 7;
  return 0;
}

function TestPanel(p: {
  mode: Mode;
  counter: Counter;
  question: CQ | null;
  answered: { kana: string; right: boolean } | null;
  typed: string;
  setTyped: (v: string) => void;
  onChoose: (kana: string, el: Element | null) => void;
  onType: (el: Element | null) => void;
  allDone: boolean;
  firstTry: number;
  total: number;
  again: () => void;
  sprint: { end: number; score: number; streak: number; best: number; q: CQ; done: boolean; n: number } | null;
  sprintBest: number;
  secondsLeft: number;
  startSprint: () => void;
  back: () => void;
}) {
  const q = p.question;
  if (p.mode === "sprint" && p.sprint?.done) {
    const s = p.sprint;
    return (
      <div className="cn-rise">
        <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">Roulette over</p>
        <p className="mt-2 text-6xl tabular-nums text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
          {s.score}
        </p>
        <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
          right in 60 seconds · longest streak {s.best}
          {s.score > 0 && s.score >= p.sprintBest ? " · a new best" : p.sprintBest ? ` · best ${p.sprintBest}` : ""}
        </p>
        <p className="mt-3 text-sm text-gray-500 dark:text-[#81a1c1]">Every counter keeps its own arcs now. The ones you miss come round more often.</p>
        <div className="mt-4 flex gap-3">
          <button type="button" onClick={p.startSprint} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]">
            <ArrowPathIcon className="w-4 h-4" /> Again
          </button>
          <button type="button" onClick={p.back} className="px-3 py-1.5 rounded-md border border-gray-300 dark:border-[#4c566a] text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]">
            Back to the wheel
          </button>
        </div>
      </div>
    );
  }
  if (p.allDone) {
    return (
      <div className="cn-rise">
        <p className="text-2xl text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
          <CheckIcon className="w-6 h-6 text-green-600 dark:text-[#a3be8c]" />
          Every slice of <span lang="ja">{p.counter.glyph}</span> found.
        </p>
        <p className="mt-2 text-sm text-gray-600 dark:text-[#d8dee9]">{p.firstTry} of {p.total} on the first try. Now mix every counter in Roulette.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={p.again} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gray-300 dark:border-[#4c566a] text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]">
            <ArrowPathIcon className="w-4 h-4" /> Again
          </button>
          <button type="button" onClick={p.startSprint} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]">
            <BoltIcon className="w-4 h-4" /> 60-second roulette
          </button>
        </div>
      </div>
    );
  }
  if (!q) return <p className="text-sm text-gray-600 dark:text-[#d8dee9]">Tap a grey slice and predict it.</p>;
  const emoji = COUNT_EMOJI[q.c.id];
  return (
    <div key={`${q.c.id}-${q.x.n}-${p.sprint?.n ?? ""}`} className="cn-rise">
      {p.mode === "sprint" && p.sprint && (
        <>
          <div className="flex items-center justify-between mb-3">
            <span className="text-4xl tabular-nums text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
              {p.sprint.score}
            </span>
            <span className="text-xs text-gray-500 dark:text-[#81a1c1]">streak {p.sprint.streak}{p.sprintBest ? ` · best ${p.sprintBest}` : ""}</span>
            <span className={`text-2xl tabular-nums ${p.secondsLeft <= 10 ? "text-red-600 dark:text-[#bf616a]" : "text-gray-500 dark:text-[#81a1c1]"}`}>{p.secondsLeft}s</span>
          </div>
          <div className="h-1 rounded-full bg-gray-200 dark:bg-[#434c5e] overflow-hidden mb-5">
            <div className="h-full bg-indigo-500 dark:bg-[#88c0d0] transition-[width] duration-200" style={{ width: `${(p.secondsLeft / 60) * 100}%` }} />
          </div>
        </>
      )}
      <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">How do you say it?</p>
      <div className="mt-2 flex items-center gap-4">
        <span lang="ja" className="text-5xl text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
          {q.x.kanji}
        </span>
        <div className="min-w-0">
          <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
            {q.x.n} × <span lang="ja">{q.c.glyph}</span> · {q.c.gloss}
          </p>
          {emoji && q.x.n <= 10 && <p className="text-xl leading-none mt-1" aria-hidden="true">{emoji.repeat(q.x.n)}</p>}
        </div>
      </div>
      {p.mode === "type" ? (
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            p.onType(e.currentTarget.querySelector("input"));
          }}
        >
          <input
            autoFocus
            value={p.typed}
            onChange={(e) => p.setTyped(e.target.value)}
            placeholder="kana or romaji"
            aria-label="Your answer"
            lang="ja"
            className={`flex-1 min-w-0 rounded-lg px-3 py-2 text-lg border bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
              p.answered?.right ? "border-green-400 dark:border-[#a3be8c]" : p.answered ? "cn-shake border-red-300 dark:border-[#bf616a]" : "border-gray-300 dark:border-[#4c566a]"
            }`}
          />
          <button type="submit" className="px-4 rounded-lg text-sm font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]">
            Check
          </button>
        </form>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {q.choices.map((kana, i) => {
            const chosen = p.answered?.kana === kana;
            const state = !chosen ? "idle" : p.answered!.right ? "right" : "wrong";
            return (
              <button
                key={kana}
                type="button"
                data-choice={i}
                disabled={!!p.answered?.right || (p.mode === "sprint" && !!p.answered)}
                onClick={(e) => p.onChoose(kana, e.currentTarget)}
                lang="ja"
                className={`relative px-3 py-3 rounded-lg border text-2xl tracking-wide transition-colors ${
                  state === "right"
                    ? "border-green-400 bg-green-50 text-green-800 dark:border-[#a3be8c] dark:bg-[#a3be8c]/30 dark:text-[#eceff4]"
                    : state === "wrong"
                      ? "cn-shake border-red-300 bg-red-50 text-red-700 dark:border-[#bf616a] dark:bg-[#bf616a]/20 dark:text-[#bf616a]"
                      : "border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] hover:border-indigo-300 dark:hover:border-[#88c0d0]"
                }`}
              >
                {p.mode === "sprint" && <span className="absolute top-1 left-2 text-[10px] text-gray-400 dark:text-[#81a1c1]">{i + 1}</span>}
                {kana}
              </button>
            );
          })}
        </div>
      )}
      {p.answered && !p.answered.right && p.mode !== "sprint" && <p className="mt-3 text-sm text-gray-600 dark:text-[#d8dee9] cn-rise">Not quite - try again.</p>}
      {p.answered && !p.answered.right && p.mode === "sprint" && (
        <p className="mt-3 text-sm text-gray-600 dark:text-[#d8dee9] cn-rise">
          It is <span lang="ja">{q.x.kana}</span>
        </p>
      )}
      {p.mode === "sprint" && <p className="mt-4 text-xs text-gray-400 dark:text-[#81a1c1] hidden sm:block">Keys 1-4 answer.</p>}
    </div>
  );
}

interface Props {
  counters: Counter[];
  /** the page's counter; switching counters navigates to that counter's page */
  id: string;
}

const counterHref = (id: string, q?: Record<string, number>) =>
  `/japanese/counters/${id}${q ? `?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}` : ""}`;

export default function CountersExplorer({ counters, id }: Props) {
  const [selected, setSelected] = useState(0);
  const [today, setToday] = useState<Date | null>(null);
  /** a date that has no sector of its own (the 26th): shown on the 日 hub */
  const [dayFocus, setDayFocus] = useState<number | null>(null);
  const wide = useWideScreen();
  const counter = counters.find((c) => c.id === id) ?? counters[0];
  const numeric = useMemo(() => counters.filter((c) => c.id !== "youbi"), [counters]);

  // ?n=3 preselects a number, ?d=26 a date without a sector of its own;
  // the time-shaped counters otherwise open on "now".
  useEffect(() => {
    const d = new Date();
    setToday(d);
    const params = new URLSearchParams(window.location.search);
    const i = counter.cells.findIndex((x) => x.n === Number(params.get("n")));
    const day = Number(params.get("d"));
    if (i >= 0) setSelected(i);
    else if (counter.id === "nichi" && day >= 1 && day <= 31) {
      setSelected(-1);
      setDayFocus(day);
    } else if (counter.now) setSelected(nowIndex(counter, d));
  }, [counter]);

  const select = (i: number) => {
    setSelected(i);
    setDayFocus(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("d");
    if (i > 0) url.searchParams.set("n", String(counter.cells[i].n));
    else url.searchParams.delete("n");
    window.history.replaceState(window.history.state, "", url);
  };
  const nichi = counters.find((c) => c.id === "nichi")!;

  // ---- test yourself ----
  const petals = useRef<PetalBurstHandle>(null);
  const { record, progress, tested } = useMastery();
  const [mode, setMode] = useState<Mode>("see");
  const [found, setFound] = useState<Set<number>>(new Set());
  const [answered, setAnswered] = useState<{ kana: string; right: boolean } | null>(null);
  const [typed, setTyped] = useState("");
  const [round, setRound] = useState(0);
  const [firstTry, setFirstTry] = useState(0);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (advance.current && clearTimeout(advance.current)), []);
  const testing = mode === "choose" || mode === "type";
  const testable = (i: number) => distractors(counter, counter.cells[i]).length > 0;
  const targets = counter.cells.map((_, i) => i).filter(testable);
  const question = testing && selected >= 0 && testable(selected) ? makeQ(counter, selected, round * 31 + selected) : null;

  const goTo = (i: number) => {
    if (advance.current) clearTimeout(advance.current);
    select(i);
    setAnswered(null);
    setTyped("");
  };
  const startTest = (m: "choose" | "type") => {
    setMode(m);
    setFound(new Set());
    setFirstTry(0);
    setRound((r) => r + 1);
    if (targets.length) goTo(targets[0]);
  };
  const burstAt = (el: Element | null, hex: string) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    petals.current?.burst(r.left + r.width / 2, r.top + r.height / 2, hex);
  };
  const judge = (q: CQ, kana: string, el: Element | null) => {
    if (answered?.right) return;
    const right = kana === q.x.kana || !!q.x.alt?.includes(kana);
    if (!answered) {
      record(mkey(q.c, q.x.n), right);
      logCountedWord(q.x, right, mode === "type");
      if (right) setFirstTry((n) => n + 1);
    }
    setAnswered({ kana, right });
    if (!right) return;
    burstAt(el, HEX[shownChange(q.c, q.x)]);
    playAudio(clip(clipId(q.c.id, q.x.n)));
    const next = new Set(found).add(q.idx);
    setFound(next);
    const remaining = targets.filter((i) => !next.has(i));
    if (remaining.length) advance.current = setTimeout(() => goTo(remaining.find((i) => i > q.idx) ?? remaining[0]), 1100);
  };

  // ---- sprint: counter roulette across every counter, weakest first ----
  const sprintPool = useMemo(
    () => counters.flatMap((c) => c.cells.map((x, idx) => ({ c, idx, x })).filter(({ c: cc, x }) => distractors(cc, x).length > 0)),
    [counters]
  );
  const [sprint, setSprint] = useState<{ end: number; score: number; streak: number; best: number; q: CQ; done: boolean; n: number } | null>(null);
  const [now, setNow] = useState(0);
  const { best: sprintBest, offer: offerSprint } = useBest("counter-roulette");
  const nextSprintQ = (seed: number): CQ => {
    const weights = sprintPool.map(({ c, x }) => 1.4 - (progress(mkey(c, x.n)) ?? 0));
    let r = ((Math.sin(seed * 78.233) + 1) / 2) * weights.reduce((a, b) => a + b, 0);
    let pick = sprintPool[0];
    for (let k = 0; k < sprintPool.length; k++) {
      r -= weights[k];
      if (r <= 0) {
        pick = sprintPool[k];
        break;
      }
    }
    return makeQ(pick.c, pick.idx, seed);
  };
  const startSprint = () => {
    setMode("sprint");
    setAnswered(null);
    const t = Date.now();
    setSprint({ end: t + 60_000, score: 0, streak: 0, best: 0, q: nextSprintQ(t % 100000), done: false, n: 0 });
  };
  useEffect(() => {
    if (mode !== "sprint" || !sprint || sprint.done) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= sprint.end) {
        setSprint((s) => (s ? { ...s, done: true } : s));
        offerSprint(sprint.score);
      }
    }, 200);
    return () => clearInterval(t);
  }, [mode, sprint, offerSprint]);
  const sprintAnswer = (kana: string, el: Element | null) => {
    if (!sprint || sprint.done || answered) return;
    const right = kana === sprint.q.x.kana;
    record(mkey(sprint.q.c, sprint.q.x.n), right);
    logCountedWord(sprint.q.x, right, false);
    setAnswered({ kana, right });
    if (right) burstAt(el, HEX[shownChange(sprint.q.c, sprint.q.x)]);
    setTimeout(
      () => {
        setAnswered(null);
        setSprint((s) =>
          s && !s.done
            ? { ...s, n: s.n + 1, score: s.score + (right ? 1 : 0), streak: right ? s.streak + 1 : 0, best: Math.max(s.best, right ? s.streak + 1 : 0), q: nextSprintQ((Date.now() + s.n * 977) % 100000) }
            : s
        );
      },
      right ? 350 : 1100
    );
  };
  useEffect(() => {
    if (mode !== "sprint") return;
    const onKey = (e: KeyboardEvent) => {
      const k = Number(e.key);
      if (!sprint || !k || k > sprint.q.choices.length) return;
      sprintAnswer(sprint.q.choices[k - 1], document.querySelector(`[data-choice="${k - 1}"]`));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const count = counter.cells.length;
  const subWidth = ((2 * Math.PI * 294) / count) * 0.84;
  const items: DialItem[] = counter.cells.map((cell, i) => {
    const hidden = testing && testable(i) && !found.has(i);
    const shown: Change = hidden ? "plain" : shownChange(counter, cell);
    const sub = subText(hidden ? "?" : cell.kana, subWidth);
    return {
      key: `${counter.id}-${cell.n}`,
      label: counter.id === "youbi" ? cell.kanji[0] : String(cell.n),
      sub: sub.text,
      subSize: hidden ? 40 : sub.size,
      ariaLabel: hidden ? `${cell.kanji}: not found yet` : `${cell.kanji}, ${cell.kana}${shown === "plain" ? "" : `, ${CHANGE[shown].label.toLowerCase()}`}`,
      sectorClass: CHANGE[shown].sector,
      selectedClass: CHANGE[shown].selected,
      subClass: CHANGE[shown].text,
      progress: tested && mode === "see" && testable(i) ? (progress(mkey(counter, cell.n)) ?? 0) : undefined,
    };
  });
  const present = (["sokuon", "p", "voiced", "special"] as Change[]).filter((ch) => counter.cells.some((x) => shownChange(counter, x) === ch));

  const isHub = selected < 0;
  const cell = counter.cells[Math.max(0, selected)];
  const span = isHub ? null : changedSpan(counter, cell);
  const shown = shownChange(counter, cell);
  const siblings = isHub || counter.id === "youbi" ? [] : numeric.filter((c) => c.id !== counter.id).map((c) => ({ c, x: c.cells.find((x) => x.n === cell.n) })).filter((s) => s.x);

  const weekdayIdx = today ? (today.getDay() + 6) % 7 : 0;
  const nav = "shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]";

  return (
    <div>
      <style>{CSS}</style>

      <div role="group" aria-label="Counters" className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto pb-2 lg:flex-wrap lg:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {counters.map((c) => {
          const on = c.id === counter.id;
          return (
            <Link
              key={c.id}
              href={counterHref(c.id)}
              scroll={false}
              aria-current={on ? "page" : undefined}
              className={`${nav} ${
                on
                  ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-blue-300 dark:border-[#5e81ac] text-gray-900 dark:text-[#eceff4]"
                  : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
              }`}
            >
              <span lang="ja" className="text-base leading-none" style={{ fontFamily: MINCHO }}>
                {c.id === "youbi" ? "曜日" : c.glyph}
              </span>
              <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{c.gloss.split(/[,(]/)[0]}</span>
            </Link>
          );
        })}
      </div>

      <div className="mt-2 grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-4 lg:gap-14 items-center">
        <section aria-label={`Counting with ${counter.glyph}`} className="min-w-0">
          <div className={`relative mx-auto w-full max-w-[34rem] overflow-hidden aspect-[100/72] lg:aspect-square lg:overflow-visible transition-opacity ${mode === "sprint" ? "opacity-40" : ""}`}>
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 aspect-square rounded-full opacity-70 dark:opacity-30 transition-[background] duration-700"
              style={{ background: `radial-gradient(closest-side, ${HEX[selected >= 0 && !(testing && testable(selected) && !found.has(selected)) ? shownChange(counter, counter.cells[selected]) : "plain"]}40, #ffffff00)` }}
            />
            <div className="absolute inset-x-0 top-0 aspect-square">
              <Dial
                key={counter.id}
                items={items}
                selected={selected}
                onSelect={mode === "sprint" ? () => undefined : goTo}
                pointerAngle={wide ? 0 : 90}
                ariaLabel={`Counting ${counter.gloss} with ${counter.glyph}. Arrow keys turn the wheel.`}
                hubLabel={`How many? ${counter.question.kanji}, ${counter.question.kana}`}
                labelSize={counter.id === "youbi" ? 84 : count > 12 ? 58 : count > 10 ? 64 : 70}
                labelFont={counter.id === "youbi" ? MINCHO : undefined}
                hub={
                  <g className="pointer-events-none max-lg:-translate-y-[30px]">
                    <text y={-24} fontSize={counter.id === "youbi" ? 150 : 180} textAnchor="middle" dominantBaseline="central" style={{ fontFamily: MINCHO }} className="fill-gray-900 dark:fill-[#eceff4]" lang="ja">
                      {counter.glyph}
                    </text>
                    <text y={104} fontSize={40} letterSpacing={6} textAnchor="middle" dominantBaseline="central" className="fill-indigo-600 dark:fill-[#88c0d0]" lang="ja">
                      {counter.kana}
                    </text>
                  </g>
                }
              />
            </div>
            <div className="lg:hidden pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-b from-gray-50/0 to-gray-50 dark:from-[#2e3440]/0 dark:to-[#2e3440]" />
          </div>

          <div className="mt-1 lg:mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-[#81a1c1]">
            {present.map((ch) => (
              <span key={ch} className="inline-flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${CHANGE[ch].dot}`} aria-hidden="true" />
                {CHANGE[ch].label}
              </span>
            ))}
            {counter.now === "hour" && today && (
              <button type="button" onClick={() => goTo(nowIndex(counter, today))} className="inline-flex items-center gap-1 text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                <ClockIcon className="w-3.5 h-3.5" />
                Now
              </button>
            )}
          </div>

          <div role="group" aria-label="Mode" className="mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {(
              [
                ["see", "Pattern", Squares2X2Icon, () => setMode("see")],
                ["choose", <>Test<span className="hidden sm:inline"> yourself</span></>, null, () => startTest("choose")],
                ["type", "Type it", PencilSquareIcon, () => startTest("type")],
                ["sprint", "Roulette", BoltIcon, startSprint],
              ] as const
            ).map(([m, label, Icon, go]) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                disabled={(m === "choose" || m === "type") && targets.length === 0}
                title={(m === "choose" || m === "type") && targets.length === 0 ? `Nothing changes on ${counter.glyph} - try Roulette` : m === "sprint" ? "60 seconds, every counter" : undefined}
                onClick={go}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] disabled:opacity-40 disabled:cursor-not-allowed ${
                  mode === m ? "bg-indigo-600 dark:bg-[#5e81ac] text-white" : "border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                }`}
              >
                {Icon && <Icon className="w-4 h-4" />} {label}
              </button>
            ))}
          </div>
          {testing && (
            <p className="mt-2 text-center text-xs text-gray-500 dark:text-[#81a1c1]">
              {targets.filter((i) => found.has(i)).length} of {targets.length} found{firstTry > 0 && ` · ${firstTry} on the first try`}
            </p>
          )}
          {mode === "see" && tested && <p className="mt-2 text-center text-[11px] text-gray-400 dark:text-[#81a1c1]">The arcs around the wheel show how well you know each slice</p>}

          {today && (
            <div className="mt-4 mx-auto w-fit max-w-full flex items-center gap-2 rounded-full bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] pl-4 pr-1 py-1 text-sm">
              <span className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">Today</span>
              <span lang="ja" className="text-gray-900 dark:text-[#eceff4] whitespace-nowrap">
                <Link scroll={false} className="hover:text-indigo-600 dark:hover:text-[#88c0d0]" href={counterHref("gatsu", { n: today.getMonth() + 1 })}>
                  {today.getMonth() + 1}月
                </Link>
                <Link
                  scroll={false}
                  className="hover:text-indigo-600 dark:hover:text-[#88c0d0]"
                  href={counterHref("nichi", nichi.cells.some((x) => x.n === today.getDate()) ? { n: today.getDate() } : { d: today.getDate() })}
                >
                  {today.getDate()}日
                </Link>
                <Link scroll={false} className="ml-1 hover:text-indigo-600 dark:hover:text-[#88c0d0]" href={counterHref("youbi", { n: weekdayIdx + 1 })}>
                  ({WEEKDAYS[weekdayIdx].kanji[0]})
                </Link>
              </span>
              <span lang="ja" className="hidden sm:inline text-gray-500 dark:text-[#81a1c1] truncate">
                {counters.find((c) => c.id === "gatsu")!.cells[today.getMonth()].kana} {dayKana(today.getDate())} {WEEKDAYS[weekdayIdx].kana}
              </span>
              <PlayButton
                label="today's date"
                size="w-4 h-4"
                src={[clip(clipId("gatsu", today.getMonth() + 1)), clip(dayClip(today.getDate())), clip(clipId("youbi", weekdayIdx + 1))]}
              />
            </div>
          )}
        </section>

        <section aria-label="Selected reading" className="min-w-0">
          <PetalBurst ref={petals} />
          {mode !== "see" ? (
            <TestPanel
              mode={mode}
              counter={counter}
              question={mode === "sprint" ? sprint?.q ?? null : question}
              answered={answered}
              typed={typed}
              setTyped={(v) => {
                setTyped(v);
                if (answered && !answered.right) setAnswered(null);
              }}
              onChoose={(kana, el) => (mode === "sprint" ? sprintAnswer(kana, el) : question && judge(question, kana, el))}
              onType={(el) => question && typed.trim() && judge(question, normalizeAnswer(typed), el)}
              allDone={testing && targets.length > 0 && targets.every((i) => found.has(i))}
              firstTry={firstTry}
              total={targets.length}
              again={() => startTest(mode === "type" ? "type" : "choose")}
              sprint={sprint}
              sprintBest={sprintBest}
              secondsLeft={sprint ? Math.max(0, Math.ceil((sprint.end - (now || Date.now())) / 1000)) : 60}
              startSprint={startSprint}
              back={() => setMode("see")}
            />
          ) : (
          <>
          <p className="sr-only" aria-live="polite">
            {isHub ? `${counter.question.kanji}, ${counter.question.kana}` : `${cell.kanji}, ${cell.kana}`}
          </p>
          <div key={`${counter.id}-${selected}`} className="min-w-0">
            <div className="flex items-start gap-5">
              <div className="shrink-0 w-28 h-28 sm:w-36 sm:h-36 rounded-2xl bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg flex items-center justify-center px-2">
                {(() => {
                  const text = isHub ? counter.question.kanji : cell.kanji;
                  const size = text.length <= 1 ? "text-6xl sm:text-7xl" : text.length === 2 ? "text-5xl sm:text-6xl" : text.length === 3 ? "text-3xl sm:text-4xl" : "text-2xl sm:text-3xl";
                  return (
                    <span lang="ja" className={`cn-brush ${size} leading-none text-gray-900 dark:text-[#eceff4] whitespace-nowrap`} style={{ fontFamily: MINCHO }}>
                      {text}
                    </span>
                  );
                })()}
              </div>
              <div className="min-w-0 pt-1 cn-rise">
                <div className="flex items-center gap-1">
                  <p lang="ja" className="text-2xl sm:text-3xl text-gray-900 dark:text-[#eceff4]">
                    {isHub ? (
                      counter.question.kana
                    ) : span ? (
                      <>
                        {cell.kana.slice(0, span[0])}
                        <span className={`font-medium ${CHANGE[shown].ink}`}>{cell.kana.slice(span[0], span[1])}</span>
                        {cell.kana.slice(span[1])}
                      </>
                    ) : (
                      cell.kana
                    )}
                  </p>
                  <PlayButton label={isHub ? counter.question.kana : cell.kana} src={clip(clipId(counter.id, isHub ? "q" : cell.n))} />
                </div>
                <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                  {isHub ? (
                    <>How many? Counts {counter.gloss}.</>
                  ) : counter.id === "youbi" ? (
                    <>{WEEKDAYS[selected].element} day</>
                  ) : (
                    <>
                      {cell.n} × <span lang="ja">{counter.glyph}</span> · {counter.gloss}
                    </>
                  )}
                </p>
                {!isHub && counter.id !== "youbi" && (
                  <span className={`mt-3 inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${CHANGE[shown].chip}`}>
                    {counter.native ? "Native number" : CHANGE[shown].label}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-5 space-y-2 text-sm text-gray-700 dark:text-[#d8dee9] cn-rise">
              {isHub ? (
                <>
                  {dayFocus !== null && (
                    <div className="flex items-center gap-2 rounded-md bg-gray-50 dark:bg-[#2e3440] px-3 py-2">
                      <span lang="ja" className="text-lg text-gray-900 dark:text-[#eceff4]">
                        {dayFocus}日
                      </span>
                      <span lang="ja" className="text-gray-700 dark:text-[#d8dee9]">
                        {dayKana(dayFocus)}
                      </span>
                      <PlayButton label={dayKana(dayFocus)} size="w-4 h-4" src={clip(dayClip(dayFocus))} />
                      <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                        {dayFocus % 10 === 7 || dayFocus % 10 === 9 ? "regular, with しち or く" : "regular: number + にち"}
                      </span>
                    </div>
                  )}
                  <p>
                    For {counter.examples}.
                  </p>
                  {counter.question.alt && (
                    <p className="text-gray-500 dark:text-[#81a1c1]">
                      Also heard: <span lang="ja">{counter.question.alt.join("、")}</span>
                    </p>
                  )}
                  {counter.note && <p className="text-gray-500 dark:text-[#81a1c1]">{counter.note}</p>}
                </>
              ) : (
                <>
                  <p lang="ja">{rule(counter, cell)}</p>
                  {cell.alt && (
                    <p className="text-gray-500 dark:text-[#81a1c1]">
                      Also heard: <span lang="ja">{cell.alt.join("、")}</span>
                    </p>
                  )}
                  {counter.id !== "youbi" && <CountVisual counter={counter} n={cell.n} />}
                </>
              )}
            </div>

            {siblings.length > 0 && (
              <div className="mt-6 cn-rise">
                <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">{cell.n} with other counters</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {siblings.map(({ c, x }) => (
                    <Link
                      key={c.id}
                      href={counterHref(c.id, { n: cell.n })}
                      scroll={false}
                      className={`inline-flex items-baseline gap-1.5 rounded-md px-2 py-1 text-sm transition-shadow hover:shadow-sm ${CHANGE[shownChange(c, x!)].cell}`}
                    >
                      <span lang="ja" className="text-gray-500 dark:text-[#81a1c1]" style={{ fontFamily: MINCHO }}>
                        {c.glyph}
                      </span>
                      <span lang="ja" className={CHANGE[shownChange(c, x!)].ink}>
                        {x!.kana}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {!isHub && counter.note && counter.id !== "tsu" && <p className="mt-5 text-xs text-gray-500 dark:text-[#81a1c1] cn-rise">{counter.note}</p>}

            {counter.id !== "youbi" && (
              <NumberReader
                counter={counter}
                start={(() => {
                  const n = isHub ? 1 : cell.n;
                  const [, hi] = countRange(counter);
                  const bigger = n + (counter.id === "ji" ? 12 : 20);
                  return bigger <= hi ? bigger : n;
                })()}
                onLike={(n) => goTo(counter.cells.findIndex((x) => x.n === n))}
                inkOf={(like) => CHANGE[counter.native ? "plain" : like === null ? "special" : counter.cells.find((x) => x.n === like)?.change ?? "special"].ink}
              />
            )}
          </div>
          </>
          )}
        </section>
      </div>

      <details className="group mt-14 rounded-lg bg-white dark:bg-[#3b4252] shadow dark:shadow-lg dark:border dark:border-[#4c566a]">
        <summary className="cursor-pointer list-none flex items-center justify-between px-4 py-3 sm:px-6 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
          The pattern across every counter
          <span className="text-gray-400 dark:text-[#81a1c1] transition-transform group-open:rotate-180" aria-hidden="true">
            ⌄
          </span>
        </summary>
        <div className="px-4 pb-5 sm:px-6 overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-xs" lang="ja">
            <thead>
              <tr className="text-gray-400 dark:text-[#81a1c1]">
                <th className="sr-only">Counter</th>
                {Array.from({ length: 10 }, (_, i) => (
                  <th key={i} scope="col" className="font-normal">
                    {i + 1}
                  </th>
                ))}
                <th scope="col" className="font-normal">
                  ?
                </th>
              </tr>
            </thead>
            <tbody>
              {numeric.map((c) => (
                <tr key={c.id}>
                  <th scope="row" className="text-left pr-1">
                    <Link
                      href={counterHref(c.id)}
                      className={`text-base px-1.5 rounded hover:text-indigo-600 dark:hover:text-[#88c0d0] ${c.id === counter.id ? "text-indigo-600 dark:text-[#88c0d0]" : "text-gray-900 dark:text-[#eceff4]"}`}
                      style={{ fontFamily: MINCHO }}
                      aria-label={`Show ${c.glyph} on the wheel`}
                    >
                      {c.glyph}
                    </Link>
                  </th>
                  {Array.from({ length: 10 }, (_, i) => {
                    const x = c.cells.find((y) => y.n === i + 1);
                    return (
                      <td key={i} className={`px-1.5 py-1 rounded whitespace-nowrap text-center ${x ? `${CHANGE[shownChange(c, x)].cell} ${CHANGE[shownChange(c, x)].ink}` : ""}`}>
                        {x?.kana}
                      </td>
                    );
                  })}
                  <td className={`px-1.5 py-1 rounded whitespace-nowrap text-center ${CHANGE[shownChange(c, c.question)].cell} ${CHANGE[shownChange(c, c.question)].ink}`}>
                    {c.question.kana}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

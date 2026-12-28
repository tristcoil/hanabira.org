"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowPathIcon, BoltIcon, CheckIcon, PencilSquareIcon, Squares2X2Icon, XMarkIcon } from "@heroicons/react/24/outline";
import Dial, { type DialItem } from "@/features/dial/Dial";
import PetalBurst, { type PetalBurstHandle } from "@/features/dial/PetalBurst";
import { useBest, useMastery } from "@/features/dial/mastery";
import { playAudio } from "@/components/scripts/audio";
import { MINCHO } from "@/features/sound-families/ComponentGlyph";
import { audioKeyFor, normalizeAnswer, verbTypeDescription, verbTypeLabel, wrongPattern, type Verb } from "@/app/japanese/conjugation-practice/conjugation";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { lookupKnowledge } from "@/features/coverage/tokenKnowledge";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { classLabel, godanWithEnding, loadVerbIndex, rowToVerb, type IndexRow } from "./lookup";
import RuTrap from "./RuTrap";
import VerbSearch from "./VerbSearch";
import { EveryForm, Play, TeUses, dictAudio, hasClip } from "./VerbPanels";
import {
  IKU,
  OFF_WHEEL,
  ROW_FORMS,
  TE_ENDINGS,
  TE_FAMILY,
  TE_GROUPS,
  VOWELS,
  VOWEL_VERBS,
  clipFor,
  examplesFor,
  formOf,
  groupSound,
  rowKana,
  rowVariants,
  teFamilyForm,
  type TeFamily,
  type Vowel,
} from "./wheel";

export type WheelId = "te-form" | "vowel-rows";

interface Tint {
  sector: string;
  selected: string;
  text: string;
  chip: string;
  ink: string;
  hex: string;
}
// Written out in full so Tailwind sees every class.
const BLUE: Tint = { sector: "fill-blue-100 dark:fill-[#5e81ac]/30", selected: "fill-blue-200 dark:fill-[#5e81ac]/55", text: "fill-blue-700 dark:fill-[#88c0d0]", chip: "bg-blue-50 text-blue-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]", ink: "text-blue-700 dark:text-[#88c0d0]", hex: "#60a5fa" };
const PURPLE: Tint = { sector: "fill-purple-100 dark:fill-[#b48ead]/30", selected: "fill-purple-200 dark:fill-[#b48ead]/55", text: "fill-purple-700 dark:fill-[#b48ead]", chip: "bg-purple-50 text-purple-700 dark:bg-[#b48ead]/30 dark:text-[#b48ead]", ink: "text-purple-700 dark:text-[#b48ead]", hex: "#c084fc" };
const GREEN: Tint = { sector: "fill-green-100 dark:fill-[#a3be8c]/30", selected: "fill-green-200 dark:fill-[#a3be8c]/55", text: "fill-green-700 dark:fill-[#a3be8c]", chip: "bg-green-50 text-green-700 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]", ink: "text-green-700 dark:text-[#a3be8c]", hex: "#4ade80" };
const TEAL: Tint = { sector: "fill-teal-100 dark:fill-[#8fbcbb]/30", selected: "fill-teal-200 dark:fill-[#8fbcbb]/55", text: "fill-teal-700 dark:fill-[#8fbcbb]", chip: "bg-teal-50 text-teal-700 dark:bg-[#8fbcbb]/30 dark:text-[#8fbcbb]", ink: "text-teal-700 dark:text-[#8fbcbb]", hex: "#2dd4bf" };
const ORANGE: Tint = { sector: "fill-orange-100 dark:fill-[#d08770]/30", selected: "fill-orange-200 dark:fill-[#d08770]/55", text: "fill-orange-700 dark:fill-[#d08770]", chip: "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]", ink: "text-orange-700 dark:text-[#d08770]", hex: "#fb923c" };
const YELLOW: Tint = { sector: "fill-yellow-100 dark:fill-[#ebcb8b]/30", selected: "fill-yellow-200 dark:fill-[#ebcb8b]/55", text: "fill-yellow-700 dark:fill-[#ebcb8b]", chip: "bg-yellow-50 text-yellow-800 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]", ink: "text-yellow-800 dark:text-[#ebcb8b]", hex: "#facc15" };
const GRAY: Tint = { sector: "fill-gray-100 dark:fill-[#4c566a]/50", selected: "fill-gray-200 dark:fill-[#4c566a]", text: "fill-gray-500 dark:fill-[#d8dee9]", chip: "bg-gray-100 text-gray-600 dark:bg-[#4c566a]/60 dark:text-[#d8dee9]", ink: "text-gray-700 dark:text-[#d8dee9]", hex: "#9ca3af" };

const GROUP_TINT = [BLUE, PURPLE, GREEN, TEAL, ORANGE];
const VOWEL_TINT: Record<Vowel, Tint> = { a: BLUE, i: GREEN, u: GRAY, e: PURPLE, o: ORANGE };

const CSS = `
@keyframes vw-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes vw-shake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
@keyframes vw-brush{from{clip-path:inset(0 100% 0 0);opacity:.3}to{clip-path:inset(0 0 0 0);opacity:1}}
.vw-rise{animation:vw-rise .35s ease both}
.vw-shake{animation:vw-shake .3s ease}
.vw-brush{display:inline-block;animation:vw-brush .7s cubic-bezier(.3,.7,.2,1) both}
@media (prefers-reduced-motion:reduce){.vw-rise,.vw-shake,.vw-brush{animation:none}}
`;

type Mode = "see" | "choose" | "type" | "sprint";
interface Choice {
  kanji: string;
  kana: string;
  right: boolean;
}
interface Q {
  key: string; // mastery key
  sector: number;
  verb: Verb;
  prompt: string;
  hint: string;
  answer: { kanji: string; kana: string };
  choices: Choice[];
  hex: string;
}

/** A form with the part that changed from the dictionary form in colour: 飲[んで]. */
function Changed({ dict, form, ink, brush = false }: { dict: string; form: string; ink: string; brush?: boolean }) {
  let a = 0;
  while (a < form.length && form[a] === dict[a]) a++;
  return (
    <>
      {form.slice(0, a)}
      <span className={`font-medium ${ink} ${brush ? "vw-brush" : ""}`}>{form.slice(a)}</span>
    </>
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

/** Stable pseudo-random pick for a seed - questions don't reshuffle on re-render. */
const pickIndex = (seed: number, n: number) => Math.abs(Math.floor(Math.sin(seed * 12.9898 + 4.1) * 43758.5453)) % n;
const shuffleBy = <T,>(xs: T[], seed: number) =>
  xs.map((x, i) => ({ x, k: Math.sin(seed * 9301 + i * 49297) })).sort((a, b) => a.k - b.k).map((o) => o.x);

export default function VerbWheelExplorer({ wheel }: { wheel: WheelId }) {
  const isTe = wheel === "te-form";
  const wide = useWideScreen();
  const petals = useRef<PetalBurstHandle>(null);
  const { record, progress, tested } = useMastery();

  const [selected, setSelected] = useState(0);
  const [family, setFamily] = useState<TeFamily>("te");
  const [verbIdx, setVerbIdx] = useState(0);
  const [custom, setCustom] = useState<{ verb: Verb; cls: string } | null>(null);
  const [mode, setMode] = useState<Mode>("see");
  const [found, setFound] = useState<Set<string>>(new Set());
  const [firstTry, setFirstTry] = useState(0);
  const [answered, setAnswered] = useState<Choice | null>(null);
  const [typed, setTyped] = useState("");
  const [round, setRound] = useState(0);
  const [pool, setPool] = useState<IndexRow[] | null>(null);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (advance.current && clearTimeout(advance.current)), []);

  const [sprint, setSprint] = useState<{ end: number; score: number; streak: number; best: number; q: Q | null; done: boolean; n: number } | null>(null);
  const [now, setNow] = useState(0);
  const { best: sprintBest, offer: offerSprint } = useBest(`verb-sprint-${wheel}-${family}`);

  // The learner's own verbs (known or learning) lead the examples.
  const knowledge = useWordKnowledge("ja");
  const isMine = useCallback(
    (v: Verb) => {
      const tier = lookupKnowledge([v.kanji, audioKeyFor(v)], knowledge);
      return tier === "known" || tier === "learning";
    },
    [knowledge]
  );

  // A test answer is evidence for its verb - the first one per verb this
  // visit (a sprint keeps cycling the same verbs; a repeat is not news).
  const loggedVerbs = useRef(new Set<string>());
  const logVerb = (verb: Verb, right: boolean, production: boolean) => {
    const word = audioKeyFor(verb);
    if (loggedVerbs.current.has(word)) return;
    loggedVerbs.current.add(word);
    const mode = production ? "production" : undefined;
    if (right) vocabularyActivityLogger.logQuizCorrect(word, "", mode, { lang: "ja" });
    else vocabularyActivityLogger.logQuizWrong(word, "", mode, undefined, { lang: "ja" });
  };

  const vowelVerb: Verb = !isTe && custom ? custom.verb : VOWEL_VERBS[verbIdx];
  const count = isTe ? TE_ENDINGS.length : VOWELS.length;
  const testing = mode === "choose" || mode === "type";
  const keyOf = (i: number) => (isTe ? `te:${family}:${TE_ENDINGS[i].ending}` : `row:${VOWELS[i].v}`);
  const foundKey = (i: number) => (isTe ? keyOf(i) : `${vowelVerb.kanji}:${VOWELS[i].v}`);
  const testable = (i: number) => isTe || VOWELS[i].v !== "u";
  const targets = Array.from({ length: count }, (_, i) => i).filter(testable);
  const doneCount = targets.filter((i) => found.has(foundKey(i))).length;

  const select = (i: number) => {
    if (advance.current) clearTimeout(advance.current);
    setSelected(i);
    setAnswered(null);
    setTyped("");
  };

  const startTest = (m: "choose" | "type") => {
    setMode(m);
    setFound(new Set());
    setFirstTry(0);
    setRound((r) => r + 1);
    select(targets[0]);
  };

  // A looked-up verb goes where it belongs: its ending's sector (godan) or
  // the hub (ichidan and the irregulars); on the vowel wheel it becomes the hub.
  const pickVerb = (verb: Verb, cls: string) => {
    setCustom({ verb, cls });
    setMode("see");
    if (isTe) {
      const i = verb.type === "godan" ? TE_ENDINGS.findIndex((e) => verb.kana.endsWith(e.ending)) : -1;
      select(i);
    } else select(0);
  };

  // ---- questions ----
  const makeQuestion = useCallback(
    (sector: number, seed: number, v?: Verb): Q | null => {
      if (isTe) {
        const { ending, group } = TE_ENDINGS[sector];
        const fromPool = pool ? godanWithEnding(pool, ending) : [];
        const verbs = fromPool.length ? fromPool.map(rowToVerb) : examplesFor(ending);
        const verb = v ?? verbs[pickIndex(seed, verbs.length)];
        const stemK = verb.kanji.slice(0, -1);
        const stemR = verb.kana.slice(0, -1);
        const answer = teFamilyForm(verb, family);
        const choices = TE_GROUPS.map((g, gi) => ({ kanji: stemK + groupSound(g, family), kana: stemR + groupSound(g, family), right: gi === group }));
        const fam = TE_FAMILY.find((f) => f.id === family)!;
        return { key: `te:${family}:${ending}`, sector, verb, prompt: verb.kanji, hint: `${fam.jp} · ${fam.en}`, answer, choices, hex: GROUP_TINT[group].hex };
      }
      const vw = VOWELS[sector].v;
      if (vw === "u") return null;
      const verb = v ?? vowelVerb;
      const f = ROW_FORMS[vw][0];
      const answer = formOf(verb, f.form);
      let choices: Choice[] = rowVariants(verb, vw);
      if (verb.type !== "godan") {
        const slip = f.form === "dict" ? null : wrongPattern(verb, f.form);
        const suffix = answer.kana.slice(verb.kana.length - 1);
        choices = [
          { ...answer, right: true },
          ...(slip && slip.kana !== answer.kana ? [{ ...slip, right: false }] : []),
          { kanji: verb.kanji + suffix, kana: verb.kana + suffix, right: false },
        ];
      }
      return { key: `row:${vw}`, sector, verb, prompt: verb.kanji, hint: f.label, answer, choices: shuffleBy(choices, seed), hex: (verb.type === "godan" ? VOWEL_TINT[vw] : GRAY).hex };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isTe, family, pool, vowelVerb.kanji]
  );

  const question = useMemo(
    () => (testing && selected >= 0 && testable(selected) ? makeQuestion(selected, round * 31 + selected) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [testing, selected, round, makeQuestion]
  );

  // more verbs for tests and sprints once the learner starts testing
  useEffect(() => {
    if (mode !== "see" && !pool) void loadVerbIndex().then(setPool);
  }, [mode, pool]);

  const burstAt = (el: Element | null, hex: string) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    petals.current?.burst(r.left + r.width / 2, r.top + r.height / 2, hex);
  };

  const onRight = (q: Q, el: Element | null) => {
    burstAt(el, q.hex);
    playAudio(hasClip(q.answer.kana) ? clipFor(q.answer.kana) : dictAudio(q.verb));
    const next = new Set(found).add(foundKey(q.sector));
    setFound(next);
    const remaining = targets.filter((i) => !next.has(foundKey(i)));
    if (remaining.length) {
      const after = remaining.find((i) => i > q.sector) ?? remaining[0];
      advance.current = setTimeout(() => select(after), 1100);
    }
  };

  const answer = (c: Choice, el: Element | null) => {
    if (!question || answered?.right) return;
    if (!answered) {
      record(question.key, c.right);
      logVerb(question.verb, c.right, false);
      if (c.right) setFirstTry((n) => n + 1);
    }
    setAnswered(c);
    if (c.right) onRight(question, el);
  };

  const submitTyped = (el: Element | null) => {
    if (!question || answered?.right || !typed.trim()) return;
    const right = normalizeAnswer(typed) === question.answer.kana || typed.trim() === question.answer.kanji;
    if (!answered) {
      record(question.key, right);
      logVerb(question.verb, right, true);
      if (right) setFirstTry((n) => n + 1);
    }
    setAnswered(right ? { ...question.answer, right } : { kanji: typed, kana: typed, right: false });
    if (right) onRight(question, el);
  };

  // ---- sprint: 60 seconds, the weakest slices come up more often ----
  const nextSprintQ = (seed: number): Q | null => {
    const weights = targets.map((i) => 1.4 - (progress(keyOf(i)) ?? 0));
    let r = ((Math.sin(seed * 78.233) + 1) / 2) * weights.reduce((a, b) => a + b, 0);
    let pick = targets[0];
    for (let k = 0; k < targets.length; k++) {
      r -= weights[k];
      if (r <= 0) {
        pick = targets[k];
        break;
      }
    }
    const v = isTe ? undefined : VOWEL_VERBS[pickIndex(seed * 7, 9)];
    return makeQuestion(pick, seed, v);
  };

  const startSprint = () => {
    setMode("sprint");
    setAnswered(null);
    const seed = Date.now() % 100000;
    setSprint({ end: Date.now() + 60_000, score: 0, streak: 0, best: 0, q: nextSprintQ(seed), done: false, n: 0 });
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

  const sprintAnswer = (c: Choice, el: Element | null) => {
    if (!sprint?.q || sprint.done || answered) return;
    record(sprint.q.key, c.right);
    logVerb(sprint.q.verb, c.right, false);
    setAnswered(c);
    if (c.right) burstAt(el, sprint.q.hex);
    setTimeout(
      () => {
        setAnswered(null);
        setSprint((s) =>
          s && !s.done
            ? {
                ...s,
                n: s.n + 1,
                score: s.score + (c.right ? 1 : 0),
                streak: c.right ? s.streak + 1 : 0,
                best: Math.max(s.best, c.right ? s.streak + 1 : 0),
                q: nextSprintQ((Date.now() + s.n * 977) % 100000),
              }
            : s
        );
      },
      c.right ? 350 : 1000
    );
  };
  useEffect(() => {
    if (mode !== "sprint") return;
    const onKey = (e: KeyboardEvent) => {
      const k = Number(e.key);
      if (!sprint?.q || !k || k > sprint.q.choices.length) return;
      sprintAnswer(sprint.q.choices[k - 1], document.querySelector(`[data-choice="${k - 1}"]`));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- the wheel ----
  const showMastery = tested && mode === "see";
  const items: DialItem[] = isTe
    ? TE_ENDINGS.map(({ ending, group }, i) => {
        const show = !testing || found.has(foundKey(i));
        const t = show ? GROUP_TINT[group] : GRAY;
        const snd = groupSound(TE_GROUPS[group], family);
        return {
          key: ending,
          label: ending,
          sub: show ? snd : "?",
          subSize: Math.min(34, 130 / snd.length),
          ariaLabel: show ? `Verbs ending in ${ending}: ${snd}` : `Verbs ending in ${ending}: not found yet`,
          sectorClass: t.sector,
          selectedClass: t.selected,
          subClass: t.text,
          progress: showMastery ? (progress(keyOf(i)) ?? 0) : undefined,
        };
      })
    : VOWELS.map(({ v, kana }, i) => {
        const show = !testing || !testable(i) || found.has(foundKey(i));
        const t = !show ? GRAY : vowelVerb.type === "godan" ? VOWEL_TINT[v] : GRAY;
        const f = formOf(vowelVerb, ROW_FORMS[v][0].form);
        return {
          key: v,
          label: rowKana(vowelVerb, v),
          sub: show ? f.kana : "?",
          subSize: Math.min(34, 150 / f.kana.length),
          ariaLabel: `${kana} row: ${show ? f.kanji : "not found yet"}`,
          sectorClass: t.sector,
          selectedClass: t.selected,
          subClass: t.text,
          progress: showMastery && testable(i) ? (progress(keyOf(i)) ?? 0) : undefined,
        };
      });

  const selTint = isTe
    ? selected >= 0
      ? GROUP_TINT[TE_ENDINGS[selected].group]
      : GRAY
    : vowelVerb.type === "godan" && selected >= 0
      ? VOWEL_TINT[VOWELS[selected].v]
      : GRAY;
  const glowHex = mode === "sprint" && sprint?.q ? sprint.q.hex : selTint.hex;
  const fam = TE_FAMILY.find((f) => f.id === family)!;

  const hub = isTe ? (
    <g className="pointer-events-none max-lg:-translate-y-[30px]">
      <text y={-24} fontSize={fam.jp.length > 1 ? 120 : 170} textAnchor="middle" dominantBaseline="central" style={{ fontFamily: MINCHO }} className="fill-gray-900 dark:fill-[#eceff4]" lang="ja">
        {fam.jp}
      </text>
      <text y={104} fontSize={30} letterSpacing={6} textAnchor="middle" dominantBaseline="central" className="fill-gray-500 dark:fill-[#81a1c1]">
        {fam.en.toUpperCase()}
      </text>
    </g>
  ) : (
    <g className="pointer-events-none max-lg:-translate-y-[30px]">
      <text
        y={-20}
        fontSize={vowelVerb.kanji.length > 3 ? 90 : vowelVerb.kanji.length > 2 ? 110 : 140}
        textAnchor="middle"
        dominantBaseline="central"
        style={{ fontFamily: MINCHO }}
        className="fill-gray-900 dark:fill-[#eceff4]"
        lang="ja"
      >
        {vowelVerb.kanji}
      </text>
      <text y={100} fontSize={40} letterSpacing={4} textAnchor="middle" dominantBaseline="central" className="fill-indigo-600 dark:fill-[#88c0d0]" lang="ja">
        {vowelVerb.kana}
      </text>
    </g>
  );

  const segment = (on: boolean) =>
    `px-3.5 py-1.5 text-sm transition-colors ${on ? "bg-gray-900 text-white dark:bg-[#eceff4] dark:text-[#2e3440]" : "text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"}`;
  const modeBtn = (on: boolean) =>
    `inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
      on ? "bg-indigo-600 dark:bg-[#5e81ac] text-white" : "border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
    }`;

  // ---- panels ----
  const customCard = custom && (
    <div className="mb-5 rounded-xl border border-indigo-200 dark:border-[#5e81ac] bg-white/80 dark:bg-[#3b4252]/80 px-4 py-3 vw-rise">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.2em] text-indigo-600 dark:text-[#88c0d0]">Your verb · {classLabel(custom.cls)}</p>
          <p className="mt-1 flex items-baseline gap-2 min-w-0">
            <span lang="ja" className="text-2xl text-gray-900 dark:text-[#eceff4] shrink-0">
              {custom.verb.kanji}
            </span>
            <span lang="ja" className="text-sm text-gray-500 dark:text-[#81a1c1] shrink-0">
              {custom.verb.kana}
            </span>
            <span className="text-sm font-serif italic text-gray-600 dark:text-[#d8dee9] truncate">{custom.verb.meaning.split(";")[0]}</span>
          </p>
          {isTe && (
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1" lang="ja">
              {TE_FAMILY.map((f) => {
                const x = teFamilyForm(custom.verb, f.id);
                return (
                  <span key={f.id} className={`text-lg ${f.id === family ? "text-gray-900 dark:text-[#eceff4]" : "text-gray-400 dark:text-[#81a1c1]"}`}>
                    <Changed dict={custom.verb.kanji} form={x.kanji} ink={f.id === family ? selTint.ink : ""} brush={f.id === family} />
                  </span>
                );
              })}
            </p>
          )}
          {isTe && custom.verb.type !== "godan" && (
            <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
              Not on the wheel - {verbTypeLabel(custom.verb.type).toLowerCase()}. {verbTypeDescription(custom.verb.type)}
            </p>
          )}
          {isTe && custom.cls === "v5k-s" && <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">Like 行く: って, not いて.</p>}
          {isTe && custom.cls === "v5u-s" && <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">A classical verb: its te-form is うて, not って.</p>}
        </div>
        <button type="button" aria-label="Clear your verb" onClick={() => setCustom(null)} className="p-1 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]">
          <XMarkIcon className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  const teDetail = () => {
    if (selected < 0) {
      return (
        <div className="vw-rise">
          <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">Off the wheel</p>
          <p className="mt-2 text-sm text-gray-700 dark:text-[#d8dee9]">Every godan verb follows the wheel. These don&apos;t - learn them as they are:</p>
          <ul className="mt-3 divide-y divide-gray-200 dark:divide-[#4c566a] border-y border-gray-200 dark:border-[#4c566a]">
            {OFF_WHEEL.map(({ verb: v, why }) => {
              const f = teFamilyForm(v, family);
              return (
                <li key={v.kanji} className="flex items-center gap-3 py-2.5">
                  <span lang="ja" className="text-lg text-gray-900 dark:text-[#eceff4] w-36 shrink-0">
                    {v.kanji} → {f.kanji}
                  </span>
                  <span className="text-sm text-gray-500 dark:text-[#81a1c1] flex-1 min-w-0">{why}</span>
                  <Play kana={f.kana} label={f.kanji} />
                </li>
              );
            })}
          </ul>
        </div>
      );
    }
    const { ending, group } = TE_ENDINGS[selected];
    const g = TE_GROUPS[group];
    const t = GROUP_TINT[group];
    const snd = groupSound(g, family);
    return (
      <div key={`${ending}-${family}`} className="vw-rise">
        <div className="flex items-center gap-5">
          <div className="shrink-0 w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-white/90 dark:bg-[#3b4252] shadow-sm dark:shadow-lg grid place-items-center relative">
            <span lang="ja" className="text-6xl text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
              {ending}
            </span>
            <span className={`absolute -bottom-2 -right-2 px-1.5 py-0.5 rounded text-xs font-medium ${t.chip}`} lang="ja">
              {snd}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm text-gray-500 dark:text-[#81a1c1]">Verbs ending in {ending}</p>
            <p lang="ja" className={`text-4xl ${t.ink}`}>
              {ending} → <span className="vw-brush">{snd}</span>
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">
              Same sound:
              {g.endings.map((e) => (
                <span key={e} lang="ja" className={`px-2 py-0.5 rounded-md text-sm ${t.chip}`}>
                  {e}
                </span>
              ))}
            </p>
          </div>
        </div>
        <ul className="mt-6 divide-y divide-gray-200 dark:divide-[#4c566a] border-y border-gray-200 dark:border-[#4c566a]">
          {examplesFor(ending, 3, isMine).map((v) => {
            const f = teFamilyForm(v, family);
            return (
              <li key={v.kanji} className="flex items-center gap-3 py-2.5">
                <WordStateDot word={v.kanji} lang="ja" dossier />
                <span lang="ja" className="text-lg text-gray-900 dark:text-[#eceff4] shrink-0">
                  {v.kanji} → <Changed dict={v.kanji} form={f.kanji} ink={t.ink} />
                </span>
                <span lang="ja" className="text-sm text-gray-500 dark:text-[#81a1c1] shrink-0 hidden sm:inline">
                  {f.kana}
                </span>
                <span className="text-sm font-serif italic text-gray-500 dark:text-[#81a1c1] truncate flex-1 min-w-0">{v.meaning.split(";")[0]}</span>
                <Play kana={f.kana} label={f.kanji} />
              </li>
            );
          })}
        </ul>
        {ending === "く" && (
          <p className="mt-4 text-sm text-gray-700 dark:text-[#d8dee9]">
            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${YELLOW.chip}`}>The one exception</span>{" "}
            <span lang="ja">行く → {teFamilyForm(IKU, family).kanji}</span>, never <span lang="ja">行{groupSound(TE_GROUPS[2], family)}</span>.
          </p>
        )}
        {ending === "る" && (
          <p className="mt-4 text-sm text-gray-700 dark:text-[#d8dee9]">
            Only godan る-verbs (<span lang="ja">帰る 入る 分かる</span>). Ichidan verbs like <span lang="ja">食べる</span> just drop る:{" "}
            <span lang="ja">{teFamilyForm(OFF_WHEEL[0].verb, family).kanji}</span>. The vowel wheel has a る trap trainer.
          </p>
        )}
      </div>
    );
  };

  const vowelDetail = () => {
    if (selected < 0) {
      return (
        <div className="vw-rise">
          <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">{verbTypeLabel(vowelVerb.type)}</p>
          <div className="mt-2 flex items-center gap-2">
            <p lang="ja" className="text-4xl text-gray-900 dark:text-[#eceff4]">
              {vowelVerb.kanji}
            </p>
            <Play kana={vowelVerb.kana} label={vowelVerb.kanji} size="w-5 h-5" fallback={dictAudio(vowelVerb)} />
          </div>
          <p className="text-sm font-serif italic text-gray-500 dark:text-[#81a1c1]">{vowelVerb.meaning.split(";")[0]}</p>
          <p className="mt-4 text-sm text-gray-700 dark:text-[#d8dee9]">{verbTypeDescription(vowelVerb.type)}</p>
        </div>
      );
    }
    const { v: vw, kana } = VOWELS[selected];
    const t = vowelVerb.type === "godan" ? VOWEL_TINT[vw] : GRAY;
    return (
      <div key={`${vowelVerb.kanji}-${vw}`} className="vw-rise">
        <div className="flex items-center gap-5">
          <div className="shrink-0 w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-white/90 dark:bg-[#3b4252] shadow-sm dark:shadow-lg grid place-items-center">
            <span lang="ja" className="text-6xl text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
              {rowKana(vowelVerb, vw)}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
              The <span lang="ja">{kana}</span> row
            </p>
            <p lang="ja" className="text-3xl text-gray-900 dark:text-[#eceff4]">
              <Changed dict={vowelVerb.kanji} form={formOf(vowelVerb, ROW_FORMS[vw][0].form).kanji} ink={t.ink} brush />
            </p>
          </div>
        </div>
        <ul className="mt-6 divide-y divide-gray-200 dark:divide-[#4c566a] border-y border-gray-200 dark:border-[#4c566a]">
          {ROW_FORMS[vw].map(({ form: fm, label }) => {
            const f = formOf(vowelVerb, fm);
            return (
              <li key={fm} className="flex items-center gap-3 py-2.5">
                <span lang="ja" className="text-lg text-gray-900 dark:text-[#eceff4] shrink-0">
                  <Changed dict={vowelVerb.kanji} form={f.kanji} ink={t.ink} />
                </span>
                <span lang="ja" className="text-sm text-gray-500 dark:text-[#81a1c1] shrink-0">
                  {f.kana}
                </span>
                <span className="text-sm font-serif italic text-gray-500 dark:text-[#81a1c1] flex-1 min-w-0">{label}</span>
                <Play kana={f.kana} label={f.kanji} />
              </li>
            );
          })}
        </ul>
        {vowelVerb.type === "godan" && vowelVerb.kana.endsWith("う") && vw === "a" && (
          <p className="mt-4 text-sm text-gray-700 dark:text-[#d8dee9]">
            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${YELLOW.chip}`}>Watch out</span> う-verbs use わ, not あ:{" "}
            <span lang="ja">{formOf(vowelVerb, "nai").kanji}</span>, never <span lang="ja">{vowelVerb.kanji.slice(0, -1)}あない</span>.
          </p>
        )}
        {vowelVerb.type !== "godan" && (
          <p className="mt-4 text-sm text-gray-700 dark:text-[#d8dee9]">
            {vowelVerb.type === "ichidan" ? (
              <>
                Ichidan verbs don&apos;t walk the row: <span lang="ja">{vowelVerb.kanji.slice(0, -1)}</span> stays put and the ending is simply added. Switch to{" "}
                <span lang="ja">帰る</span> - it ends in る too, but it is godan and walks: <span lang="ja">帰らない, 帰ります</span>.
              </>
            ) : (
              verbTypeDescription(vowelVerb.type)
            )}
          </p>
        )}
      </div>
    );
  };

  const questionCard = (q: Q, choose: (c: Choice, el: Element | null) => void, lock: boolean) => (
    <div className="vw-rise">
      <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">Predict it</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <span lang="ja" className="text-3xl text-gray-900 dark:text-[#eceff4]">
          {q.prompt} →
        </span>
        <span className="text-sm font-serif italic text-gray-500 dark:text-[#81a1c1]">{q.hint}</span>
      </div>
      <p className="text-xs text-gray-400 dark:text-[#81a1c1] mt-1">{q.verb.meaning.split(";")[0]}</p>
      {mode === "type" ? (
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitTyped(e.currentTarget.querySelector("input"));
          }}
        >
          <input
            autoFocus
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              if (answered && !answered.right) setAnswered(null);
            }}
            placeholder="kana or romaji"
            aria-label="Your answer"
            lang="ja"
            className={`flex-1 min-w-0 rounded-lg px-3 py-2 text-lg border bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
              answered?.right ? "border-green-400 dark:border-[#a3be8c]" : answered ? "vw-shake border-red-300 dark:border-[#bf616a]" : "border-gray-300 dark:border-[#4c566a]"
            }`}
          />
          <button type="submit" className="px-4 rounded-lg text-sm font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]">
            Check
          </button>
        </form>
      ) : (
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {q.choices.map((c, i) => {
            const chosen = answered?.kana === c.kana;
            const state = !chosen ? "idle" : c.right ? "right" : "wrong";
            return (
              <button
                key={c.kana}
                type="button"
                data-choice={i}
                disabled={lock}
                onClick={(e) => choose(c, e.currentTarget)}
                className={`relative px-3 py-2 rounded-lg border text-lg transition-colors ${
                  state === "right"
                    ? "border-green-400 bg-green-50 text-green-800 dark:border-[#a3be8c] dark:bg-[#a3be8c]/30 dark:text-[#eceff4]"
                    : state === "wrong"
                      ? "vw-shake border-red-300 bg-red-50 text-red-700 dark:border-[#bf616a] dark:bg-[#bf616a]/20 dark:text-[#bf616a]"
                      : "border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] hover:border-indigo-300 dark:hover:border-[#88c0d0]"
                }`}
                lang="ja"
              >
                {mode === "sprint" && <span className="absolute top-1 left-2 text-[10px] text-gray-400 dark:text-[#81a1c1]">{i + 1}</span>}
                {c.kanji}
                <span className="block text-xs text-gray-400 dark:text-[#81a1c1]">{c.kana}</span>
              </button>
            );
          })}
        </div>
      )}
      {answered && !answered.right && mode !== "sprint" && <p className="mt-3 text-sm text-gray-600 dark:text-[#d8dee9] vw-rise">Not quite - try again.</p>}
      {answered && !answered.right && mode === "sprint" && (
        <p className="mt-3 text-sm text-gray-600 dark:text-[#d8dee9] vw-rise">
          It is <span lang="ja">{q.answer.kanji}</span>
        </p>
      )}
    </div>
  );

  const allDone = testing && doneCount === targets.length;
  const secondsLeft = sprint ? Math.max(0, Math.ceil((sprint.end - (now || Date.now())) / 1000)) : 60;

  const detail = () => {
    if (mode === "sprint" && sprint) {
      if (sprint.done)
        return (
          <div className="vw-rise">
            <p className="text-xs uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">Sprint over</p>
            <p className="mt-2 text-6xl text-gray-900 dark:text-[#eceff4] tabular-nums" style={{ fontFamily: MINCHO }}>
              {sprint.score}
            </p>
            <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
              right in 60 seconds · longest streak {sprint.best}
              {sprint.score > 0 && sprint.score >= sprintBest ? " · a new best" : sprintBest ? ` · best ${sprintBest}` : ""}
            </p>
            <p className="mt-3 text-sm text-gray-500 dark:text-[#81a1c1]">The arcs around the wheel now show which slices you know. The weak ones come up more often next time.</p>
            <div className="mt-4 flex gap-3">
              <button type="button" onClick={startSprint} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]">
                <ArrowPathIcon className="w-4 h-4" /> Again
              </button>
              <button type="button" onClick={() => setMode("see")} className="px-3 py-1.5 rounded-md border border-gray-300 dark:border-[#4c566a] text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]">
                Back to the pattern
              </button>
            </div>
          </div>
        );
      return (
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-4xl tabular-nums text-gray-900 dark:text-[#eceff4]" style={{ fontFamily: MINCHO }}>
              {sprint.score}
            </span>
            <span className="text-xs text-gray-500 dark:text-[#81a1c1]">streak {sprint.streak}{sprintBest ? ` · best ${sprintBest}` : ""}</span>
            <span className={`text-2xl tabular-nums ${secondsLeft <= 10 ? "text-red-600 dark:text-[#bf616a]" : "text-gray-500 dark:text-[#81a1c1]"}`}>{secondsLeft}s</span>
          </div>
          <div className="h-1 rounded-full bg-gray-200 dark:bg-[#434c5e] overflow-hidden mb-5">
            <div className="h-full bg-indigo-500 dark:bg-[#88c0d0] transition-[width] duration-200" style={{ width: `${(secondsLeft / 60) * 100}%` }} />
          </div>
          {sprint.q && <div key={sprint.n}>{questionCard(sprint.q, sprintAnswer, !!answered)}</div>}
          <p className="mt-4 text-xs text-gray-400 dark:text-[#81a1c1] hidden sm:block">Keys 1-5 answer.</p>
        </div>
      );
    }
    if (testing) {
      if (allDone)
        return (
          <div className="vw-rise">
            <p className="text-2xl text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
              <CheckIcon className="w-6 h-6 text-green-600 dark:text-[#a3be8c]" />
              {isTe ? `All nine endings - you know the ${fam.en}.` : `All four rows of ${vowelVerb.kanji}.`}
            </p>
            <p className="mt-2 text-sm text-gray-600 dark:text-[#d8dee9]">
              {firstTry} of {targets.length} on the first try.{" "}
              {isTe && family === "te" ? "Now flip to た - it is the same wheel." : !isTe ? "Pick another verb and test again." : ""}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => startTest(mode as "choose" | "type")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-gray-300 dark:border-[#4c566a] text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
              >
                <ArrowPathIcon className="w-4 h-4" /> Again
              </button>
              <button type="button" onClick={startSprint} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]">
                <BoltIcon className="w-4 h-4" /> 60-second sprint
              </button>
              <Link href="/japanese/conjugation-practice" className="inline-flex items-center px-3 py-1.5 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                Drill it with every verb →
              </Link>
            </div>
          </div>
        );
      return question ? (
        <div key={`${foundKey(selected)}-${round}`}>{questionCard(question, answer, !!answered?.right)}</div>
      ) : (
        <p className="text-sm text-gray-600 dark:text-[#d8dee9]">Tap a grey slice and predict it.</p>
      );
    }
    const exampleVerb = selected >= 0 && isTe ? examplesFor(TE_ENDINGS[selected].ending, 3, isMine)[0] : OFF_WHEEL[0].verb;
    return (
      <>
        {customCard}
        {isTe ? teDetail() : vowelDetail()}
        {isTe && <TeUses verb={custom?.verb ?? exampleVerb} />}
        <EveryForm verb={isTe ? (custom?.verb ?? exampleVerb) : vowelVerb} />
      </>
    );
  };

  return (
    <div>
      <style>{CSS}</style>
      <PetalBurst ref={petals} />

      <div className="mb-5">
        <VerbSearch onPick={pickVerb} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-4 lg:gap-14 items-start">
        <section aria-label={isTe ? "The te-form wheel" : "The vowel wheel"} className="min-w-0 lg:sticky lg:top-6">
          <div className="relative mx-auto w-full max-w-[34rem] overflow-hidden aspect-[100/72] lg:aspect-square lg:overflow-visible">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 aspect-square rounded-full opacity-70 dark:opacity-30 transition-[background] duration-700"
              style={{ background: `radial-gradient(closest-side, ${glowHex}40, ${glowHex}00)` }}
            />
            <div className="absolute inset-x-0 top-0 aspect-square">
              <Dial
                key={isTe ? "te" : vowelVerb.kanji}
                items={items}
                selected={mode === "sprint" && sprint?.q ? sprint.q.sector : selected}
                onSelect={mode === "sprint" ? () => undefined : select}
                pointerAngle={wide ? 0 : 90}
                ariaLabel={`${isTe ? "Te-form wheel" : "Vowel wheel"}. Arrow keys turn it.`}
                hubLabel={isTe ? "Verbs off the wheel" : `${vowelVerb.kanji}, ${verbTypeLabel(vowelVerb.type)}`}
                labelFont={MINCHO}
                labelSize={isTe ? 96 : 110}
                hub={hub}
              />
            </div>
            <div className="lg:hidden pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-b from-gray-50/0 to-gray-50 dark:from-[#2e3440]/0 dark:to-[#2e3440]" />
          </div>

          {isTe && (
            <div className="mt-2 lg:mt-4 flex justify-center">
              <div role="group" aria-label="Form" className="inline-flex rounded-full border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] overflow-hidden">
                {TE_FAMILY.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={family === f.id}
                    className={segment(family === f.id)}
                    title={f.en}
                    onClick={() => {
                      setFamily(f.id);
                      setAnswered(null);
                      if (mode === "sprint") setMode("see");
                    }}
                  >
                    <span lang="ja">{f.jp}</span>
                    <span className="ml-1 text-xs opacity-70 hidden sm:inline">{f.en}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!isTe && (
            <div role="group" aria-label="Verb" className="mt-3 -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-1.5 overflow-x-auto sm:flex-wrap sm:justify-center pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {VOWEL_VERBS.map((v, i) => (
                <button
                  key={v.kanji}
                  type="button"
                  aria-pressed={!custom && i === verbIdx}
                  onClick={() => {
                    setCustom(null);
                    setVerbIdx(i);
                    setAnswered(null);
                    if (testing) select(0);
                  }}
                  className={`shrink-0 px-2.5 py-1 rounded-full border text-sm transition-colors ${
                    !custom && i === verbIdx
                      ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-blue-300 dark:border-[#5e81ac] text-gray-900 dark:text-[#eceff4]"
                      : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                  } ${v.type !== "godan" ? "italic" : ""}`}
                  lang="ja"
                  title={verbTypeLabel(v.type)}
                >
                  {v.kanji}
                </button>
              ))}
              {custom && (
                <span className="shrink-0 px-2.5 py-1 rounded-full border text-sm bg-indigo-50 dark:bg-[#5e81ac]/30 border-blue-300 dark:border-[#5e81ac] text-gray-900 dark:text-[#eceff4]" lang="ja">
                  {custom.verb.kanji}
                </span>
              )}
            </div>
          )}

          <div role="group" aria-label="Mode" className="mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <button type="button" className={modeBtn(mode === "see")} aria-pressed={mode === "see"} onClick={() => setMode("see")}>
              <Squares2X2Icon className="w-4 h-4" /> Pattern
            </button>
            <button type="button" className={modeBtn(mode === "choose")} aria-pressed={mode === "choose"} onClick={() => startTest("choose")}>
              Test<span className="hidden sm:inline"> yourself</span>
            </button>
            <button type="button" className={modeBtn(mode === "type")} aria-pressed={mode === "type"} onClick={() => startTest("type")}>
              <PencilSquareIcon className="w-4 h-4" /> Type it
            </button>
            <button type="button" className={modeBtn(mode === "sprint")} aria-pressed={mode === "sprint"} onClick={startSprint}>
              <BoltIcon className="w-4 h-4" /> Sprint
            </button>
          </div>

          {testing && (
            <p className="mt-3 text-center text-xs text-gray-500 dark:text-[#81a1c1]">
              {doneCount} of {targets.length} found{firstTry > 0 && ` · ${firstTry} on the first try`}
            </p>
          )}
          {mode === "see" && tested && <p className="mt-3 text-center text-[11px] text-gray-400 dark:text-[#81a1c1]">The arcs around the wheel show how well you know each slice</p>}
        </section>

        <section aria-label="Details" className="min-w-0">
          {detail()}
        </section>
      </div>

      {!isTe && (
        <section aria-label="The る trap" className="mt-12 rounded-xl bg-white/80 dark:bg-[#3b4252]/80 border border-gray-200 dark:border-[#4c566a] shadow-sm p-5 sm:p-6 max-w-2xl">
          <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
            The <span lang="ja">る</span> trap
          </h2>
          <p className="mt-1 mb-4 text-sm text-gray-600 dark:text-[#d8dee9]">
            Most verbs ending in -iru or -eru are ichidan - but <span lang="ja">帰る, 入る, 知る, 切る</span> are godan. The only proof is how they conjugate. Guess, then see it.
          </p>
          <RuTrap petals={petals} />
        </section>
      )}
    </div>
  );
}

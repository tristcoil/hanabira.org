"use client";

import AccountBoundary from "@/components/AccountBoundary";
import type { Owner } from "@/lib/path-progress";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  PlayIcon,
  ClockIcon,
  SparklesIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  LockClosedIcon,
  LockOpenIcon,
  KeyIcon,
  AcademicCapIcon,
  ForwardIcon,
} from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckSolid } from "@heroicons/react/24/solid";
import { stepHref, stepLabel, type Stage, type Unit } from "@/content/curriculum/ja";
import {
  CURRICULUM,
  allUnitsFor,
  getPathLang,
  isPathLang,
  nextUnitAfterFor,
  setPathLang,
  type PathLang,
} from "@/content/curriculum/registry";
import { LANG_NAME, htmlLang } from "@/lib/studyLang";
import UnitCompleteModal from "@/components/UnitCompleteModal";
import {
  getProfile,
  getProgress,
  nextUnit,
  stageProgress,
  syncPathWithAccount,
  getRescueItems,
  removeRescueItems,
  recordPathActivity,
  getPathStreak,
  daysSinceLastActivity,
  GOAL_PHRASES,
  pickWarmupWords,
  type RescueItem,
  type PathSyncState,
  type ProgressMap,
} from "@/lib/path-progress";
import { getLessonContent } from "@/content/curriculum/lessons";
import { getKanaUnit } from "@/content/curriculum/kana-data";
import { useRouter } from "next/navigation";
import MatchRound, { type MatchPair } from "@/components/quiz/MatchRound";
import { vocabAudioSrc, kanjiAudioSrc } from "@/features/lesson-engine/questionGen";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { logLessonAnswer } from "@/features/lesson-engine/exposure";
import type { LessonVocab } from "@/content/curriculum/lessons/types";

// Stage art - one photo per stage gives the page its texture. Dormant at
// rest (muted), full saturation only for the stage you're actually in.
const STAGE_ART: Record<string, { src: string; alt: string }> = {
  s0: { src: "/img/learn/stage-ja-kana.jpg", alt: "Shrine board covered in brush-written Japanese" },
  s1: { src: "/img/learn/unit-1-1-greetings.jpg", alt: "Noren curtain doorway" },
  s2: { src: "/img/learn/unit-2-9-degrees.jpg", alt: "Bamboo grove fading into depth" },
  s3: { src: "/img/learn/unit-2-10-somebody.jpg", alt: "Lantern-lit street at night" },
  s4: { src: "/img/learn/unit-4-1-experience.jpg", alt: "Onsen town at night" },
};

const TEST_OUT_STAGES = ["s0", "s1", "s2", "s4"];

const PATH_TAGLINE: Record<PathLang, string> = {
  ja: "From zero to watching real Japanese - one unit at a time.",
};
/** The current unit's row. */
const CURRENT_ROW: Record<PathLang, string> = {
  ja: "border-l-2 border-indigo-500 dark:border-[#88c0d0] bg-indigo-50/60 dark:bg-[#5e81ac]/15",
};

/** The first-run line on lesson length. */
function lessonLengthLine(_lang: PathLang): string {
  return "One lesson takes about 5 minutes. Do one a day - that is the whole plan.";
}

const OPEN_STAGES_KEY = "learn-open-stages";
/** Set once the learner dismisses the first-run explainer. */
const INTRO_KEY = "learn-intro-seen";

/** "Stage 2 · N5 complete" → { badge: "2", title: "N5 complete" } */
function splitStageTitle(title: string): { badge: string | null; title: string } {
  const m = title.match(/^Stage\s+(\S+)\s*·\s*(.+)$/);
  return m ? { badge: m[1], title: m[2] } : { badge: null, title };
}

/**
 * Deep-link into a tool with the path unit attached (for the PathRibbon).
 * A practice station already carries from=path (its own way back) and gets no
 * ribbon, so it can never mark the unit done in place of the lesson.
 */
function withPath(href: string, unitId: string): string {
  if (/[?&]from=/.test(href)) return href;
  return href + (href.includes("?") ? "&" : "?") + "path=" + encodeURIComponent(unitId);
}

/** Match pairs for the rescue queue - resolved from lesson content; stale keys dropped. */
function buildRescuePairs(lang: PathLang, items: RescueItem[]): { pairs: MatchPair[]; stale: string[] } {
  const pairs: MatchPair[] = [];
  const stale: string[] = [];
  for (const item of items) {
    const content = getLessonContent(item.unitId);
    const [kind, value] = [item.itemKey.slice(0, item.itemKey.indexOf(":")), item.itemKey.slice(item.itemKey.indexOf(":") + 1)];
    const v = kind === "word" ? content?.vocab.find((x) => x.word === value) : undefined;
    const k = kind === "kanji" ? content?.kanji?.find((x) => x.entry === value) : undefined;
    if (v) {
      pairs.push({
        key: item.itemKey,
        left: { label: v.word, sub: v.kana },
        right: { label: v.meaning },
        audio: vocabAudioSrc(v.word, lang),
      });
    } else if (k) {
      pairs.push({
        key: item.itemKey,
        left: { label: k.entry, sub: k.reading },
        right: { label: k.meaning },
        audio: kanjiAudioSrc(k, lang),
      });
    } else {
      stale.push(item.itemKey);
    }
    if (pairs.length >= 5) break;
  }
  return { pairs, stale };
}

/** Path words the warm-up can draw on: every completed unit's, and the most recent unit's (4+ words). */
function warmupPools(progress: ProgressMap): { completed: LessonVocab[]; recent: LessonVocab[] } {
  const units = Object.entries(progress)
    .sort((a, b) => a[1] < b[1] ? 1 : -1)
    .map(([id]) => getLessonContent(id));
  const recent = units.find((c) => (c?.vocab.length ?? 0) >= 4);
  if (!recent) return { completed: [], recent: [] };
  return { completed: units.flatMap((c) => c?.vocab ?? []), recent: recent.vocab };
}

/**
 * The return warm-up reads the learner's real weak words (weak-words: leeches
 * and low quiz accuracy) where that list is keyed in the path's own words.
 */
const WARMUP_WEAK_WORDS: Record<PathLang, boolean> = { ja: true, };

/** Warm-up pairs: weak path words first, then words from the most recently completed unit; never SRS-due words. */
function buildWarmupPairs(
  lang: PathLang,
  pools: { completed: LessonVocab[]; recent: LessonVocab[] },
  weak: ReadonlySet<string> | null,
  isDue: (word: string) => boolean
): MatchPair[] {
  const sample = pickWarmupWords(pools.completed, pools.recent, { weak, isDue });
  return sample.map((v) => ({
    key: `word:${v.word}`,
    left: { label: v.word, sub: v.kana },
    right: { label: v.meaning },
    audio: vocabAudioSrc(v.word, lang),
  }));
}

/** Celebration bands that break Stage 2's 23-session run into thirds. */
const S2_SUBBANDS: Record<number, string> = {
  7: "A third of Stage 2 done - the everyday-life core is yours.",
  15: "Two thirds - the top of N5 is in sight.",
};

function unitPrimaryHref(unit: Unit): string {
  const first = unit.steps[0];
  if (!first) return "/learn";
  // Kana/session units complete themselves; tool/lesson/reader/video units get the ribbon
  return first.kind === "kana" || first.kind === "session"
    ? stepHref(first)
    : withPath(stepHref(first), unit.id);
}

// --- Unit-complete celebration (W5.2) --------------------------------------
// Shown once per unit (localStorage "unitCelebrated:<unitId>"). Derived from
// the progress map on mount, so it also fires when the user completes the
// last step on a step page and returns here.
const celebratedKey = (unitId: string, _owner?: Owner) => `unitCelebrated:${unitId}`;
const CELEBRATE_RECENT_MS = 12 * 60 * 60 * 1000;

function detectUnitToCelebrate(progress: Record<string, string>, lang: PathLang, owner?: Owner): Unit | null {
  if (typeof window === "undefined") return null;
  try {
    const uncelebrated = allUnitsFor(lang).filter(
      (u) => progress[u.id] && !window.localStorage.getItem(celebratedKey(u.id, owner))
    );
    const recent = uncelebrated.filter(
      (u) => Date.now() - new Date(progress[u.id]).getTime() < CELEBRATE_RECENT_MS
    );
    // Bulk completions (level-check skips, first account sync) and stale ones
    // are marked silently - no celebration avalanche.
    if (recent.length === 0 || recent.length >= 4) {
      for (const u of uncelebrated) window.localStorage.setItem(celebratedKey(u.id, owner), "1");
      return null;
    }
    recent.sort((a, b) => String(progress[a.id]).localeCompare(String(progress[b.id])));
    return recent[recent.length - 1];
  } catch {
    return null;
  }
}

export default function LearnPage() {
  return <AccountBoundary>{(owner) => <LearnPageBody owner={owner} />}</AccountBoundary>;
}
function LearnPageBody({ owner }: { owner: Owner }) {
  const [lang, setLang] = useState<PathLang>("ja");
  const [progress, setProgress] = useState<ProgressMap>({});
  const [hasProfile, setHasProfile] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [, setSyncState] = useState<PathSyncState | null>(null);
  const [celebrateUnit, setCelebrateUnit] = useState<Unit | null>(null);
  // Explicit accordion toggles only - the default (current stage open) comes
  // from progress, so a returning learner always lands on where they are.
  const [openStages, setOpenStages] = useState<Record<string, boolean>>({});
  // What the learner knows in this path's language across Hanabira (the
  // server union when signed in, this device's marks when not).
  const knowledge = useWordKnowledge(lang);
  const knownWordCount = knowledge?.known.size ?? 0;
  // First-run orientation: stages, lessons and test-out mean nothing to someone
  // who has never used the path. Retires itself once they get going.
  const [introDismissed, setIntroDismissed] = useState(true);
  // Day-2 mechanics (docs/BEGINNER_RETENTION_ANALYSIS.md): missed-word rescue,
  // warm-up on return, gentle streak. All read on mount + language switch.
  const [rescue, setRescue] = useState<RescueItem[]>([]);
  const [streakInfo, setStreakInfo] = useState<{ days: number; activeToday: boolean } | null>(null);
  const [daysAway, setDaysAway] = useState<number | null>(null);
  const [review, setReview] = useState<null | { kind: "rescue" | "warmup"; pairs: MatchPair[] }>(null);
  const router = useRouter();
  const activeLanguage = useRef<PathLang>("ja");

  useEffect(() => {
    // A ?lang= link (from the sidebar's per-language entries) opens that path
    // directly and makes it the active one; otherwise resume the last used.
    const requested = new URLSearchParams(window.location.search).get("lang");
    const activeLang: PathLang = isPathLang(requested) ? requested : getPathLang();
    if (isPathLang(requested)) setPathLang(activeLang);
    
    activeLanguage.current = activeLang;
    setLang(activeLang);
    const initial = getProgress(activeLang, owner);
    setProgress(initial);
    const toCelebrate = detectUnitToCelebrate(initial, activeLang, owner);
    if (toCelebrate) setCelebrateUnit(toCelebrate);
    const profile = getProfile(activeLang, owner);
    setHasProfile(Boolean(profile));
    try {
      setOpenStages(JSON.parse(localStorage.getItem(OPEN_STAGES_KEY) || "{}"));
      setIntroDismissed(localStorage.getItem(INTRO_KEY) === "1");
    } catch {
      /* unreadable - defaults are fine */
    }
    setMounted(true);
    if (profile) {
      try {
        if (!sessionStorage.getItem("pathResumedTracked")) {
          sessionStorage.setItem("pathResumedTracked", "1");
        }
      } catch {}
    }
    // Merge account progress in (logged-in users), then re-read local state
    syncPathWithAccount(activeLang, owner).then((state) => {
      if (activeLanguage.current !== activeLang) return;
      setSyncState(state);
      if (state === "synced") {
        const merged = getProgress(activeLang, owner);
        setProgress(merged);
        setHasProfile(Boolean(getProfile(activeLang, owner)));
        const fromSync = detectUnitToCelebrate(merged, activeLang, owner);
        if (fromSync) setCelebrateUnit((cur) => cur ?? fromSync);
      }
    });
  }, []);

  const dismissIntro = useCallback(() => {
    localStorage.setItem(INTRO_KEY, "1");
    setIntroDismissed(true);
  }, []);

  const toggleStage = useCallback((stageId: string, open: boolean) => {
    setOpenStages((prev) => {
      const next = { ...prev, [stageId]: open };
      try {
        localStorage.setItem(OPEN_STAGES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const next = mounted ? nextUnit(lang, owner) : undefined;

  const dismissCelebration = () => {
    if (celebrateUnit) {
      try {
        window.localStorage.setItem(celebratedKey(celebrateUnit.id, owner), "1");
      } catch {}
    }
    setCelebrateUnit(null);
  };
  const celebrateNext = celebrateUnit ? nextUnitAfterFor(celebrateUnit.id) : undefined;

  // Goal gradient (W5.1): everything after the first not-yet-complete unit
  // is "locked" (visual only - navigation stays open).
  const unitOrder = new Map(allUnitsFor(lang).map((u, i) => [u.id, i]));
  const nextIdx = next ? unitOrder.get(next.id) ?? -1 : -1;

  // Finite-goal framing: % done by minutes + projected finish date at the
  // profile's daily pace. The path is finishable - say when.
  const units = allUnitsFor(lang);
  const totalMinutes = units.reduce((a, u) => a + u.minutes, 0);
  const remainingMinutes = units
    .filter((u) => !progress[u.id])
    .reduce((a, u) => a + u.minutes, 0);
  const pathPct = totalMinutes
    ? Math.round(((totalMinutes - remainingMinutes) / totalMinutes) * 100)
    : 0;
  useEffect(() => {
    if (!mounted) return;
    const { pairs, stale } = buildRescuePairs(lang, getRescueItems(lang, owner));
    if (stale.length) removeRescueItems(lang, stale, owner);
    setRescue(getRescueItems(lang, owner));
    void pairs;
    setStreakInfo(getPathStreak(lang, owner));
    setDaysAway(daysSinceLastActivity(lang, owner));
  }, [mounted, lang]);

  const unitsDone = units.filter((u) => progress[u.id]).length;
  const showIntro = mounted && !introDismissed && unitsDone === 0;
  const wordsLearned = useMemo(
    () =>
      Object.keys(progress).reduce(
        (n, id) => n + (getLessonContent(id)?.vocab.length ?? 0),
        0
      ),
    [progress]
  );
  const goalPhrase = mounted
    ? (() => {
        const g = getProfile(lang, owner)?.goal;
        return g ? GOAL_PHRASES[lang][g] : undefined;
      })()
    : undefined;
  const warmupOn = mounted && (daysAway ?? 0) >= 1;
  const pools = useMemo(
    () => warmupOn ? warmupPools(progress) : { completed: [], recent: [] },
    [warmupOn, progress]
  );
  // Weak words (signed-in Japanese path only), fetched once per return visit.
  const [weakWords, setWeakWords] = useState<Set<string> | null>(null);
  useEffect(() => {
    setWeakWords(null);
    if (!warmupOn || !owner || !WARMUP_WEAK_WORDS[lang]) return;
    let live = true;
    (async () => {
      try {
        const { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } = await import("@/utils/api");
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        const res = await makeAuthenticatedRequest("GET", "/f-api/v1/weak-words?limit=100", token);
        const rows: { word?: string }[] = Array.isArray(res?.words) ? res.words : [];
        if (live) setWeakWords(new Set(rows.map((r) => r.word).filter((w): w is string => !!w)));
      } catch {
        /* no weak words - the random warm-up stands */
      }
    })();
    return () => {
      live = false;
    };
  }, [warmupOn, owner, lang]);
  // Due flags for the candidates only (weak path words + the recent unit): a
  // due word belongs to the SRS session, not a match round.
  const warmupCandidates = useMemo(
    () => [
      ...pools.completed.filter((v) => weakWords?.has(v.word)).map((v) => v.word),
      ...pools.recent.map((v) => v.word),
    ],
    [pools, weakWords]
  );
  const stateOf = useLexemeStates(warmupCandidates, lang, { flags: Boolean(owner) }).get;
  const warmupPairs = useMemo(
    () => warmupOn ? buildWarmupPairs(lang, pools, weakWords, (w) => Boolean(stateOf(w)?.due)) : [],
    [warmupOn, lang, pools, weakWords, stateOf]
  );

  const startRescue = useCallback(() => {
    const { pairs } = buildRescuePairs(lang, getRescueItems(lang, owner));
    if (pairs.length) setReview({ kind: "rescue", pairs });
  }, [lang]);

  const startWarmup = useCallback(() => {
    if (warmupPairs.length) setReview({ kind: "warmup", pairs: warmupPairs });
  }, [warmupPairs]);

  const onReviewComplete = useCallback(() => {
    if (!review) return;
    recordPathActivity(lang, owner);
    setStreakInfo(getPathStreak(lang, owner));
    setDaysAway(0);
    if (review.kind === "rescue") {
      removeRescueItems(lang, review.pairs.map((p) => p.key), owner);
      setRescue(getRescueItems(lang, owner));
      setReview(null);
    } else {
      setReview(null);
      const target = nextUnit(lang, owner);
      if (target) router.push(unitPrimaryHref(target));
    }
  }, [review, lang, router]);

  const minutesPerDay = getProfile(lang, owner)?.minutesPerDay || 15;
  const finishDate =
    remainingMinutes > 0
      ? new Date(
          Date.now() + Math.ceil(remainingMinutes / minutesPerDay) * 86400000
        ).toLocaleDateString(undefined, { month: "short", day: "numeric" })
      : null;

  const stages = CURRICULUM[lang];
  const currentStageId = next
    ? stages.find((s) => s.units.some((u) => u.id === next.id))?.id
    : undefined;
  // Before mount nothing is "current" - keep the first stage open so the
  // first paint isn't an empty accordion.
  const defaultOpenId = currentStageId ?? (mounted ? undefined : stages[0]?.id);
  const isStageOpen = (stage: Stage) => openStages[stage.id] ?? stage.id === defaultOpenId;

  // Unit index within the whole path - powers the "Lesson 7 of 53" context.
  const nextNumber = next ? (unitOrder.get(next.id) ?? 0) + 1 : 0;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-2xl mx-auto px-4 py-6">
        
        {/* ---------- Header ---------- */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
            Your {LANG_NAME[lang]} path
            {streakInfo && streakInfo.days >= 2 && (
              <span
                className="inline-flex items-center rounded-full bg-yellow-50 dark:bg-[#ebcb8b]/30 px-2 py-0.5 text-xs font-semibold text-yellow-700 dark:text-[#ebcb8b]"
                title={streakInfo.activeToday ? "You showed up today" : "Keep it going today"}
              >
                Day {streakInfo.days}
              </span>
            )}
          </h1>
        </div>
        <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
          {PATH_TAGLINE[lang]}
          {mounted && knownWordCount >= 5 && (
            <>
              {" "}You already know{" "}
              <span className="font-semibold text-gray-700 dark:text-[#d8dee9]">{knownWordCount}</span>{" "}
              {LANG_NAME[lang]} words across Hanabira.
            </>
          )}
        </p>

        {/* Finite-goal bar: the promise, made visual */}
        {mounted && pathPct > 0 && pathPct < 100 && (
          <div className="mt-4 rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-2xl font-bold tabular-nums text-gray-900 dark:text-[#eceff4]">
                {pathPct}
                <span className="text-base font-semibold text-gray-400 dark:text-[#81a1c1]">%</span>
              </span>
              <span className="min-w-0 text-xs text-gray-500 dark:text-[#81a1c1] text-right">
                {unitsDone} of {units.length} units
                {wordsLearned > 0 && (
                  <>
                    {" · "}
                    <span className="font-semibold text-gray-700 dark:text-[#d8dee9]">
                      {wordsLearned}
                    </span>{" "}
                    words
                  </>
                )}
                {finishDate && (
                  <>
                    {" · "}finishing{" "}
                    <span className="font-semibold text-gray-700 dark:text-[#d8dee9]">
                      {finishDate}
                    </span>
                  </>
                )}
              </span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-gray-100 dark:bg-[#434c5e] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 dark:from-[#a3be8c] dark:to-[#8fbcbb] transition-all duration-700"
                style={{ width: `${pathPct}%` }}
              />
            </div>
            {goalPhrase && (
              <p className="mt-1.5 text-[11px] text-gray-400 dark:text-[#81a1c1]">
                On the way to {goalPhrase}.
              </p>
            )}
          </div>
        )}

        {/* No profile yet → suggest the 30-second level check */}
        {mounted && !hasProfile && lang === "ja" && (
          <Link
            href="/start"
            className="mt-4 flex items-center gap-2 rounded-lg border border-indigo-200 dark:border-[#5e81ac] bg-indigo-50 dark:bg-[#5e81ac]/30 px-3 py-2 text-sm text-indigo-700 dark:text-[#88c0d0] hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/40 transition-colors"
          >
            <SparklesIcon className="h-4 w-4 shrink-0" />
            New here? Take the 30-second level check to skip what you already know
            <ChevronRightIcon className="h-4 w-4 ml-auto shrink-0" />
          </Link>
        )}

        {/* Missed words wait here until they're re-won - the explainer's promise */}
        {mounted && !review && rescue.length >= 2 && (
          <button
            type="button"
            onClick={startRescue}
            className="mt-4 flex w-full items-center justify-between rounded-xl border border-amber-200 dark:border-[#ebcb8b]/40 bg-amber-50 dark:bg-[#ebcb8b]/20 px-4 py-2.5 text-sm font-semibold text-amber-800 dark:text-[#ebcb8b] hover:bg-amber-100 dark:hover:bg-[#ebcb8b]/30 transition-colors"
          >
            <span>
              Rescue {Math.min(rescue.length, 5)} missed {Math.min(rescue.length, 5) === 1 ? "word" : "words"} · 2 min
            </span>
            <span aria-hidden>→</span>
          </button>
        )}

        {/* Warm re-entry: a 2-minute match of yesterday's words before new material */}
        {mounted && !review && warmupPairs.length > 0 && (daysAway ?? 0) >= 4 && (
          <div className="mt-4 rounded-xl border border-emerald-200 dark:border-[#a3be8c]/40 bg-emerald-50 dark:bg-[#a3be8c]/20 px-4 py-3">
            <p className="text-sm font-semibold text-emerald-800 dark:text-[#a3be8c]">
              Welcome back - it&apos;s been a few days.
            </p>
            <p className="mt-0.5 text-xs text-emerald-700 dark:text-[#a3be8c]/90">
              Everything comes back fast. Warm up with words you already know, then continue.
            </p>
            <button
              type="button"
              onClick={startWarmup}
              className="mt-2 rounded-lg bg-emerald-600 dark:bg-[#a3be8c] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#2e3440] hover:bg-emerald-700 dark:hover:bg-[#8fbcbb] transition-colors"
            >
              Warm up · 2 min
            </button>
          </div>
        )}
        {mounted && !review && warmupPairs.length > 0 && (daysAway ?? 0) >= 1 && (daysAway ?? 0) < 4 && (
          <button
            type="button"
            onClick={startWarmup}
            className="mt-4 w-full text-center text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            Warm up with yesterday&apos;s words first · 2 min
          </button>
        )}

        {/* ---------- Continue - the page's hero ---------- */}
        {mounted && next && (() => {
          const lesson = getLessonContent(next.id);
          // Alphabet units (kana) carry no photo by design - the
          // glyphs are their hero. Fall back to the stage's art so the card
          // is never a flat block of colour, and float the glyphs behind it.
          const themeImage =
            lesson?.image ?? (currentStageId ? STAGE_ART[currentStageId] : undefined);
          const glyphs =
            lesson?.kanji?.slice(0, 4).map((k) => k.entry).join(" ") ??
            getKanaUnit(next.id)?.chars.slice(0, 4).map((c) => c.char).join(" ") ??
            "";
          return (
            <Link
              href={unitPrimaryHref(next)}
              className="group relative mt-4 block overflow-hidden rounded-2xl shadow-lg hover:shadow-xl transition-all bg-indigo-600 dark:bg-[#5e81ac]"
            >
              {themeImage && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={themeImage.src}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full object-cover saturate-[.9] transition-transform duration-700 group-hover:scale-105"
                />
              )}
              {/* Legibility scrim - text never fights the photo */}
              {glyphs && (
                <span
                  aria-hidden="true"
                  lang={htmlLang(lang)}
                  className="pointer-events-none absolute right-16 top-1/2 -translate-y-1/2 select-none whitespace-nowrap text-5xl font-bold leading-none text-white/20 sm:text-6xl"
                >
                  {glyphs}
                </span>
              )}
              {/* Legibility scrim - strongest under the text, lets the photo breathe on the right */}
              <div
                className={`absolute inset-0 ${
                  themeImage
                    ? "bg-gradient-to-r from-indigo-950/90 via-indigo-950/55 to-indigo-900/10 dark:from-[#2e3440]/93 dark:via-[#3b4252]/60 dark:to-[#434c5e]/15"
                    : ""
                }`}
              />
              <div className="relative flex items-center gap-4 px-5 py-5">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-indigo-100/90 dark:text-[#d8dee9]/90 font-semibold">
                    Continue
                  </p>
                  <h2 className="mt-1 text-xl font-bold leading-snug text-white break-words">
                    {next.title}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 backdrop-blur px-2.5 py-1 text-[11px] font-medium text-white">
                      <ClockIcon className="h-3.5 w-3.5" /> ~{next.minutes} min
                    </span>
                    <span className="inline-flex items-center rounded-full bg-white/15 backdrop-blur px-2.5 py-1 text-[11px] font-medium text-white">
                      Unit {nextNumber} of {units.length}
                    </span>
                  </div>
                </div>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/20 backdrop-blur ring-1 ring-white/30 transition-transform group-hover:scale-110">
                  <PlayIcon className="h-6 w-6 text-white translate-x-0.5" />
                </span>
              </div>
            </Link>
          );
        })()}
        {mounted && !next && (
          <div className="mt-4 rounded-xl border border-emerald-200 dark:border-[#a3be8c]/40 bg-emerald-50 dark:bg-[#a3be8c]/30 px-4 py-4">
            <p className="font-semibold text-emerald-800 dark:text-[#a3be8c]">🎓 Path complete!</p>
            <p className="text-sm text-emerald-700 dark:text-[#d8dee9] mt-0.5">
              You graduated into real {LANG_NAME[lang]}.{" "}
              <Link href="/podcasts" className="underline">
                Keep going in the video library →
              </Link>
            </p>
          </div>
        )}

        {/* First-run orientation - three lines, then it is gone for good */}
        {showIntro && (
          <div className="mt-4 rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
                How your path works
              </h2>
              <button
                type="button"
                onClick={dismissIntro}
                className="text-xs text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
              >
                Got it
              </button>
            </div>
            <ul className="mt-2 space-y-1.5 text-xs text-gray-600 dark:text-[#d8dee9]">
              <li className="flex gap-2">
                <ClockIcon className="h-4 w-4 shrink-0 text-gray-400 dark:text-[#81a1c1]" />
                <span>{lessonLengthLine(lang)}</span>
              </li>
              <li className="flex gap-2">
                <AcademicCapIcon className="h-4 w-4 shrink-0 text-gray-400 dark:text-[#81a1c1]" />
                <span>
                  Each lesson teaches first, then quizzes you. Anything you miss
                  waits here as a 2-minute rescue round next time.
                </span>
              </li>
              <li className="flex gap-2">
                <ForwardIcon className="h-4 w-4 shrink-0 text-gray-400 dark:text-[#81a1c1]" />
                <span>
                  Already know a stage? Open it and use <span className="font-medium">Test out</span>{" "}
                  to skip straight past it.
                </span>
              </li>
            </ul>
          </div>
        )}

        {/* ---------- Stages ---------- */}
        <div className="mt-6 min-w-0 space-y-3">
          {stages.map((stage) => {
            const sp = mounted ? stageProgress(stage, owner) : { done: 0, total: stage.units.length };
            const pct = sp.total ? Math.round((sp.done / sp.total) * 100) : 0;
            const stageDone = sp.done === sp.total;
            const isCurrentStage = stage.id === currentStageId;
            const open = isStageOpen(stage);
            const art = STAGE_ART[stage.id];
            const { badge, title } = splitStageTitle(stage.title);

            return (
              <section
                key={stage.id}
                className={`min-w-0 overflow-hidden rounded-xl border bg-white dark:bg-[#3b4252] transition-shadow ${
                  isCurrentStage
                    ? "border-indigo-200 dark:border-[#5e81ac] shadow-md"
                    : "border-gray-200 dark:border-[#4c566a] shadow-sm"
                }`}
              >
                {/* Stage header - the whole band is the accordion trigger */}
                <button
                  type="button"
                  onClick={() => toggleStage(stage.id, !open)}
                  aria-expanded={open}
                  className="group flex w-full min-w-0 items-stretch gap-0 text-left"
                >
                  {art && (
                    <span className="relative w-24 shrink-0 self-stretch overflow-hidden sm:w-28">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={art.src}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        className={`absolute inset-0 h-full w-full object-cover transition-all duration-500 ${
                          isCurrentStage
                            ? "saturate-100"
                            : "opacity-75 saturate-[.7] dark:brightness-[.75] group-hover:opacity-100 group-hover:saturate-100"
                        }`}
                      />
                      {stageDone && (
                        <span className="absolute inset-0 flex items-center justify-center bg-emerald-500/25 dark:bg-[#a3be8c]/25">
                          <CheckSolid className="h-7 w-7 text-white drop-shadow" />
                        </span>
                      )}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 px-3.5 py-3">
                    <span className="flex min-w-0 items-center gap-2">
                      {badge && (
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums ${
                            stageDone
                              ? "bg-emerald-100 text-emerald-700 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]"
                              : isCurrentStage
                                ? "bg-indigo-100 text-indigo-700 dark:bg-[#5e81ac]/40 dark:text-[#88c0d0]"
                                : "bg-gray-100 text-gray-500 dark:bg-[#434c5e] dark:text-[#81a1c1]"
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 line-clamp-2 text-sm font-bold text-gray-900 dark:text-[#eceff4]">
                        {title}
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-gray-400 dark:text-[#81a1c1]">
                        {sp.done}/{sp.total}
                      </span>
                      <ChevronDownIcon
                        className={`h-4 w-4 shrink-0 text-gray-400 dark:text-[#81a1c1] transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                      />
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-xs text-gray-500 dark:text-[#81a1c1]">
                      {stage.goal}
                    </span>
                    <span className="mt-2 block h-1.5 rounded-full bg-gray-100 dark:bg-[#434c5e] overflow-hidden">
                      <span
                        className={`block h-full rounded-full transition-all duration-500 ${
                          stageDone
                            ? "bg-emerald-400 dark:bg-[#a3be8c]"
                            : "bg-indigo-400 dark:bg-[#5e81ac]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                  </span>
                </button>

                {/* Units - deferred behind the accordion (depth test: 1 tap) */}
                {open && (
                  <div className="border-t border-gray-100 dark:border-[#4c566a]">
                    <ul className="divide-y divide-gray-100 dark:divide-[#4c566a]">
                      {stage.units.map((unit, unitIdx) => {
                        const done = Boolean(progress[unit.id]);
                        const isCurrent = Boolean(next && next.id === unit.id);
                        const locked =
                          !done &&
                          !isCurrent &&
                          nextIdx >= 0 &&
                          (unitOrder.get(unit.id) ?? -1) > nextIdx;
                        const doneSteps = done ? unit.steps.length : 0;
                        const upNext = isCurrent ? nextUnitAfterFor(unit.id) : undefined;
                        const unitImage = isCurrent ? getLessonContent(unit.id)?.image : undefined;
                        return (
                          <li
                            key={unit.id}
                            className={isCurrent ? CURRENT_ROW[lang] : ""}
                          >
                            <div className="px-3 py-2.5">
                              <Link
                                href={unitPrimaryHref(unit)}
                                className="flex items-center gap-2.5 group"
                                title={locked && next ? `Finish ${next.title} to unlock` : undefined}
                              >
                                {done ? (
                                  <CheckSolid className="h-5 w-5 shrink-0 text-emerald-500 dark:text-[#a3be8c]" />
                                ) : locked ? (
                                  <LockClosedIcon className="h-5 w-5 shrink-0 text-gray-300 dark:text-[#4c566a] group-hover:text-indigo-400 dark:group-hover:text-[#88c0d0] transition-colors" />
                                ) : (
                                  <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                                    <span className="h-2.5 w-2.5 rounded-full bg-indigo-500 dark:bg-[#88c0d0] ring-4 ring-indigo-100 dark:ring-[#5e81ac]/30" />
                                  </span>
                                )}
                                {unitImage && (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={unitImage.src}
                                    alt=""
                                    aria-hidden="true"
                                    loading="lazy"
                                    className="h-10 w-14 shrink-0 rounded-md object-cover shadow-sm"
                                  />
                                )}
                                <span
                                  className={`min-w-0 flex-1 break-words text-sm ${
                                    isCurrent
                                      ? "font-semibold text-gray-900 dark:text-[#eceff4]"
                                      : done
                                        ? "text-gray-400 dark:text-[#81a1c1]"
                                        : locked
                                          ? "text-gray-400 dark:text-[#616e88]"
                                          : "text-gray-800 dark:text-[#d8dee9]"
                                  }`}
                                >
                                  {unit.title}
                                </span>
                                <span className="text-[10px] tabular-nums text-gray-400 dark:text-[#81a1c1] whitespace-nowrap">
                                  {unit.minutes} min
                                </span>
                                <ChevronRightIcon className="h-4 w-4 shrink-0 text-gray-300 dark:text-[#4c566a] group-hover:text-indigo-400 dark:group-hover:text-[#88c0d0] transition-colors" />
                              </Link>

                              {/* Current unit only: step detail + near-complete nudge.
                                  Other rows stay one calm line (bonsai: no per-row noise). */}
                              {isCurrent && (
                                <div className="mt-1.5 ml-7">
                                  {unit.steps.length > 1 && (
                                    <>
                                      <div className="flex items-center gap-2">
                                        <div className="h-1.5 flex-1 rounded-full bg-gray-200 dark:bg-[#434c5e] overflow-hidden">
                                          <div
                                            className="h-full rounded-full bg-emerald-400 dark:bg-[#a3be8c] transition-all"
                                            style={{
                                              width: `${unit.steps.length ? Math.round((doneSteps / unit.steps.length) * 100) : 0}%`,
                                            }}
                                          />
                                        </div>
                                        <span className="text-[10px] text-gray-400 dark:text-[#81a1c1] whitespace-nowrap tabular-nums">
                                          {doneSteps} / {unit.steps.length} steps
                                        </span>
                                      </div>
                                      <ul className="mt-1.5 space-y-1">
                                        {unit.steps.map((step, i) => (
                                          <li key={i}>
                                            <Link
                                              href={
                                                step.kind === "kana" || step.kind === "session"
                                                  ? stepHref(step)
                                                  : withPath(stepHref(step), unit.id)
                                              }
                                              className="block break-words text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] hover:underline transition-colors"
                                            >
                                              · {stepLabel(step)}
                                            </Link>
                                          </li>
                                        ))}
                                      </ul>
                                    </>
                                  )}
                                  {unit.steps.length - doneSteps === 1 && upNext && (
                                    <span className="mt-1.5 inline-flex max-w-full items-start gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-yellow-50 text-yellow-700 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]">
                                      <LockOpenIcon className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span className="min-w-0 break-words">
                                        1 step to unlock {upNext.title}
                                      </span>
                                    </span>
                                  )}
                                  {unit.steps[0]?.kind === "video" && (
                                    <ul className="mt-1.5 space-y-0.5">
                                      {unit.steps[0].tasks.map((t) => (
                                        <li key={t} className="text-[11px] text-gray-400 dark:text-[#81a1c1]">
                                          ☐ {t}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              )}
                            </div>
                            {stage.id === "s2" && S2_SUBBANDS[unitIdx] && progress[unit.id] && (
                              <p className="mt-2 rounded-md bg-emerald-50 dark:bg-[#a3be8c]/20 px-3 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-[#a3be8c]">
                                🌸 {S2_SUBBANDS[unitIdx]}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    {/* Skip-ahead door, deferred into the open stage */}
                    {mounted && !stageDone && TEST_OUT_STAGES.includes(stage.id) && (
                      <Link
                        href={`/learn/test-out/${stage.id}`}
                        className="flex items-center gap-1.5 border-t border-gray-100 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]/50 px-3 py-2 text-[11px] text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                      >
                        <KeyIcon className="h-3.5 w-3.5" />
                        Already know this? Test out of the whole stage
                        <ChevronRightIcon className="ml-auto h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>

      </div>

      {review && (
          <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true">
            <div
              className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
              onClick={() => setReview(null)}
              aria-hidden="true"
            />
            <div className="flex min-h-full items-center justify-center p-4">
              <div className="relative w-full max-w-md rounded-xl bg-gray-50 dark:bg-[#2e3440] p-4 shadow-xl">
                <MatchRound
                  pairs={review.pairs}
                  lang={lang}
                  boardLabel={review.kind === "rescue" ? "Rescue round" : "Warm-up"}
                  instructions={
                    review.kind === "rescue"
                      ? "Win back the words you missed."
                      : "Match yesterday's words - it all comes back."
                  }
                  sfxEnabled
                  sessionXP={0}
                  onPairAnswered={(key, firstTryCorrect) =>
                    logLessonAnswer(key, firstTryCorrect, { lang, firstTry: true })
                  }
                  onComplete={onReviewComplete}
                  onExit={() => setReview(null)}
                />
              </div>
            </div>
          </div>
        )}

      {/* Unit-complete celebration (W5.2) */}
      {celebrateUnit && (
        <UnitCompleteModal
          unitTitle={celebrateUnit.title}
          next={
            celebrateNext
              ? {
                  title: celebrateNext.title,
                  minutes: celebrateNext.minutes,
                  href: unitPrimaryHref(celebrateNext),
                }
              : undefined
          }
          onClose={dismissCelebration}
        />
      )}
    </div>
  );
}

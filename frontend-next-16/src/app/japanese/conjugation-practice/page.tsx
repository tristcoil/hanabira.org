"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AdjustmentsHorizontalIcon,
  LightBulbIcon,
  ForwardIcon,
  CheckCircleIcon,
  XCircleIcon,
  ArrowRightIcon,
  SparklesIcon,
  TableCellsIcon,
  CalendarDaysIcon,
  SpeakerWaveIcon,
  Squares2X2Icon,
  PencilSquareIcon,
  MagnifyingGlassIcon,
  ArrowsRightLeftIcon,
  ShareIcon,
} from "@heroicons/react/24/outline";
import { normalizeAnswer } from "./conjugation";
import {
  AnyFormId,
  AnyFormMeta,
  VerbWord,
  Word,
  accepted,
  asVerbWord,
  audioKeyWord,
  breakdown,
  conjugateWord,
  formGlossWord,
  formMeta,
  ruleHintWord,
  typeDescription,
  typeLabel,
  wordGroup,
} from "./drill";
import { Diagnosis, diagnose } from "./diagnose";
import {
  DEFAULT_SETTINGS,
  Mode,
  Question,
  ROUND_SIZE,
  Settings,
  avoidSet,
  buildQuestion,
  comboKey,
  countCombos,
  migrateSettings,
  shuffle,
} from "./question";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { fetchWeakVerbs, myVerbs } from "./weakVerbs";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { BuildLine, CHOICE, FormText, Furigana, GROUP_ACCENT, ICON_BTN, SECONDARY_BTN, Switch } from "./ui";
import { QuizHeader, useQuizSettings } from "@/components/quiz/Lobby";
import TypedAnswer from "@/components/quiz/TypedAnswer";
import CheatSheet from "./CheatSheet";
import TableModal from "./TableModal";
import RoundSummary, { RoundEntry } from "./RoundSummary";
import SettingsSheet from "./SettingsPanel";

type Status = "active" | "correct" | "wrong";

const SETTINGS_KEY = "hanabira-conjugation-settings";
const STATS_KEY = "hanabira-conjugation-stats";
const WEAK_KEY = "hanabira-conjugation-weak";
const MASTERED_KEY = "hanabira-conjugation-mastered";
const XP_PER_LEVEL = 150;
const DAILY_GOAL = 100;
const CORRECT_ADVANCE_MS = 1600;
/** Clean first-try answers (no hint, no reveal) before a word-form combo counts as mastered. */
const MASTERY_TARGET = 2;

/**
 * Plays pre-recorded pronunciation audio for a dictionary-form word (no synthesized
 * speech). Only dictionary words have recordings - conjugated forms we generate
 * ourselves don't exist in the audio library, so this is only ever called with a
 * word's own headword via audioKeyWord(), never with a conjugated answer.
 */
function playAudio(word: string) {
  if (typeof window === "undefined" || !word) return;
  const url = `/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`;
  new Audio(url).play().catch(() => {
    /* ignore - e.g. autoplay policy or a momentary network hiccup */
  });
}

const localDay = (d: Date) => d.toLocaleDateString("sv"); // YYYY-MM-DD

/** Old mastery maps stored `true` per combo; now a count of clean correct answers. */
function migrateMastered(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (v === true) out[k] = 1;
      else if (typeof v === "number" && v > 0) out[k] = v;
    }
  }
  return out;
}

const MODES: { id: Mode; label: string; Icon: typeof Squares2X2Icon; title: string }[] = [
  { id: "tap", label: "Tap", Icon: Squares2X2Icon, title: "Tap - pick the right form" },
  { id: "type", label: "Type", Icon: PencilSquareIcon, title: "Type - produce the form yourself" },
  { id: "identify", label: "Identify", Icon: MagnifyingGlassIcon, title: "Identify (判別) - name the form you see" },
];

export default function ConjugationPracticePage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [quizSettings, updateQuizSettings] = useQuizSettings();
  const [showSettings, setShowSettings] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const [status, setStatus] = useState<Status>("active");
  const [picked, setPicked] = useState<string | null>(null);
  const [eliminated, setEliminated] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [hintLevel, setHintLevel] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [diag, setDiag] = useState<Diagnosis | null>(null);

  const [xp, setXp] = useState(0);
  const [streak, setStreak] = useState(0);
  // Correct answers this visit - at 10 we signal the learning path (see handleCorrect)
  const pathStepCountRef = useRef(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [todayXp, setTodayXp] = useState(0);
  const [dayStreak, setDayStreak] = useState(0);
  const [lastDay, setLastDay] = useState<string | null>(null);
  const [answered, setAnswered] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [weakMap, setWeakMap] = useState<Record<string, number>>({});
  const [masteredMap, setMasteredMap] = useState<Record<string, number>>({});
  const [weakVerbs, setWeakVerbs] = useState<VerbWord[]>([]);
  // The verbs the learner knows or is learning - the "My verbs" focus.
  const knowledge = useWordKnowledge("ja");
  const ownVerbs = useMemo(() => myVerbs(knowledge).map(asVerbWord), [knowledge]);
  /** Which pool replaces the level/group scope: weak verbs, the learner's own, or none. */
  const [focus, setFocus] = useState<"weak" | "mine" | null>(null);
  const [lastGain, setLastGain] = useState(0);
  const [levelUp, setLevelUp] = useState<number | null>(null);

  // Rounds: ROUND_SIZE questions (or the missed set) then a summary card.
  const [roundLog, setRoundLog] = useState<RoundEntry[]>([]);
  const [roundTarget, setRoundTarget] = useState(ROUND_SIZE);
  const [roundXp, setRoundXp] = useState(0);
  const [roundDone, setRoundDone] = useState(false);
  const roundLogRef = useRef<RoundEntry[]>([]);
  const roundTargetRef = useRef(ROUND_SIZE);
  const drillQueueRef = useRef<{ word: Word; form: AnyFormId }[]>([]);

  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const levelUpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const userAdvancedRef = useRef(false);
  const lastWordRef = useRef<string | null>(null);
  const weakRef = useRef<Record<string, number>>({});
  weakRef.current = weakMap;
  const focusPoolRef = useRef<VerbWord[] | undefined>(undefined);
  focusPoolRef.current = focus === "weak" ? weakVerbs : focus === "mine" ? ownVerbs : undefined;
  // Timers fire after renders; they must read the settings as they are *then*
  // (switching to Identify within the auto-advance delay used to build a
  // question with no form choices).
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const loggedWordsRef = useRef<Set<string>>(new Set());

  // Owner analytics: leaving with a round half done is the drop-off signal.
  useEffect(() => {
    const onHide = () => {
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const nextQuestion = useCallback((s: Settings) => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
    if (!s.endless && roundLogRef.current.length >= roundTargetRef.current) {
      setRoundDone(true);
      return;
    }
    const q = buildQuestion(s, {
      lastWordKanji: lastWordRef.current,
      weakMap: weakRef.current,
      focusPool: focusPoolRef.current,
      forced: drillQueueRef.current.shift(),
      avoid: avoidSet(roundLogRef.current),
    });
    lastWordRef.current = q.word.kanji;
    setQuestion(q);
    setStatus("active");
    setPicked(null);
    setEliminated([]);
    setInput("");
    setHintLevel(0);
    setRevealed(false);
    setDiag(null);
    setFlipped(false);
  }, []);

  /** Next question from a learner action (button, Enter, timer) - moves focus to it. */
  const advance = useCallback(() => {
    userAdvancedRef.current = true;
    nextQuestion(settingsRef.current);
  }, [nextQuestion]);

  const startRound = useCallback(
    (s: Settings, queue?: { word: Word; form: AnyFormId }[]) => {
      roundLogRef.current = [];
      setRoundLog([]);
      setRoundXp(0);
      drillQueueRef.current = queue ? [...queue] : [];
      roundTargetRef.current = queue && queue.length > 0 ? queue.length : ROUND_SIZE;
      setRoundTarget(roundTargetRef.current);
      setRoundDone(false);
      nextQuestion(s);
    },
    [nextQuestion]
  );

  // load persisted state
  useEffect(() => {
    let s = DEFAULT_SETTINGS;
    let weak: Record<string, number> = {};
    let mastered: Record<string, number> = {};
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) s = migrateSettings(JSON.parse(raw));
      const rawWeak = localStorage.getItem(WEAK_KEY);
      if (rawWeak) weak = JSON.parse(rawWeak);
      const rawMastered = localStorage.getItem(MASTERED_KEY);
      if (rawMastered) mastered = migrateMastered(JSON.parse(rawMastered));
      const rawStats = localStorage.getItem(STATS_KEY);
      if (rawStats) {
        const p = JSON.parse(rawStats);
        setXp(p.xp ?? 0);
        setBestStreak(p.bestStreak ?? 0);
        const today = localDay(new Date());
        const yesterday = localDay(new Date(Date.now() - 864e5));
        setLastDay(p.dayKey ?? null);
        setTodayXp(p.dayKey === today ? p.todayXp ?? 0 : 0);
        setDayStreak(p.dayKey === today || p.dayKey === yesterday ? p.dayStreak ?? 0 : 0);
      }
    } catch {
      /* corrupted storage - fall back to defaults */
    }
    setSettings(s);
    settingsRef.current = s;
    setWeakMap(weak);
    setMasteredMap(mastered);
    weakRef.current = weak;
    startRound(s);
  }, [startRound]);

  // Weak-verb seeding (§2.8): intersect the user's server-side weak words with the
  // trainer's verb pool. Anonymous users (and users with < 3 matches) never see it.
  useEffect(() => {
    let cancelled = false;
    fetchWeakVerbs().then((verbs) => {
      if (!cancelled && verbs.length > 0) setWeakVerbs(verbs.map(asVerbWord));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      if (levelUpTimer.current) clearTimeout(levelUpTimer.current);
    },
    []
  );

  // Focus follows the learner: the new word after advancing (Type mode's input
  // focuses itself), and the Next button once a question is answered.
  useEffect(() => {
    if (!question || !userAdvancedRef.current || settingsRef.current.mode === "type") return;
    heroRef.current?.focus({ preventScroll: true });
  }, [question]);
  useEffect(() => {
    if (status !== "active") nextBtnRef.current?.focus({ preventScroll: true });
  }, [status]);

  const persistStats = (next: {
    xp: number;
    bestStreak: number;
    dayKey: string | null;
    todayXp: number;
    dayStreak: number;
  }) => {
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const updateSettings = (next: Settings) => {
    setSettings(next);
    settingsRef.current = next;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const updateWeak = (key: string, delta: number) => {
    setWeakMap((prev) => {
      const next = { ...prev };
      const w = (next[key] ?? 0) + delta;
      if (w <= 0) delete next[key];
      else next[key] = Math.min(w, 12);
      try {
        localStorage.setItem(WEAK_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  /** +1 for a clean correct answer; a wrong answer resets the combo to unlearned. */
  const updateMastery = (key: string, clean: boolean | null) => {
    setMasteredMap((prev) => {
      const next = { ...prev };
      if (clean === null) delete next[key];
      else if (clean) next[key] = (next[key] ?? 0) + 1;
      else return prev;
      try {
        localStorage.setItem(MASTERED_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const points = useMemo(() => {
    const base = 10 + Math.min(streak, 10);
    if (hintLevel === 1) return Math.round(base * 0.6);
    if (hintLevel >= 2) return Math.round(base * 0.3);
    return base;
  }, [streak, hintLevel]);

  // Produce (§2.8): one quiz event per word per session, keyed by dictionary form -
  // the adaptive targeting re-serves missed words on purpose, so only the first
  // judged attempt counts (repeat reps would flood the activity log). The logger
  // batches, flushes in the background, and no-ops without a session.
  const logWordOutcome = (w: Word, correctAnswer: boolean) => {
    if (loggedWordsRef.current.has(w.kanji)) return;
    loggedWordsRef.current.add(w.kanji);
    // Log under the corpus headword (勉強する → 勉強, くださる → 下さる) so the
    // server-side weak-word loop matches what fetchWeakVerbs reads back.
    const key = audioKeyWord(w);
    if (correctAnswer) vocabularyActivityLogger.logQuizCorrect(key, `JLPT_${w.level}`, "production", { lang: "ja" });
    else vocabularyActivityLogger.logQuizWrong(key, `JLPT_${w.level}`, "production", undefined, { lang: "ja" });
  };

  const logRound = (q: Question, ok: boolean, gained: number) => {
    const entry: RoundEntry = { word: q.word, form: q.form, answer: q.answer, correct: ok };
    roundLogRef.current = [...roundLogRef.current, entry];
    setRoundLog(roundLogRef.current);
    if (gained) setRoundXp((x) => x + gained);
  };

  const handleCorrect = () => {
    if (!question) return;
    logWordOutcome(question.word, true);
    const gained = points;
    const today = localDay(new Date());
    const yesterday = localDay(new Date(Date.now() - 864e5));
    const nextXp = xp + gained;
    const nextStreak = streak + 1;
    const nextBest = Math.max(bestStreak, nextStreak);
    const sameDay = lastDay === today;
    const nextTodayXp = sameDay ? todayXp + gained : gained;
    const nextDayStreak = sameDay ? dayStreak : lastDay === yesterday ? dayStreak + 1 : 1;
    setXp(nextXp);
    setStreak(nextStreak);
    setBestStreak(nextBest);
    setTodayXp(nextTodayXp);
    setDayStreak(nextDayStreak);
    setLastDay(today);
    setAnswered((n) => n + 1);
    setCorrect((n) => n + 1);
    // Learning-path visits (?path=): 10 correct conjugations is a real
    // session - the PathRibbon listens and completes the unit.
    pathStepCountRef.current += 1;
    if (pathStepCountRef.current === 10) {
      window.dispatchEvent(new CustomEvent("hanabira:path-step-done"));
    }
    setLastGain(gained);
    persistStats({ xp: nextXp, bestStreak: nextBest, dayKey: today, todayXp: nextTodayXp, dayStreak: nextDayStreak });
    const prevLevel = Math.floor(xp / XP_PER_LEVEL) + 1;
    const nextLevel = Math.floor(nextXp / XP_PER_LEVEL) + 1;
    if (nextLevel > prevLevel) {
      if (levelUpTimer.current) clearTimeout(levelUpTimer.current);
      setLevelUp(nextLevel);
      levelUpTimer.current = setTimeout(() => setLevelUp(null), 2400);
    }
    const key = comboKey(question.word, question.form.id);
    updateWeak(key, -1);
    updateMastery(key, hintLevel === 0 && !revealed);
    logRound(question, true, gained);
    setStatus("correct");
    if (quizSettings.autoAdvance) advanceTimer.current = setTimeout(advance, CORRECT_ADVANCE_MS);
  };

  const handleWrong = (d: Diagnosis | null) => {
    if (!question) return;
    logWordOutcome(question.word, false);
    setStreak(0);
    setAnswered((n) => n + 1);
    const key = comboKey(question.word, question.form.id);
    updateWeak(key, 3);
    updateMastery(key, null);
    logRound(question, false, 0);
    setDiag(d);
    setStatus("wrong");
    if (typeof navigator !== "undefined") navigator.vibrate?.(60);
  };

  const pickOption = (kanji: string) => {
    if (!question || status !== "active" || eliminated.includes(kanji)) return;
    setPicked(kanji);
    if (kanji === question.answer.kanji) handleCorrect();
    else {
      const opt = question.options.find((o) => o.kanji === kanji);
      handleWrong(opt ? diagnose(question.word, question.form.id, opt.kana) : null);
    }
  };

  const pickForm = (id: AnyFormId) => {
    if (!question || status !== "active" || eliminated.includes(id)) return;
    setPicked(id);
    if (id === question.form.id) handleCorrect();
    else handleWrong(null);
  };

  const submitTyped = (value: string) => {
    if (!question || status !== "active" || !value.trim()) return;
    setInput(value);
    const norm = normalizeAnswer(value);
    if (accepted(question.answer).some((a) => norm === a.kana || norm === a.kanji || value.trim() === a.kanji)) {
      handleCorrect();
    } else {
      handleWrong(diagnose(question.word, question.form.id, value));
    }
  };

  const takeHint = () => {
    if (!question || status !== "active" || hintLevel >= 2) return;
    // Identify: a rule hint would name the form - go straight to 50:50.
    const next = settings.mode === "identify" ? 2 : hintLevel + 1;
    setHintLevel(next);
    if (next === 2 && settings.mode === "tap") {
      const wrongs = question.options.filter((o) => o.kanji !== question.answer.kanji);
      setEliminated(shuffle(wrongs).slice(0, 2).map((o) => o.kanji));
    }
    if (next === 2 && settings.mode === "identify") {
      const wrongs = question.formChoices.filter((f) => f.id !== question.form.id);
      setEliminated(shuffle(wrongs).slice(0, 2).map((f) => f.id));
    }
  };

  const skip = () => {
    if (!question || status !== "active") return;
    setRevealed(true);
    handleWrong(null);
  };

  const openTable = () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
    // peeking at the table mid-question costs the same as full hints
    if (status === "active" && hintLevel < 2) setHintLevel(2);
    setShowTable(true);
  };

  const closeTable = () => {
    setShowTable(false);
    // The auto-advance was paused for the table; a correct answer moves on now.
    if (status === "correct" && quizSettings.autoAdvance) advance();
  };

  const setMode = (mode: Mode) => {
    if (mode === settings.mode) return;
    const next = { ...settings, mode };
    updateSettings(next);
    if (!question) return;
    if (status === "active") {
      // An unanswered question is re-asked in the new mode (identify needs form choices).
      const q = buildQuestion(next, { forced: { word: question.word, form: question.form.id } });
      setQuestion(q);
      setPicked(null);
      setEliminated([]);
      setInput("");
      setHintLevel(0);
    } else {
      // Answered (and maybe mid auto-advance): move straight on in the new mode.
      nextQuestion(next);
    }
  };

  const drillMissed = () => {
    const seen = new Set<string>();
    const queue: { word: Word; form: AnyFormId }[] = [];
    for (const e of roundLogRef.current) {
      const k = comboKey(e.word, e.form.id);
      if (!e.correct && !seen.has(k)) {
        seen.add(k);
        queue.push({ word: e.word, form: e.form.id });
      }
    }
    userAdvancedRef.current = true;
    startRound(settingsRef.current, shuffle(queue));
  };

  const nextRound = () => {
    userAdvancedRef.current = true;
    startRound(settingsRef.current);
  };

  const resetProgress = () => {
    if (!window.confirm("Reset all XP, streaks, weak-spot and mastery history?")) return;
    setXp(0);
    setBestStreak(0);
    setTodayXp(0);
    setDayStreak(0);
    setLastDay(null);
    setStreak(0);
    setAnswered(0);
    setCorrect(0);
    setWeakMap({});
    setMasteredMap({});
    try {
      localStorage.removeItem(STATS_KEY);
      localStorage.removeItem(WEAK_KEY);
      localStorage.removeItem(MASTERED_KEY);
    } catch {
      /* ignore */
    }
  };

  const openSettings = () => {
    // Close the header's gear popover first (it listens for Escape).
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    setShowSettings(true);
  };

  // Keyboard shortcuts - one listener, always calling the latest handlers.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    // Open dialogs own the keyboard (Escape, Tab) - see useDialog.
    if (showTable || showSettings) return;
    const onControl = e.target instanceof HTMLElement && !!e.target.closest("button, a, summary, input, textarea, select");
    if (roundDone) {
      if (e.key === "Enter" && !onControl) {
        e.preventDefault();
        if (roundLogRef.current.some((r) => !r.correct)) drillMissed();
        else nextRound();
      }
      return;
    }
    if (!question) return;
    if (status !== "active") {
      // A focused button handles its own Enter (Next is focused after answering).
      if (e.key === "Enter" && !onControl) {
        e.preventDefault();
        advance();
      }
      return;
    }
    if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (settings.mode === "type") {
      // Typing mode: letters belong to the answer, never to shortcuts.
      if (/^[a-z]$/i.test(e.key)) document.querySelector<HTMLInputElement>('input[aria-label="Your answer"]')?.focus();
      return;
    }
    const idx = ["1", "2", "3", "4"].indexOf(e.key);
    if (idx >= 0 && settings.mode === "tap") {
      const opt = question.options[idx];
      if (opt) pickOption(opt.kanji);
    } else if (idx >= 0 && settings.mode === "identify") {
      const f = question.formChoices[idx];
      if (f) pickForm(f.id);
    } else if (e.key === "h") takeHint();
    else if (e.key === "R" && e.shiftKey) skip();
    else if (e.key === "t") openTable();
    else if (e.key === "f") setFlipped((v) => !v);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const levelProgress = ((xp % XP_PER_LEVEL) / XP_PER_LEVEL) * 100;
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : null;

  const weakSpots = useMemo(
    () =>
      Object.entries(weakMap)
        .filter(([, w]) => w > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => {
          const [word, fid] = k.split("|");
          const f = formMeta(fid as AnyFormId) as AnyFormMeta | undefined;
          return f ? { key: k, word, form: f.jp } : null;
        })
        .filter((x): x is { key: string; word: string; form: string } => !!x)
        .slice(0, 3),
    [weakMap]
  );

  const totalCombos = useMemo(() => countCombos(settings), [settings]);
  const masteredCombos = useMemo(
    () => countCombos(settings, (k) => (masteredMap[k] ?? 0) >= MASTERY_TARGET),
    [settings, masteredMap]
  );
  const masteryPct = totalCombos > 0 ? Math.round((masteredCombos / totalCombos) * 100) : 0;

  const mode = settings.mode;
  const identify = mode === "identify";
  const furigana = settings.furigana;
  // question is generated client-side (Math.random would break hydration), so the
  // shell + cheat sheet below must render without it - that keeps SEO content in SSR HTML
  const accent = question ? GROUP_ACCENT[wordGroup(question.word)] : GROUP_ACCENT.godan;
  const build = question ? breakdown(question.word, question.form.id) : null;
  const pickedForm = identify && picked && question ? (formMeta(picked as AnyFormId) as AnyFormMeta | undefined) : undefined;

  const roundCells = Array.from({ length: roundTarget }, (_, i) => roundLog[i]);
  const formCount =
    settings.wordType === "verbs"
      ? settings.forms.length
      : settings.wordType === "adjectives"
        ? settings.adjForms.length
        : settings.forms.length + settings.adjForms.length;
  const scopeLabel = `${settings.levels.join(" ")} · ${
    settings.wordType === "adjectives" ? "adj. " : settings.wordType === "both" ? "all " : ""
  }${formCount} forms`;

  const answerText = question ? (identify ? `${question.form.label} ${question.form.jp}` : question.answer.kanji) : "";
  const verdictText =
    status === "correct"
      ? `Correct${lastGain ? ` · +${lastGain} XP` : ""}`
      : revealed
        ? "Answer shown"
        : "Not quite";

  const help = (
    <>
      <p className="font-semibold text-gray-800 dark:text-[#eceff4]">How it works</p>
      <p>
        You get a word and a target form. <strong>Tap</strong> picks the right form, <strong>Type</strong> has you produce
        it (romaji turns into kana), and <strong>Identify</strong> shows a conjugated form for you to name.
      </p>
      <p>
        Wrong answers are explained - the form you gave instead, the verb class, or the sound change - and every answer
        shows how the form is built.
      </p>
      <p>
        Rounds are {ROUND_SIZE} questions; misses come back a few questions later and can be drilled from the summary. A
        word-form combo is mastered after {MASTERY_TARGET} clean answers (no hint, no reveal). Progress saves on this
        device.
      </p>
      <p className="hidden sm:block text-xs text-gray-500 dark:text-[#81a1c1]">
        Keys: 1-4 answer · H hint · Shift+R reveal · T table · F flip · Enter next
      </p>
    </>
  );

  const quickSettings = (
    <>
      <Switch
        label="Furigana"
        desc="Readings above kanji"
        on={settings.furigana}
        onToggle={() => updateSettings({ ...settings, furigana: !settings.furigana })}
      />
      <Switch
        label="Auto-advance"
        desc="Next question after a correct answer"
        on={quizSettings.autoAdvance}
        onToggle={() => updateQuizSettings({ autoAdvance: !quizSettings.autoAdvance })}
      />
      <Switch
        label="Endless"
        desc="No rounds - keep drilling without a summary"
        on={settings.endless}
        onToggle={() => updateSettings({ ...settings, endless: !settings.endless })}
      />
      <button
        type="button"
        onClick={openSettings}
        className="mt-1 w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm text-indigo-600 dark:text-[#88c0d0] [@media(hover:hover)]:hover:bg-gray-50 dark:[@media(hover:hover)]:hover:bg-[#434c5e] transition-colors"
      >
        <AdjustmentsHorizontalIcon className="w-4 h-4" />
        Levels, forms &amp; word types…
      </button>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-[#2e3440] transition-colors">
      <style>{`
        @keyframes conj-shake { 0%,100%{transform:translateX(0)} 20%{transform:translateX(-6px)} 40%{transform:translateX(6px)} 60%{transform:translateX(-4px)} 80%{transform:translateX(4px)} }
        @keyframes conj-pop { 0%{transform:scale(0.96);opacity:0} 100%{transform:scale(1);opacity:1} }
        @keyframes conj-fill { from{width:0} to{width:100%} }
        @media (prefers-reduced-motion: no-preference) {
          .conj-shake { animation: conj-shake 0.35s ease-in-out; }
          .conj-pop { animation: conj-pop 0.2s ease-out; }
          .conj-fill { animation: conj-fill ${CORRECT_ADVANCE_MS}ms linear forwards; }
        }
        .conj-verb ruby rt { font-size: 0.3em; color: #6b7280; font-weight: 400; }
        .dark .conj-verb ruby rt { color: #81a1c1; }
        .conj-option ruby rt { font-size: 0.55em; color: #6b7280; }
        .dark .conj-option ruby rt { color: #81a1c1; }
        /* keep the kanji base baseline-aligned with trailing kana (電話 + する) */
        .conj-word { display: inline-block; }
        .conj-word ruby { ruby-align: center; }
        /* 3D flip card. Keep this whole style block free of angle brackets and ampersands:
           they get HTML-escaped on the server but not the client, breaking hydration. */
        .conj-flip-scene { perspective: 1600px; }
        .conj-flip { display: grid; transform-style: preserve-3d; transition: transform 0.6s cubic-bezier(0.2, 0.7, 0.2, 1); }
        .conj-flip.is-flipped { transform: rotateY(180deg); }
        .conj-face { grid-area: 1 / 1; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
        .conj-back { transform: rotateY(180deg); }
        @media (prefers-reduced-motion: reduce) { .conj-flip { transition: none; } }
      `}</style>

      <QuizHeader
        title="Conjugation Dojo"
        stats={{ xp, streak: dayStreak, best: bestStreak }}
        settingsContent={quickSettings}
        help={help}
      />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-12">
        {/* One slim strip: what you're drilling, round progress, today's goal */}
        <div className="flex items-center gap-2.5 bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] rounded-xl pl-1 pr-3 py-1 mb-3 text-xs">
          <button
            type="button"
            onClick={openSettings}
            title="Change levels, forms and word types"
            className="inline-flex items-center gap-1.5 min-h-10 px-2.5 rounded-lg shrink-0 font-medium text-gray-700 dark:text-[#d8dee9] [@media(hover:hover)]:hover:bg-gray-50 dark:[@media(hover:hover)]:hover:bg-[#434c5e] transition-colors"
          >
            <AdjustmentsHorizontalIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
            <span className="whitespace-nowrap">{scopeLabel}</span>
          </button>
          {settings.endless ? (
            <>
              <span className="flex items-center gap-1 font-medium text-gray-700 dark:text-[#eceff4] shrink-0" title={`${xp} XP`}>
                <SparklesIcon className="w-3.5 h-3.5 text-indigo-500 dark:text-[#88c0d0]" />L{level}
              </span>
              <div className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden min-w-[24px]">
                <div className="h-full rounded-full bg-indigo-500 dark:bg-[#88c0d0] transition-all duration-500" style={{ width: `${levelProgress}%` }} />
              </div>
            </>
          ) : (
            <>
              <div className="flex-1 flex gap-0.5 min-w-[40px]" aria-hidden="true">
                {roundCells.map((e, i) => (
                  <span
                    key={i}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      !e ? "bg-gray-100 dark:bg-[#2e3440]" : e.correct ? "bg-green-400 dark:bg-[#a3be8c]" : "bg-red-300 dark:bg-[#bf616a]"
                    }`}
                  />
                ))}
              </div>
              <span className="font-medium tabular-nums text-gray-700 dark:text-[#eceff4] shrink-0">
                {Math.min(roundLog.length, roundTarget)}/{roundTarget}
              </span>
            </>
          )}
          {streak >= 3 && (
            <span
              key={streak}
              className="conj-pop shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md font-semibold bg-yellow-50 dark:bg-[#ebcb8b]/30 text-amber-700 dark:text-[#ebcb8b] tabular-nums"
              title={`${streak} correct in a row · best ${bestStreak}`}
            >
              {streak} in a row
            </span>
          )}
          <span
            className={`hidden min-[400px]:flex items-center gap-0.5 shrink-0 tabular-nums ${
              todayXp >= DAILY_GOAL ? "text-green-700 dark:text-[#a3be8c]" : "text-gray-500 dark:text-[#d8dee9]"
            }`}
            title={`Today's XP goal${dayStreak > 1 ? ` · ${dayStreak}-day streak` : ""}`}
          >
            <CalendarDaysIcon className="w-3.5 h-3.5" />
            {todayXp}/{DAILY_GOAL}
          </span>
          <span
            className="hidden sm:inline shrink-0 text-gray-500 dark:text-[#81a1c1]"
            title={`${masteredCombos} of ${totalCombos} word-form combos answered cleanly ${MASTERY_TARGET}+ times${
              accuracy !== null ? ` · ${accuracy}% accuracy this visit` : ""
            }`}
          >
            {masteryPct}% mastered
          </span>
        </div>

        {!question && !roundDone && (
          <div className="bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] rounded-2xl h-72 animate-pulse" />
        )}

        {roundDone && (
          <RoundSummary log={roundLog} xpGained={roundXp} furigana={furigana} onDrillMissed={drillMissed} onNextRound={nextRound} />
        )}

        {question && build && !roundDone && (
          <div key={question.word.kanji + question.form.id + mode} className="conj-pop conj-flip-scene">
            <div className={`conj-flip ${flipped ? "is-flipped" : ""}`}>
              {/* ---------- FRONT ---------- */}
              <div
                inert={flipped}
                className="conj-face conj-front bg-white dark:bg-[#3b4252] shadow dark:shadow-lg border border-gray-200 dark:border-[#4c566a] rounded-2xl p-4 md:p-6"
              >
                {/* mode switch + card tools */}
                <div className="flex items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Answer mode"
                    className="inline-flex p-0.5 rounded-xl bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a]"
                  >
                    {MODES.map(({ id, label, Icon, title }) => (
                      <button
                        type="button"
                        key={id}
                        onClick={() => setMode(id)}
                        aria-pressed={mode === id}
                        aria-label={label}
                        title={title}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-10 min-w-10 px-2.5 sm:px-3 rounded-lg text-sm font-medium transition-colors ${
                          mode === id
                            ? "bg-white dark:bg-[#434c5e] text-indigo-700 dark:text-[#88c0d0] shadow-sm"
                            : "text-gray-500 dark:text-[#81a1c1] [@media(hover:hover)]:hover:text-gray-700 dark:[@media(hover:hover)]:hover:text-[#d8dee9]"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center shrink-0">
                    <button type="button" onClick={openTable} title="Full conjugation table (T)" aria-label="Full conjugation table" className={ICON_BTN}>
                      <TableCellsIcon className="w-5 h-5" />
                    </button>
                    {/* Rightmost on purpose - the back face's flip-back icon sits in this same
                        top-right corner, so flipping back and forth doesn't require moving a finger. */}
                    <button
                      type="button"
                      onClick={() => setFlipped(true)}
                      title="Flip card - study this word (F)"
                      aria-label="Flip card to study this word"
                      className={ICON_BTN}
                    >
                      <ArrowsRightLeftIcon className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* target form + plain-English gloss - always visible, no hint cost, so
                    nobody has to guess what "volitional" or "causative-passive" means */}
                <div className="mt-3 flex flex-col items-center text-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-medium bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] max-w-full">
                    {identify ? (
                      <>
                        Which form? <span lang="ja" className="opacity-75">判別</span>
                      </>
                    ) : (
                      <>
                        <span className="truncate">{question.form.label}</span>
                        <span lang="ja" className="opacity-75 truncate">{question.form.jp}</span>
                      </>
                    )}
                  </span>
                  {!identify && (
                    <p className="text-sm text-gray-600 dark:text-[#d8dee9]">{formGlossWord(question.word, question.form.id)}</p>
                  )}
                </div>

                {/* the word - dictionary form, or the conjugated form to identify */}
                <div className="text-center mt-3 mb-4 md:mb-5">
                  <div className="flex items-center justify-center gap-1">
                    <div
                      ref={heroRef}
                      tabIndex={-1}
                      lang="ja"
                      className="conj-verb conj-word text-4xl md:text-6xl font-semibold text-gray-900 dark:text-[#eceff4] leading-tight focus:outline-none"
                    >
                      {identify ? (
                        <FormText c={question.answer} show={furigana} />
                      ) : (
                        <Furigana kanji={question.word.kanji} kana={question.word.kana} show={furigana} />
                      )}
                    </div>
                    {!identify && (
                      <button
                        type="button"
                        onClick={() => playAudio(audioKeyWord(question.word))}
                        title="Listen to pronunciation"
                        aria-label="Listen to pronunciation"
                        className={ICON_BTN}
                      >
                        <SpeakerWaveIcon className="w-6 h-6" />
                      </button>
                    )}
                  </div>
                  <div className="mt-1 text-base text-gray-600 dark:text-[#d8dee9]">
                    {identify ? (
                      <>
                        from <span lang="ja">{question.word.kanji}</span> · {question.word.meaning}
                      </>
                    ) : (
                      <>
                        {!furigana && question.word.kanji !== question.word.kana && <span lang="ja">{question.word.kana} · </span>}
                        {question.word.meaning}
                      </>
                    )}
                  </div>
                  <div className={`mt-1 inline-flex items-center gap-1.5 text-xs font-medium ${accent.text}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${accent.dot}`} />
                    {typeLabel(question.word)}
                    {build.irregular && " · exception"}
                  </div>
                </div>

                {/* hint display */}
                {hintLevel >= 1 && status === "active" && !identify && (
                  <div className="conj-pop mb-4 flex items-start gap-2 text-sm text-gray-700 dark:text-[#d8dee9] bg-yellow-50 dark:bg-[#ebcb8b]/30 rounded-xl px-3 py-2.5">
                    <LightBulbIcon className="w-4 h-4 mt-0.5 shrink-0 text-yellow-600 dark:text-[#ebcb8b]" />
                    <div>
                      {ruleHintWord(question.word, question.form.id)}
                      {hintLevel >= 2 && mode === "type" && (
                        <div className="mt-1 font-medium" lang="ja">
                          Starts with: {question.answer.kana.slice(0, 1)}…
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* answer area */}
                {mode === "tap" && (
                  <div className="grid grid-cols-2 gap-2 md:gap-3">
                    {question.options.map((opt, i) => {
                      const isAnswer = opt.kanji === question.answer.kanji;
                      const isPicked = opt.kanji === picked;
                      const isEliminated = eliminated.includes(opt.kanji);
                      const cls =
                        status !== "active"
                          ? isAnswer
                            ? CHOICE.correct
                            : isPicked
                              ? CHOICE.wrong
                              : CHOICE.dim
                          : isEliminated
                            ? CHOICE.eliminated
                            : CHOICE.idle;
                      const label =
                        status === "active"
                          ? undefined
                          : isAnswer
                            ? `${opt.kanji}, correct answer`
                            : isPicked
                              ? `${opt.kanji}, your answer, wrong`
                              : undefined;
                      return (
                        <button
                          type="button"
                          key={opt.kanji}
                          lang="ja"
                          onClick={() => pickOption(opt.kanji)}
                          aria-disabled={status !== "active" || isEliminated}
                          aria-label={label}
                          className={`conj-option relative min-h-12 px-2.5 py-3 md:px-4 md:py-3.5 rounded-xl border text-base md:text-lg font-medium transition-colors ${cls}`}
                        >
                          <span className="absolute top-1.5 left-2.5 text-[10px] text-gray-400 dark:text-[#81a1c1] hidden sm:block">{i + 1}</span>
                          <span className="block text-center leading-snug">
                            <FormText c={opt} show={furigana} />
                          </span>
                          {status !== "active" && isAnswer && (
                            <CheckCircleIcon className="w-4 h-4 md:w-5 md:h-5 text-green-600 dark:text-[#a3be8c] absolute right-1.5 top-1.5 md:right-2 md:top-2" />
                          )}
                          {status === "wrong" && isPicked && !isAnswer && (
                            <XCircleIcon className="w-4 h-4 md:w-5 md:h-5 text-red-500 dark:text-[#bf616a] absolute right-1.5 top-1.5 md:right-2 md:top-2" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {identify && (
                  <div className="grid grid-cols-2 gap-2 md:gap-3">
                    {question.formChoices.map((f, i) => {
                      const isAnswer = f.id === question.form.id;
                      const isPicked = f.id === picked;
                      const isEliminated = eliminated.includes(f.id);
                      const cls =
                        status !== "active"
                          ? isAnswer
                            ? CHOICE.correct
                            : isPicked
                              ? CHOICE.wrong
                              : CHOICE.dim
                          : isEliminated
                            ? CHOICE.eliminated
                            : CHOICE.idle;
                      const label =
                        status === "active"
                          ? undefined
                          : isAnswer
                            ? `${f.label}, correct answer`
                            : isPicked
                              ? `${f.label}, your answer, wrong`
                              : undefined;
                      return (
                        <button
                          type="button"
                          key={f.id}
                          onClick={() => pickForm(f.id)}
                          aria-disabled={status !== "active" || isEliminated}
                          aria-label={label}
                          className={`relative min-h-12 px-2.5 py-2.5 md:px-4 md:py-3 rounded-xl border text-center transition-colors ${cls}`}
                        >
                          <span className="absolute top-1.5 left-2.5 text-[10px] text-gray-400 dark:text-[#81a1c1] hidden sm:block">{i + 1}</span>
                          <span className="block text-sm md:text-base font-medium leading-snug">{f.label}</span>
                          <span lang="ja" className="block text-xs opacity-70 truncate">{f.jp}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {mode === "type" &&
                  (status === "active" ? (
                    <TypedAnswer key={question.word.kanji + question.form.id} onSubmit={submitTyped} placeholder="Type the form…" />
                  ) : (
                    input && (
                      <div className="rounded-xl border border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440] px-4 py-3 flex items-baseline justify-between gap-3">
                        <span className="text-xs text-gray-500 dark:text-[#81a1c1]">You typed</span>
                        <span
                          lang="ja"
                          className={`text-xl ${
                            status === "correct"
                              ? "font-semibold text-green-700 dark:text-[#a3be8c]"
                              : "text-gray-500 dark:text-[#81a1c1] line-through decoration-red-400 dark:decoration-[#bf616a] decoration-2"
                          }`}
                        >
                          {input}
                        </span>
                      </div>
                    )
                  ))}

                {/* feedback - correct: the answer's anatomy */}
                {status === "correct" && (
                  <div className="conj-pop mt-4">
                    <BuildLine b={build} furigana={furigana} />
                  </div>
                )}

                {/* feedback - wrong: what it is, why yours isn't, how it's built */}
                {status === "wrong" && (
                  <div className="conj-pop mt-4 rounded-xl bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] p-4 space-y-3">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                      {identify ? "It's the" : "The answer is"}
                      <span lang="ja" className="conj-option text-lg font-semibold text-green-700 dark:text-[#a3be8c]">
                        {identify ? (
                          <>
                            {question.form.label} <span>{question.form.jp}</span>
                          </>
                        ) : (
                          <FormText c={question.answer} show={furigana} />
                        )}
                      </span>
                      {!identify && !furigana && question.answer.kanji !== question.answer.kana && (
                        <span lang="ja" className="text-gray-500 dark:text-[#81a1c1]">{question.answer.kana}</span>
                      )}
                    </div>

                    {diag && (
                      <p className="flex items-start gap-2 text-sm rounded-lg px-3 py-2 bg-yellow-50 dark:bg-[#ebcb8b]/30 text-gray-700 dark:text-[#eceff4]">
                        <LightBulbIcon className="w-4 h-4 mt-0.5 shrink-0 text-yellow-600 dark:text-[#ebcb8b]" />
                        <span lang="ja">{diag.message}</span>
                      </p>
                    )}
                    {identify && pickedForm && pickedForm.id !== question.form.id && (
                      <p className="text-sm rounded-lg px-3 py-2 bg-yellow-50 dark:bg-[#ebcb8b]/30 text-gray-700 dark:text-[#eceff4]">
                        The {pickedForm.label.toLowerCase()} would be{" "}
                        <span lang="ja" className="font-medium">{conjugateWord(question.word, pickedForm.id).kanji}</span>.
                      </p>
                    )}

                    <BuildLine b={build} furigana={furigana} />

                    {!diag && (
                      <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                        {identify ? formGlossWord(question.word, question.form.id) : ruleHintWord(question.word, question.form.id)}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={openTable}
                      className="inline-flex items-center gap-1.5 min-h-10 text-sm text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                    >
                      <TableCellsIcon className="w-4 h-4" /> Full table
                    </button>
                  </div>
                )}

                {/* actions */}
                {status === "active" && (
                  <div className="mt-4 md:mt-5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={takeHint}
                      disabled={hintLevel >= 2}
                      className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-lg text-sm border border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] [@media(hover:hover)]:hover:bg-yellow-50 dark:[@media(hover:hover)]:hover:bg-[#ebcb8b]/20 disabled:opacity-50 transition-colors"
                    >
                      <LightBulbIcon className="w-4 h-4 text-yellow-600 dark:text-[#ebcb8b]" />
                      {hintLevel >= 2
                        ? "No hints left"
                        : identify
                          ? "50 : 50"
                          : hintLevel === 0
                            ? "Hint"
                            : mode === "tap"
                              ? "50 : 50"
                              : "First kana"}
                    </button>
                    <button type="button" onClick={skip} className={`${SECONDARY_BTN} min-h-10 px-3 text-sm`}>
                      <ForwardIcon className="w-4 h-4" /> Reveal
                    </button>
                  </div>
                )}
              </div>

              {/* ---------- BACK: study this word (no answer spoiler) ---------- */}
              <div
                inert={!flipped}
                className="conj-face conj-back flex flex-col bg-white dark:bg-[#3b4252] shadow dark:shadow-lg border border-gray-200 dark:border-[#4c566a] rounded-2xl p-4 md:p-6"
              >
                {/* Same row height as the front's tool row so the flip icon lands in the
                    identical spot - no moving a finger to flip back. */}
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-medium ${accent.text} ${accent.badge}`}>
                    <span className={`w-2 h-2 rounded-full ${accent.dot}`} />
                    {typeLabel(question.word)}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-gray-100 dark:bg-[#2e3440] text-gray-600 dark:text-[#81a1c1]">
                      JLPT {question.word.level}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFlipped(false)}
                      title="Flip card - back to the question (F)"
                      aria-label="Flip card back to the question"
                      className={ICON_BTN}
                    >
                      <ArrowsRightLeftIcon className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 flex flex-col items-center justify-center text-center py-4">
                  <div className="flex items-center justify-center gap-1 mb-2">
                    <div lang="ja" className="conj-verb conj-word text-5xl md:text-6xl font-semibold text-gray-900 dark:text-[#eceff4] leading-tight">
                      <Furigana kanji={question.word.kanji} kana={question.word.kana} show={furigana} />
                    </div>
                    <button
                      type="button"
                      onClick={() => playAudio(audioKeyWord(question.word))}
                      title="Listen to pronunciation"
                      aria-label="Listen to pronunciation"
                      className={ICON_BTN}
                    >
                      <SpeakerWaveIcon className="w-6 h-6" />
                    </button>
                  </div>
                  {/* The reading shows once: as furigana, or here when furigana is off. */}
                  {!furigana && question.word.kanji !== question.word.kana && (
                    <div lang="ja" className="text-base text-gray-500 dark:text-[#81a1c1] mb-1">{question.word.kana}</div>
                  )}
                  <div className="text-lg text-gray-700 dark:text-[#d8dee9] mb-3">{question.word.meaning}</div>
                  <p className="max-w-sm text-sm text-gray-600 dark:text-[#81a1c1] leading-relaxed">{typeDescription(question.word)}</p>
                  <a
                    href={`/word-relations?word=${encodeURIComponent(question.word.kanji)}&language=Japanese`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 min-h-10 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                  >
                    <ShareIcon className="w-4 h-4" /> Word map →
                  </a>
                </div>

                <button type="button" onClick={() => setFlipped(false)} className={`${SECONDARY_BTN} mt-2 self-center min-h-10 px-4 text-sm`}>
                  <ArrowsRightLeftIcon className="w-4 h-4" /> Back to question
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Verdict + Next: pinned above the phone's bottom nav, so the next step is
            always one thumb away however long the explanation runs. */}
        {question && !roundDone && status !== "active" && (
          <div className="sticky bottom-[calc(56px+env(safe-area-inset-bottom)+8px)] lg:bottom-4 z-20 mt-3">
            <div className="flex items-center gap-3 rounded-2xl border border-gray-200 dark:border-[#4c566a] bg-white/95 dark:bg-[#3b4252]/95 backdrop-blur shadow-lg pl-4 pr-2 py-2">
              <span
                className={`flex-1 min-w-0 flex items-center gap-2 text-sm font-medium ${
                  status === "correct" ? "text-green-700 dark:text-[#a3be8c]" : "text-gray-700 dark:text-[#eceff4]"
                }`}
              >
                {status === "correct" ? (
                  <CheckCircleIcon className="w-5 h-5 shrink-0" />
                ) : revealed ? (
                  <ForwardIcon className="w-5 h-5 shrink-0 text-gray-500 dark:text-[#81a1c1]" />
                ) : (
                  <XCircleIcon className="w-5 h-5 shrink-0 text-red-500 dark:text-[#bf616a]" />
                )}
                <span className="truncate">{verdictText}</span>
              </span>
              <button
                ref={nextBtnRef}
                type="button"
                onClick={advance}
                className="relative overflow-hidden inline-flex items-center justify-center gap-1.5 min-h-11 px-5 rounded-xl font-medium text-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] dark:focus-visible:ring-offset-[#3b4252]"
              >
                {status === "correct" && quizSettings.autoAdvance && !showTable && (
                  <span key={question.word.kanji + question.form.id} aria-hidden="true" className="conj-fill absolute inset-y-0 left-0 bg-white/20" />
                )}
                <span className="relative inline-flex items-center gap-1.5">
                  Next <ArrowRightIcon className="w-4 h-4" />
                </span>
              </button>
            </div>
          </div>
        )}
        {/* Screen readers hear only the verdict and the reason, not the whole card. */}
        <p role="status" aria-live="polite" className="sr-only">
          {question && status !== "active"
            ? `${verdictText}.${status === "wrong" ? ` The answer is ${answerText}.` : ""}${diag ? ` ${diag.message}` : ""}`
            : ""}
        </p>

        {!roundDone && mode !== "type" && (
          <p className="hidden sm:block mt-4 text-center text-xs text-gray-500 dark:text-[#81a1c1]">
            1-4 answer · H hint · Shift+R reveal · T table · F flip · Enter next
          </p>
        )}

        <CheatSheet />
      </main>

      {showSettings && (
        <SettingsSheet
          settings={settings}
          onChange={updateSettings}
          weakVerbCount={weakVerbs.length}
          weakFocus={focus === "weak"}
          onToggleWeakFocus={() => setFocus((f) => f === "weak" ? null : "weak")}
          myVerbCount={ownVerbs.length}
          myFocus={focus === "mine"}
          onToggleMyFocus={() => setFocus((f) => f === "mine" ? null : "mine")}
          weakSpots={weakSpots}
          mastered={masteredCombos}
          total={totalCombos}
          onApply={() => {
            setShowSettings(false);
            userAdvancedRef.current = true;
            startRound(settingsRef.current);
          }}
          onReset={resetProgress}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showTable && question && (
        <TableModal
          word={question.word}
          currentForm={question.form.id}
          furigana={furigana}
          onClose={closeTable}
          onPlay={() => playAudio(audioKeyWord(question.word))}
        />
      )}

      {/* Level-up celebration toast */}
      {levelUp !== null && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[60] conj-pop" role="status">
          <div className="flex items-center gap-2 px-5 py-3 rounded-2xl shadow-lg bg-indigo-600 dark:bg-[#5e81ac] text-white font-medium">
            <SparklesIcon className="w-5 h-5" />
            Level up! You&apos;re now Level {levelUp}
          </div>
        </div>
      )}
    </div>
  );
}

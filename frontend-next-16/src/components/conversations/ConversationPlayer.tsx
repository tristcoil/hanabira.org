"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AcademicCapIcon,
  ArrowPathIcon,
  BoltIcon,
  BookOpenIcon,
  ChatBubbleLeftRightIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  EyeSlashIcon,
  LightBulbIcon,
  LockClosedIcon,
  MusicalNoteIcon,
  PlayIcon,
  SpeakerWaveIcon,
  SparklesIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  CONV_LANGS,
  ChoiceOption,
  ConvNode,
  ConversationScenario,
  Ending,
  RegisterLevel,
  VocabRef,
  audioPath,
  convLang,
  furiganaToRuby,
  grammarLinkTitle,
  stripFurigana,
} from "@/data/conversations/types";
import { htmlLang, type StudyLang } from "@/lib/studyLang";
import {
  loadConversationProgress,
  markStarted,
  pullConversationProgress,
  recordCompletion,
} from "./progress";
import { sendLexemeEncounters } from "@/features/knowledge/encounterSync";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import {
  bestFitScenario,
  type ConversationImage,
  type NextScenarioCandidate,
} from "@/data/conversationCatalog";
import { CheckCircleIcon, PlusCircleIcon } from "@heroicons/react/24/solid";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { mineWords, type MineItem } from "@/features/knowledge/mineWords";
import { useTapReader, countWords, LOGIN_REQUIRED } from "@/features/reading/useTapReader";
import { isJpContentToken } from "@/features/coverage/tokenKnowledge";
import WordStateDot from "@/components/knowledge/WordStateDot";
import KnownWordsCaption from "@/components/knowledge/KnownWordsCaption";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { TIER_META } from "@/features/knowledge/stateStyles";
import ReadingParagraph from "@/components/reading/ReadingParagraph";
import WordLookupPopover from "@/components/reading/WordLookupPopover";
import type { SegToken } from "@/utils/readingSegmentation";

type HistoryItem =
  | { type: "node"; id: string }
  | { type: "pick"; choiceId: string; optionIndex: number };

type Phase = "briefing" | "playing" | "debrief";

const RUBY_CLASSES =
  "[&_rt]:text-[0.55em] [&_rt]:font-normal [&_rt]:text-gray-500 dark:[&_rt]:text-[#81a1c1]";

/** The reading after a key word: 【kana】. */
function vocabReading(lang: StudyLang, v: VocabRef): React.ReactNode {
  switch (lang) {
    case "ja":
      return `【${v.reading}】`;
  }
}

/** A key word's clip. */
async function vocabAudio(lang: StudyLang, v: VocabRef): Promise<string> {
  switch (lang) {
    case "ja":
      return `/d-api/v1/audio/v_${encodeURIComponent(v.word)}.mp3`;
  }
}

/** The reading a mined key-word card stores. */
const MINE_READING: Record<StudyLang, (v: VocabRef) => string> = {
  ja: (v) => v.reading,
};

/** Extra fields a mined key-word card keeps. */
const MINE_EXTRAS: Record<StudyLang, (v: VocabRef) => Promise<Partial<MineItem>>> = {
  ja: async () => ({}),
};

const TONE_STYLES: Record<string, { label: string; classes: string }> = {
  polite: {
    label: "polite",
    classes:
      "bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]",
  },
  casual: {
    label: "casual",
    classes:
      "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]",
  },
  repair: {
    label: "repair phrase",
    classes:
      "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]",
  },
  confident: {
    label: "confident",
    classes:
      "bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]",
  },
  panic: {
    label: "panic",
    classes:
      "bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]",
  },
};

const ENDING_TYPE_STYLES: Record<string, string> = {
  smooth:
    "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]",
  scenic:
    "bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]",
  disaster: "bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]",
  secret:
    "bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]",
};

/** A line with its reading layer: furigana. */
function RubyText({
  text,
  showFurigana,
  className = "",
  lang = "ja",
}: {
  text: string;
  showFurigana: boolean;
  className?: string;
  lang?: StudyLang;
}) {
  const html = useMemo(
    () => showFurigana ? furiganaToRuby(text) : stripFurigana(text),
    [text, showFurigana]
  );
  
  return (
    <span
      lang={lang}
      className={`${className} ${RUBY_CLASSES}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function ContextCardPanel({
  title,
  body,
  onDismiss,
}: {
  title: string;
  body: string;
  onDismiss: () => void;
}) {
  return (
    <div className="mt-2 rounded-md p-3 bg-blue-50 dark:bg-[#5e81ac]/30 text-sm relative">
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
        aria-label="Dismiss context card"
        className="absolute top-2 right-2 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
      >
        <XMarkIcon className="w-4 h-4" />
      </button>
      <p className="text-sm font-semibold text-blue-700 dark:text-[#88c0d0] flex items-center mb-1">
        <LightBulbIcon className="w-4 h-4 mr-1.5 shrink-0" />
        {title}
      </p>
      <p className="text-sm text-gray-700 dark:text-[#d8dee9] pr-4">{body}</p>
    </div>
  );
}

export default function ConversationPlayer({
  scenario,
  nextScenario,
  nextCandidates,
  lineTokens,
  image,
}: {
  scenario: ConversationScenario;
  nextScenario?: { slug: string; title: string; heroEmoji: string };
  /** Every scenario of this language: the debrief prefers the best-fitting
   *  unfinished one over the catalog's next (signed in). */
  nextCandidates?: NextScenarioCandidate[];
  /** Ichiran segmentation per plain line text (Japanese): tappable lines. */
  lineTokens?: Record<string, SegToken[]>;
  /** Briefing hero photo; without one the briefing shows heroEmoji. */
  image?: ConversationImage;
}) {
  const [phase, setPhase] = useState<Phase>("briefing");
  const [register, setRegister] = useState<RegisterLevel>("survival");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null); // next unrevealed node
  const [typing, setTyping] = useState(false);
  const [finalEnding, setFinalEnding] = useState<Ending | null>(null);
  const [endingIsNew, setEndingIsNew] = useState(false);
  const [collectedEndings, setCollectedEndings] = useState<string[]>([]);
  const [dismissedCards, setDismissedCards] = useState<Set<string>>(new Set());
  const [missingAudio, setMissingAudio] = useState<Set<string>>(new Set());
  const [showFurigana, setShowFurigana] = useState(true);
  // One player for every study language: the reading layer, register
  // labels, stores and paths come from CONV_LANGS.
  const lang = convLang(scenario);
  const L = CONV_LANGS[lang];
  const META = L.registers;
  // Names are short and stored Simplified; the lang attribute picks the glyph shapes.
  const nameLang = htmlLang(lang);
  const [showRomaji, setShowRomaji] = useState(false);
  const [showEn, setShowEn] = useState(true);
  // Challenge mode hides translations AND the tone badges (which otherwise
  // hint at the "right" answer) - a comprehension test on any scenario.
  const [challenge, setChallenge] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [typingTwist, setTypingTwist] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Key vocabulary knows the learner: one read of the shared knowledge union
  // (live after any write, here or in another tab). Signed out: no dots, no
  // captions - the page reads as it always did.
  useUser();
  const { showToast } = useToast();
  const knowledge = useWordKnowledge(lang);
  const keyWords = useMemo(() => scenario.keyVocab.map((v) => v.word), [scenario.keyVocab]);
  const keyStates = useLexemeStates(keyWords, lang);
  const [minedWords, setMinedWords] = useState<Set<string>>(new Set());

  // SRS mining for key vocabulary, through the mining door (same deck the
  // reading miner writes to; every knowledge cache hears about it).
  const mineVocab = useCallback(
    async (v: VocabRef) => {
      let idToken = "";
      try {
        idToken = pickBestToken(await fetchTokensCached());
      } catch {
        /* signed out */
      }
      const extras = await MINE_EXTRAS[lang](v);
      const res = await mineWords([{ word: v.word, reading: MINE_READING[lang](v), meaning: v.gloss, ...extras }], {
        lang,
        sTag: "conversation",
        idToken,
        skipTracked: knowledge,
      });
      if (res.login) {
        showToast({
          type: "info",
          message: "Not ready yet",
          description: "Please try again in a moment.",
        });
      } else if (res.failed.length) {
        showToast({
          type: "error",
          message: "Could not add the word",
          description: "Please try again.",
        });
      } else {
        setMinedWords((prev) => new Set(prev).add(v.word));
        showToast({
          type: "success",
          message: res.tracked.length ? `"${v.word}" is already tracked` : `"${v.word}" added`,
          description: res.tracked.length ? "It is already in your learning words." : "Added to your mining flashcards (SRS).",
        });
      }
    },
    [showToast, lang, knowledge]
  );

  // Tappable lines (Japanese, segmented server-side): the tap-reader kit for
  // lookups, the Known / Add / Mine doors and the word card's state chip.
  const reader = useTapReader({ lang, source: "conversation", sTag: "conversation" });
  const [lookupToken, setLookupToken] = useState<SegToken | null>(null);
  const [lookupLine, setLookupLine] = useState("");
  const doorFailed = useCallback(
    (e: unknown, loginText: string, message: string) => {
      if (e instanceof Error && e.message === LOGIN_REQUIRED) {
        showToast({ type: "info", message: "Not ready yet", description: loginText });
      } else {
        showToast({ type: "error", message, description: "Please try again." });
      }
    },
    [showToast]
  );
  const addTapped = useCallback(
    async (word: { text: string; reading: string; kana: string }) => {
      try {
        await reader.actions.add({ text: word.text, kana: word.kana });
        showToast({ type: "success", message: "Added to vocabulary", description: `${word.text} (${word.reading})` });
      } catch (e) {
        doorFailed(e, "Please try again in a moment.", "Could not add word");
        throw e;
      }
    },
    [reader.actions, showToast, doorFailed]
  );
  const knownTapped = useCallback(
    async (token: SegToken) => {
      try {
        await reader.actions.markKnown(token);
      } catch (e) {
        doorFailed(e, "Please try again in a moment.", "Could not mark the word");
        throw e;
      }
    },
    [reader.actions, doorFailed]
  );
  const mineTapped = useCallback(
    async (token: SegToken) => {
      try {
        await reader.actions.mine(token, lookupLine);
        showToast({
          type: "success",
          message: `"${token.dict || token.text}" mined`,
          description: "Added to your mining flashcards (SRS).",
        });
      } catch (e) {
        doorFailed(e, "Please try again in a moment.", "Could not mine the word");
        throw e;
      }
    },
    [reader.actions, lookupLine, showToast, doorFailed]
  );

  const graph = scenario.variants[register];
  const nodeById = useMemo(() => {
    const m = new Map<string, ConvNode>();
    graph.nodes.forEach((n) => m.set(n.id, n));
    return m;
  }, [graph]);
  const learnerId =
    scenario.characters.find((c) => c.isLearner)?.id ?? "you";
  const charById = useMemo(
    () => new Map(scenario.characters.map((c) => [c.id, c])),
    [scenario.characters]
  );

  // Minimum remaining beats from each node to any ending - drives the
  // (approximate) progress bar. Multi-source reverse BFS from ending nodes.
  const distToEnding = useMemo(() => {
    const rev = new Map<string, string[]>();
    const push = (from: string, to: string) => {
      const arr = rev.get(to) || [];
      arr.push(from);
      rev.set(to, arr);
    };
    const dist = new Map<string, number>();
    const queue: string[] = [];
    for (const n of graph.nodes) {
      if (n.kind === "choice") n.options.forEach((o) => push(n.id, o.next));
      else if (n.kind !== "ending") push(n.id, n.next);
      else {
        dist.set(n.id, 0);
        queue.push(n.id);
      }
    }
    while (queue.length) {
      const id = queue.shift()!;
      for (const from of rev.get(id) || []) {
        if (!dist.has(from)) {
          dist.set(from, dist.get(id)! + 1);
          queue.push(from);
        }
      }
    }
    return dist;
  }, [graph]);

  const playSrc = useCallback((key: string, src: string) => {
    audioRef.current?.pause();
    const audio = new Audio(src);
    audioRef.current = audio;
    audio.onerror = () =>
      setMissingAudio((prev) => new Set(prev).add(key));
    audio.play().catch(() => {});
  }, []);

  // Missing-audio keys include the register: the same node id exists in both
  // variants, and a 404 in one register must not hide the other's button.
  const playAudio = useCallback(
    (nodeId: string) =>
      playSrc(`${register}:${nodeId}`, audioPath(scenario.slug, register, nodeId, lang)),
    [playSrc, scenario.slug, lang, register]
  );

  const phaseRef = useRef<Phase>("briefing");
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const progress = loadConversationProgress()[scenario.slug];
    if (progress) {
      setCollectedEndings(progress.endings);
      if (progress.lastRegister === "natural") setRegister("natural");
    }
    // Merge the account copy (signed-in users): endings collected on another
    // device appear here. Register only applies while still on the briefing
    // screen - never yank it mid-conversation.
    let cancelled = false;
    pullConversationProgress().then((merged) => {
      if (cancelled) return;
      const p = merged?.[scenario.slug];
      if (!p) return;
      setCollectedEndings(p.endings);
      if (p.lastRegister === "natural" && phaseRef.current === "briefing") {
        setRegister("natural");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [scenario.slug]);

  // §5.2 producer: finishing a conversation records one encounter batch,
  // once per slug per session - the words of the lines actually revealed
  // (dictionary forms only) when the lines are segmented, else the key
  // vocabulary the debrief shows.
  useEffect(() => {
    if (phase !== "debrief") return;
    const lineWords: string[] = [];
    for (const h of history) {
      if (h.type !== "node") continue;
      const node = nodeById.get(h.id);
      if (node?.kind !== "line") continue;
      for (const t of lineTokens?.[stripFurigana(node.jp)] ?? []) if (isJpContentToken(t)) lineWords.push(t.dict || t.text);
    }
    const guardKey = `convEncounters:${scenario.slug}`;
    try {
      if (sessionStorage.getItem(guardKey)) return;
      // Claimed before the request: a re-run effect cannot send twice.
      sessionStorage.setItem(guardKey, "pending");
    } catch {
      return; // storage blocked - don't risk duplicate sends
    }
    void sendLexemeEncounters({
      lang: L.encounterLang,
      source: "conversation",
      contentId: `conversation:${scenario.slug}`,
      contentTitle: scenario.title,
      words: lineWords.length ? countWords(lineWords) : scenario.keyVocab.map((v) => [v.word, 1]),
    }).then((sent) => {
      try {
        if (sent) sessionStorage.setItem(guardKey, "1");
        else sessionStorage.removeItem(guardKey);
      } catch {
        /* ignore */
      }
    });
    // history/nodeById: read once when the debrief opens (the guard stops repeats)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, scenario.slug, scenario.title, scenario.keyVocab]);

  useEffect(
    () => () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      audioRef.current?.pause();
    },
    []
  );

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "end",
    });
  }, [history, typing, cursor]);

  const finish = useCallback(
    (endingId: string, picks: HistoryItem[]) => {
      let awarded = endingId;
      const secret = scenario.secretEnding;
      if (secret && endingId === secret.upgradedFrom) {
        const pickItems = picks.filter(
          (h): h is Extract<HistoryItem, { type: "pick" }> => h.type === "pick"
        );
        let repairs = 0;
        const allRepair = pickItems.every((p) => {
          const choice = nodeById.get(p.choiceId);
          if (!choice || choice.kind !== "choice") return true;
          const hasRepair = choice.options.some((o) => o.tone === "repair");
          if (!hasRepair) return true;
          const isRepair = choice.options[p.optionIndex]?.tone === "repair";
          if (isRepair) repairs++;
          return isRepair;
        });
        if (allRepair && repairs > 0) awarded = secret.endingId;
      }
      // Fall back to the first ending rather than dead-ending the player on a
      // malformed ending id (cursor is already null at this point).
      const ending =
        scenario.endings.find((e) => e.id === awarded) ?? scenario.endings[0];
      if (!ending) return;
      setEndingIsNew(!collectedEndings.includes(awarded));
      const all = recordCompletion(scenario.slug, awarded, register);
      setCollectedEndings(all[scenario.slug]?.endings ?? [awarded]);
      setFinalEnding(ending);
      setPhase("debrief");
    },
    [scenario, nodeById, register, collectedEndings]
  );

  const reveal = useCallback(
    (id: string, prevHistory: HistoryItem[]) => {
      const node = nodeById.get(id);
      if (!node) return;
      if (node.kind === "ending") {
        finish(node.endingId, prevHistory);
        return;
      }
      if (node.kind === "choice") {
        setCursor(id);
        return;
      }
      const isNpcLine = node.kind === "line" && node.speaker !== learnerId;
      const commit = () => {
        setTyping(false);
        setTypingTwist(false);
        setHistory([...prevHistory, { type: "node", id }]);
        setCursor(node.next);
        if (node.kind === "line" && autoPlay) playAudio(node.id);
      };
      if (isNpcLine) {
        // "Typing" pause scaled to how much the speaker has to say; the
        // twist beat holds a little longer for tension.
        const delay =
          Math.min(1400, Math.max(450, 350 + stripFurigana(node.jp).length * 16)) +
          (node.isTwist ? 650 : 0);
        setTyping(true);
        setTypingTwist(!!node.isTwist);
        typingTimer.current = setTimeout(commit, delay);
      } else {
        commit();
      }
    },
    [nodeById, learnerId, finish, autoPlay, playAudio]
  );

  const start = () => {
    markStarted(scenario.slug);
    setPhase("playing");
    setHistory([]);
    setFinalEnding(null);
    reveal(graph.start, []);
  };

  const restart = () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    setTyping(false);
    setHistory([]);
    setCursor(null);
    setFinalEnding(null);
    setDismissedCards(new Set());
    setPhase("briefing");
  };

  // "Replay at <register>" restarts the conversation *after* the register
  // state lands, so the first revealed line uses the new register's audio.
  const replayAfterSwitch = useRef(false);
  useEffect(() => {
    if (replayAfterSwitch.current) {
      replayAfterSwitch.current = false;
      start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register]);

  const cursorNode = cursor ? nodeById.get(cursor) : undefined;
  const awaitingChoice = cursorNode?.kind === "choice";
  const canContinue =
    phase === "playing" && !typing && !!cursorNode && !awaitingChoice;

  const advance = useCallback(() => {
    if (!canContinue || !cursor) return;
    reveal(cursor, history);
  }, [canContinue, cursor, history, reveal]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") {
        // Let focused buttons/links handle their own activation - otherwise
        // Space would both toggle the focused control AND advance the story.
        const target = e.target as HTMLElement | null;
        if (target?.closest('button, a, input, select, textarea, summary, [role="button"]'))
          return;
        if (canContinue) {
          e.preventDefault();
          advance();
        }
      } else if (
        awaitingChoice &&
        cursorNode?.kind === "choice" &&
        /^[1-9]$/.test(e.key)
      ) {
        const idx = Number(e.key) - 1;
        const option = cursorNode.options[idx];
        if (option) {
          e.preventDefault();
          pick(cursorNode.id, idx, option);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const pick = (choiceId: string, optionIndex: number, option: ChoiceOption) => {
    const newHistory: HistoryItem[] = [
      ...history,
      { type: "pick", choiceId, optionIndex },
    ];
    setHistory(newHistory);
    setCursor(null);
    reveal(option.next, newHistory);
  };

  const switchRegister = (r: RegisterLevel) => {
    if (r === register) return;
    if (typingTimer.current) clearTimeout(typingTimer.current);
    setTyping(false);
    setRegister(r);
    // Node ids are identical across variants (enforced by validate-graphs),
    // so the transcript replays in the new register at the same position.
  };

  const stats = useMemo(() => {
    let lines = 0;
    let repairs = 0;
    let choices = 0;
    for (const h of history) {
      if (h.type === "node") lines++;
      else {
        choices++;
        const c = nodeById.get(h.choiceId);
        if (
          c?.kind === "choice" &&
          c.options[h.optionIndex]?.tone === "repair"
        )
          repairs++;
      }
    }
    return { lines, choices, repairs };
  }, [history, nodeById]);

  /* ---------- render helpers ---------- */

  const renderToggles = () => (
    <div className="flex items-center gap-1.5">
      {(
        [
          ...(L.ruby ? ([[L.ruby.glyph, L.ruby.label, showFurigana, () => setShowFurigana((v) => !v)]] as const) : []),
          ["Ａ", L.romanization, showRomaji, () => setShowRomaji((v) => !v)],
          ["英", "English", showEn, () => setShowEn((v) => !v)],
          [
            <MusicalNoteIcon key="i" className="w-4 h-4" />,
            "Auto-play audio",
            autoPlay,
            () => setAutoPlay((v) => !v),
          ],
          [
            <EyeSlashIcon key="i" className="w-4 h-4" />,
            "Challenge mode (hide translations and hints)",
            challenge,
            () => setChallenge((v) => !v),
          ],
        ] as [React.ReactNode, string, boolean, () => void][]
      ).map(([glyph, label, active, onClick]) => (
        <button
          key={label}
          onClick={onClick}
          aria-label={`Toggle ${label}`}
          aria-pressed={active}
          title={label}
          className={`w-9 h-9 flex items-center justify-center rounded-md text-sm font-medium transition-colors ${
            active
              ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0] border border-indigo-300 dark:border-[#5e81ac]"
              : "bg-white dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] border border-gray-300 dark:border-[#4c566a] hover:text-gray-600 dark:hover:text-[#88c0d0]"
          }`}
        >
          {glyph}
        </button>
      ))}
    </div>
  );

  const renderRegisterDial = (size: "sm" | "lg") => (
    <div
      className={`inline-flex rounded-md border border-gray-300 dark:border-[#4c566a] overflow-hidden ${
        size === "lg" ? "w-full" : ""
      }`}
      role="group"
      aria-label="Difficulty register"
    >
      {(Object.keys(META) as RegisterLevel[]).map((r) => (
        <button
          key={r}
          onClick={() => switchRegister(r)}
          aria-pressed={register === r}
          className={`${
            size === "lg" ? "flex-1 px-3 py-2" : "px-2.5 py-1"
          } text-xs font-medium transition-colors ${
            register === r
              ? "bg-indigo-600 dark:bg-[#5e81ac] text-white"
              : "bg-white dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          }`}
        >
          {META[r].label}
          <span className="hidden sm:inline"> · {META[r].jlpt}</span>
        </button>
      ))}
    </div>
  );

  const renderLineBubble = (node: Extract<ConvNode, { kind: "line" }>) => {
    const isLearner = node.speaker === learnerId;
    const character = charById.get(node.speaker);
    return (
      <div key={`${register}-${node.id}`} className={`flex ${isLearner ? "justify-end" : "justify-start"}`}>
        <div className={`max-w-[85%] sm:max-w-[75%] ${isLearner ? "items-end" : "items-start"}`}>
          <div className="flex items-center gap-1.5 mb-1 text-xs text-gray-500 dark:text-[#81a1c1]">
            {!isLearner && <span aria-hidden="true">{character?.emoji}</span>}
            <span>
              <span lang={nameLang}>{character?.nameJp}</span>{" "}
              <span className="text-gray-400 dark:text-[#81a1c1]">
                · {character?.nameEn}
              </span>
            </span>
            {node.isTwist && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]">
                <BoltIcon className="w-3 h-3 mr-0.5" />
                The Twist
              </span>
            )}
          </div>
          <div
            className={`rounded-lg px-4 py-3 shadow-sm ${
              node.isTwist
                ? "bg-yellow-50 dark:bg-[#ebcb8b]/30 border border-yellow-200 dark:border-[#ebcb8b]/40"
                : isLearner
                ? "bg-indigo-50 dark:bg-[#5e81ac]/30"
                : "bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a]"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              {lineTokens?.[stripFurigana(node.jp)] ? (
                <div
                  className="min-w-0"
                  onClick={(e) => {
                    // a tapped word opens its card; the rest of the line still advances
                    if ((e.target as HTMLElement).closest('[role="button"]')) e.stopPropagation();
                  }}
                >
                  <ReadingParagraph
                    text={stripFurigana(node.jp)}
                    furiganaHtml={showFurigana ? furiganaToRuby(node.jp) : undefined}
                    tokens={lineTokens[stripFurigana(node.jp)]}
                    furiganaMode={showFurigana ? "all" : "none"}
                    userLevel={5}
                    tapWords
                    onWordTap={(t) => {
                      setLookupLine(stripFurigana(node.jp));
                      setLookupToken(t);
                    }}
                    className={`text-lg leading-relaxed text-gray-900 dark:text-[#eceff4] ${RUBY_CLASSES}`}
                  />
                </div>
              ) : (
                <p className="text-lg leading-relaxed text-gray-900 dark:text-[#eceff4]">
                  <RubyText text={node.jp} showFurigana={showFurigana} lang={lang} />
                </p>
              )}
              {!missingAudio.has(`${register}:${node.id}`) && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    playAudio(node.id);
                  }}
                  aria-label="Play audio"
                  className="shrink-0 p-2.5 -m-1.5 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                >
                  <SpeakerWaveIcon className="w-4 h-4" />
                </button>
              )}
            </div>
            {showRomaji && (
              <p className="mt-1 text-xs text-gray-400 dark:text-[#81a1c1]">
                {node.romaji}
              </p>
            )}
            {showEn && !challenge && (
              <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                {node.en}
              </p>
            )}
            {node.note && (
              <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1] flex items-start">
                <AcademicCapIcon className="w-3.5 h-3.5 mr-1 mt-0.5 shrink-0" />
                <span>{node.note}</span>
              </p>
            )}
          </div>
          {node.contextCard && !dismissedCards.has(node.id) && (
            <ContextCardPanel
              title={node.contextCard.title}
              body={node.contextCard.body}
              onDismiss={() =>
                setDismissedCards((prev) => new Set(prev).add(node.id))
              }
            />
          )}
        </div>
      </div>
    );
  };

  const renderNarration = (node: Extract<ConvNode, { kind: "narration" }>) => (
    <div key={`${register}-${node.id}`} className="flex justify-center">
      <div className="max-w-prose w-full">
        <p className="text-sm italic text-gray-500 dark:text-[#81a1c1] text-center px-4 py-2 bg-gray-50 dark:bg-[#2e3440] rounded-md">
          {node.en}
        </p>
        {node.contextCard && !dismissedCards.has(node.id) && (
          <ContextCardPanel
            title={node.contextCard.title}
            body={node.contextCard.body}
            onDismiss={() =>
              setDismissedCards((prev) => new Set(prev).add(node.id))
            }
          />
        )}
      </div>
    </div>
  );

  const renderPick = (item: Extract<HistoryItem, { type: "pick" }>) => {
    const choice = nodeById.get(item.choiceId);
    if (!choice || choice.kind !== "choice") return null;
    const option = choice.options[item.optionIndex];
    if (!option) return null;
    const tone =
      !challenge && option.tone ? TONE_STYLES[option.tone] : undefined;
    return (
      <div
        key={`${register}-${item.choiceId}-${item.optionIndex}`}
        className="flex justify-end"
      >
        <div className="max-w-[85%] sm:max-w-[75%]">
          <div className="flex items-center justify-end gap-1.5 mb-1 text-xs text-gray-500 dark:text-[#81a1c1]">
            <span lang={nameLang}>{charById.get(choice.speaker)?.nameJp}</span>
            {tone && (
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${tone.classes}`}
              >
                {tone.label}
              </span>
            )}
          </div>
          <div className="rounded-lg px-4 py-3 shadow-sm bg-indigo-50 dark:bg-[#5e81ac]/30">
            <p className="text-lg leading-relaxed text-gray-900 dark:text-[#eceff4]">
              <RubyText text={option.jp} showFurigana={showFurigana} lang={lang} />
            </p>
            {showRomaji && (
              <p className="mt-1 text-xs text-gray-400 dark:text-[#81a1c1]">
                {option.romaji}
              </p>
            )}
            {showEn && !challenge && (
              <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                {option.en}
              </p>
            )}
          </div>
          {option.feedback && (
            <p className="mt-1.5 text-xs italic text-gray-500 dark:text-[#81a1c1] border-l-2 border-indigo-300 dark:border-[#5e81ac] pl-2">
              {option.feedback}
            </p>
          )}
        </div>
      </div>
    );
  };

  const renderChoice = (node: Extract<ConvNode, { kind: "choice" }>) => (
    <div className="mt-2">
      <p className="text-xs font-semibold text-gray-500 dark:text-[#81a1c1] uppercase tracking-wide mb-2 text-center">
        Your move
      </p>
      <div className="space-y-2">
        {node.options.map((option, i) => {
          const tone =
      !challenge && option.tone ? TONE_STYLES[option.tone] : undefined;
          return (
            <button
              key={i}
              onClick={() => pick(node.id, i, option)}
              className="w-full text-left px-4 py-3 rounded-lg border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] hover:border-indigo-400 dark:hover:border-[#5e81ac] transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-base leading-relaxed text-gray-900 dark:text-[#eceff4]">
                  <RubyText text={option.jp} showFurigana={showFurigana} lang={lang} />
                </p>
                {tone && (
                  <span
                    className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${tone.classes}`}
                  >
                    {tone.label}
                  </span>
                )}
              </div>
              {showRomaji && (
                <p className="mt-1 text-xs text-gray-400 dark:text-[#81a1c1]">
                  {option.romaji}
                </p>
              )}
              {showEn && !challenge && (
                <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                  {option.en}
                </p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderHistory = () =>
    history.map((item) => {
      if (item.type === "pick") return renderPick(item);
      const node = nodeById.get(item.id);
      if (!node) return null;
      if (node.kind === "line") return renderLineBubble(node);
      if (node.kind === "narration") return renderNarration(node);
      return null;
    });

  // The tapped word's card (fixed bottom sheet; lines are tappable while
  // playing and in the debrief's transcript).
  const lookupCard = lineTokens ? (
    <WordLookupPopover
      token={lookupToken}
      onClose={() => setLookupToken(null)}
      onAddWord={addTapped}
      onKnown={knownTapped}
      onMine={mineTapped}
      onOpen={reader.onWordOpen}
      lang={lang}
      knowledge={reader.chipFor(lookupToken)}
      leech={reader.isLeech(lookupToken)}
    />
  ) : null;

  /* ---------- screens ---------- */

  if (phase === "briefing") {
    const meta = (
      <>
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-blue-50 dark:bg-[#5e81ac]/30 text-gray-700 dark:text-[#d8dee9]">
          {scenario.jlptBand}
        </span>
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-gray-700 dark:text-[#d8dee9]">
          ~{scenario.estMinutes} min
        </span>
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-purple-50 dark:bg-[#b48ead]/30 text-gray-700 dark:text-[#d8dee9]">
          {collectedEndings.length}/{scenario.endings.length} endings
        </span>
        <KnownWordsCaption words={keyWords} lang={lang} noun="key words" className="self-center" />
      </>
    );
    const briefingBody = (
      <>
        <div className="rounded-md p-4 bg-blue-50 dark:bg-[#5e81ac]/30 mb-6">
          <p className="text-sm font-semibold text-blue-700 dark:text-[#88c0d0] flex items-center mb-1">
            <BookOpenIcon className="w-4 h-4 mr-1.5" />
            Briefing: {scenario.briefing.title}
          </p>
          <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
            {scenario.briefing.body}
          </p>
        </div>
        <div className="mb-6">
          <p className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">
            Cast
          </p>
          <div className="flex flex-wrap gap-2">
            {scenario.characters.map((c) => (
              <span
                key={c.id}
                className="flex items-center bg-gray-50 dark:bg-[#2e3440] rounded-md px-3 py-2"
              >
                <span className="text-xl mr-2" aria-hidden="true">
                  {c.emoji}
                </span>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">
                  <span lang={nameLang}>{c.nameJp}</span>{" "}
                  <span className="text-gray-400 dark:text-[#81a1c1]">
                    ({c.nameEn})
                  </span>
                </span>
              </span>
            ))}
          </div>
        </div>
        <div className="mb-6">
          <p className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] mb-2">
            Difficulty register
          </p>
          {renderRegisterDial("lg")}
          <p className="mt-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">
            {META[register].blurb} You can switch mid-conversation
            - same scene, different {L.name}.
          </p>
        </div>
        <button
          onClick={start}
          className="inline-flex items-center px-4 py-2 text-sm font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] transition-colors"
        >
          <PlayIcon className="w-4 h-4 mr-1.5" />
          Start conversation
        </button>
      </>
    );

    if (image) {
      return (
        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="relative h-44 sm:h-64">
            <Image
              src={image.src}
              alt={image.alt}
              fill
              priority
              sizes="(min-width: 896px) 896px, 100vw"
              className="object-cover saturate-[.85] dark:brightness-[.8]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent"
            />
            <div className="absolute inset-x-0 bottom-0 px-4 pb-4 sm:px-6 sm:pb-5">
              <div lang={nameLang} className="text-2xl sm:text-3xl font-bold text-white">
                {scenario.titleJp}
              </div>
              <div className="mt-1 max-w-2xl text-sm text-white/85">{scenario.setting}</div>
            </div>
            <a
              href={image.creditUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute top-2 right-2 px-1.5 py-0.5 rounded text-[10px] bg-black/30 text-white/80 hover:text-white transition-colors"
            >
              {image.credit}
            </a>
          </div>
          <div className="px-4 py-5 sm:p-6">
            <div className="mb-4 flex flex-wrap gap-2">{meta}</div>
            {briefingBody}
          </div>
        </div>
      );
    }

    return (
      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3">
          <div className="md:col-span-1 flex flex-col items-center justify-center bg-gray-50 dark:bg-[#2e3440] p-6">
            <div className="text-8xl mb-4" aria-hidden="true">
              {scenario.heroEmoji}
            </div>
            <div className="text-lg text-center font-medium text-gray-900 dark:text-[#eceff4]">
              {scenario.titleJp}
            </div>
            <div className="mt-1 text-sm text-center text-gray-600 dark:text-[#d8dee9]">
              {scenario.setting}
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">{meta}</div>
          </div>
          <div className="md:col-span-2 px-4 py-5 sm:p-6">{briefingBody}</div>
        </div>
      </div>
    );
  }

  if (phase === "debrief" && finalEnding) {
    const typeStyle = ENDING_TYPE_STYLES[finalEnding.type];
    // Up next: the unfinished scenario whose key words the learner knows
    // best (signed in), else the catalog's next one.
    const progressMap = loadConversationProgress();
    const fitNext =
      knowledge && nextCandidates
        ? bestFitScenario(
            nextCandidates,
            scenario.slug,
            (w) => knowledge.known.has(w),
            (slug) => (progressMap[slug]?.completions ?? 0) > 0
          )
        : null;
    const upNext = fitNext ?? nextScenario;
    const keyKnown = keyStates.ready ? keyStates.counts.known : null;
    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="flex flex-col items-center text-center px-4 py-8 sm:p-10">
            <div className="text-7xl mb-3" aria-hidden="true">
              {finalEnding.emoji}
            </div>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${typeStyle}`}
            >
              {finalEnding.type === "secret" && (
                <SparklesIcon className="w-3.5 h-3.5 mr-1" />
              )}
              {finalEnding.type} ending{endingIsNew ? " · new!" : ""}
            </span>
            <h2 className="mt-2 text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
              {finalEnding.title}
            </h2>
            <p className="mt-2 max-w-xl text-sm text-gray-600 dark:text-[#d8dee9]">
              {finalEnding.description}
            </p>
            <div className="mt-6 w-full max-w-md grid grid-cols-3 gap-2 text-xs">
              <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                <span className="font-semibold dark:text-[#eceff4]">Lines:</span>{" "}
                <span className="dark:text-[#d8dee9]">{stats.lines}</span>
              </div>
              <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                <span className="font-semibold dark:text-[#eceff4]">Repairs:</span>{" "}
                <span className="dark:text-[#d8dee9]">{stats.repairs}</span>
              </div>
              <div className="bg-purple-50 dark:bg-[#b48ead]/30 p-2 rounded">
                <span className="font-semibold dark:text-[#eceff4]">Choices:</span>{" "}
                <span className="dark:text-[#d8dee9]">{stats.choices}</span>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button
                onClick={restart}
                className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
              >
                <ArrowPathIcon className="w-4 h-4 mr-1.5" />
                Try different choices
              </button>
              <button
                onClick={() => {
                  // Straight back into the conversation - "Replay" must not
                  // land on the briefing screen and demand a second click.
                  if (typingTimer.current) clearTimeout(typingTimer.current);
                  setTyping(false);
                  setCursor(null);
                  setDismissedCards(new Set());
                  replayAfterSwitch.current = true;
                  switchRegister(register === "survival" ? "natural" : "survival");
                }}
                className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
              >
                Replay at{" "}
                {META[register === "survival" ? "natural" : "survival"].label}
              </button>
              {upNext && (
                <Link
                  href={`${L.basePath}/${upNext.slug}`}
                  className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
                >
                  Next: {upNext.heroEmoji} {upNext.title}
                  <ChevronRightIcon className="w-4 h-4 ml-1" />
                </Link>
              )}
            </div>
          </div>
        </div>

        <details className="group bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <summary className="px-4 py-4 sm:px-6 cursor-pointer list-none [&::-webkit-details-marker]:hidden flex items-center justify-between hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors">
            <span className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <ChatBubbleLeftRightIcon className="w-5 h-5 mr-2" />
              Review the conversation
            </span>
            <ChevronDownIcon className="w-5 h-5 text-gray-400 dark:text-[#81a1c1] transform transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-4 py-5 sm:p-6 space-y-4 border-t border-gray-200 dark:border-[#4c566a]">
            {renderHistory()}
          </div>
        </details>

        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
            <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <SparklesIcon className="w-5 h-5 mr-2" />
              Endings collected · {collectedEndings.length}/
              {scenario.endings.length}
            </h3>
          </div>
          <div className="px-4 py-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {scenario.endings.map((e) => {
              const unlocked = collectedEndings.includes(e.id);
              const isSecret = e.type === "secret";
              return (
                <div
                  key={e.id}
                  className={`rounded-lg border p-3 ${
                    unlocked
                      ? "border-gray-200 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440]"
                      : "border-dashed border-gray-300 dark:border-[#4c566a] opacity-60"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-2xl" aria-hidden="true">
                      {unlocked ? e.emoji : isSecret ? "❓" : e.emoji}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-gray-900 dark:text-[#eceff4] flex items-center gap-1.5">
                        {unlocked ? e.title : isSecret ? "???" : e.title}
                        {!unlocked && (
                          <LockClosedIcon className="w-3.5 h-3.5 text-gray-400 dark:text-[#81a1c1]" />
                        )}
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium ${ENDING_TYPE_STYLES[e.type]}`}
                        >
                          {e.type}
                        </span>
                      </p>
                      <p className="text-xs text-gray-500 dark:text-[#81a1c1] mt-0.5">
                        {unlocked
                          ? e.description
                          : isSecret
                          ? "A hidden ending. Rumor says it favors those who ask the right questions…"
                          : "Not discovered yet - different choices lead here."}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
            <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <BoltIcon className="w-5 h-5 mr-2" />
              Survival toolkit from this scenario
            </h3>
          </div>
          <ul className="divide-y divide-gray-200 dark:divide-[#4c566a]">
            {scenario.survivalToolkit.map((p, i) => (
              <li key={i} className="px-4 py-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-base text-gray-900 dark:text-[#eceff4]">
                    <RubyText text={p.jp} showFurigana={showFurigana} lang={lang} />
                  </p>
                  <p className="text-xs text-gray-400 dark:text-[#81a1c1]">
                    {p.romaji} - {p.en}
                  </p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1] italic">
                    {p.whenToUse}
                  </p>
                </div>
                {!missingAudio.has(`tk${i}`) && (
                  <button
                    onClick={() => playSrc(`tk${i}`, audioPath(scenario.slug, "toolkit", `tk${i}`, lang))}
                    aria-label="Play phrase audio"
                    className="shrink-0 p-2.5 -m-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                  >
                    <SpeakerWaveIcon className="w-4 h-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
            <div>
              <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
                <BookOpenIcon className="w-5 h-5 mr-2" />
                Key vocabulary
              </h3>
              {keyKnown !== null && keyStates.counts.total > 0 && (
                <p className="mt-0.5 ml-7 text-xs text-gray-500 dark:text-[#81a1c1]">
                  You knew {keyKnown} of {keyStates.counts.total} key words
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1.5">
              {scenario.grammarLinks.map((g) => {
                const title = grammarLinkTitle(g);
                return (
                  <Link
                    key={g.label}
                    href={g.href}
                    className="inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                  >
                    {title && <GrammarStateDot title={title} lang={lang} />}
                    {g.label} →
                  </Link>
                );
              })}
            </div>
          </div>
          <div className="px-4 py-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {scenario.keyVocab.map((v) => {
              const state = keyStates.get(v.word);
              const tracked = state?.tier === "learning" || state?.tier === "known";
              return (
              <div
                key={v.word}
                className="flex items-center justify-between gap-2 bg-blue-50 dark:bg-[#5e81ac]/30 rounded-md px-3 py-2"
              >
                <div className="flex items-center min-w-0">
                  <WordStateDot word={v.word} lang={lang} state={state} dossier className="mr-2" />
                  <span lang={lang} className="shrink-0 whitespace-nowrap text-lg mr-2 text-gray-900 dark:text-[#eceff4]">
                    {v.word}
                  </span>
                  <span className="text-sm text-gray-600 dark:text-[#d8dee9]">
                    {vocabReading(lang, v)} {v.gloss}
                  </span>
                </div>
                <div className="flex items-center shrink-0">
                  {!missingAudio.has(`v-${v.word}`) && (
                    <button
                      onClick={() => {
                        void vocabAudio(lang, v).then((src) =>
                          src ? playSrc(`v-${v.word}`, src) : setMissingAudio((prev) => new Set(prev).add(`v-${v.word}`))
                        );
                      }}
                      aria-label={`Play audio for ${v.word}`}
                      className="p-2 -m-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                    >
                      <SpeakerWaveIcon className="w-4 h-4" />
                    </button>
                  )}
                  {minedWords.has(v.word) ? (
                    <span
                      className="p-2 -m-1 ml-1 text-green-500 dark:text-[#a3be8c]"
                      title="In your SRS deck"
                    >
                      <CheckCircleIcon className="w-4 h-4" />
                    </span>
                  ) : tracked && state ? (
                    <span
                      className={`p-2 -m-1 ml-1 ${TIER_META[state.tier].text}`}
                      title="Already tracked"
                      aria-label={`${v.word}: already tracked`}
                    >
                      <CheckCircleIcon className="w-4 h-4" />
                    </span>
                  ) : (
                    <button
                      onClick={() => mineVocab(v)}
                      aria-label={`Add ${v.word} to SRS flashcards`}
                      title="Add to SRS flashcards"
                      className="p-2 -m-1 ml-1 text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                    >
                      <PlusCircleIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </div>
        {lookupCard}
      </div>
    );
  }

  /* ---------- playing ---------- */

  const remaining = cursor ? distToEnding.get(cursor) ?? 0 : 0;
  const progressPct = Math.min(
    95,
    Math.round((history.length / Math.max(1, history.length + remaining)) * 100)
  );

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-3 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex flex-wrap items-center justify-between gap-2 sticky top-0 z-10 bg-white dark:bg-[#3b4252]">
        <div
          aria-hidden="true"
          className="absolute bottom-0 left-0 h-0.5 bg-indigo-500 dark:bg-[#88c0d0] transition-all duration-500"
          style={{ width: `${progressPct}%` }}
        />
        <div className="flex items-center gap-2 min-w-0">
          {image ? (
            <span className="relative w-8 h-8 shrink-0 rounded-full overflow-hidden" aria-hidden="true">
              <Image src={image.src} alt="" fill sizes="32px" className="object-cover saturate-[.85]" />
            </span>
          ) : (
            <span className="text-xl shrink-0" aria-hidden="true">
              {scenario.heroEmoji}
            </span>
          )}
          <span className="text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate hidden sm:block">
            {scenario.title}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 gap-y-2">
          {renderRegisterDial("sm")}
          {renderToggles()}
          <button
            onClick={restart}
            aria-label="Restart conversation"
            title="Restart"
            className="w-9 h-9 flex items-center justify-center rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            <ArrowPathIcon className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className="px-4 py-5 sm:p-6 space-y-4 min-h-[50vh] cursor-pointer"
        onClick={advance}
        aria-live="polite"
      >
        {renderHistory()}

        {typing && (
          <div className="flex justify-start">
            <div className="rounded-lg px-4 py-3 bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-sm">
              <span className="inline-flex gap-1">
                {[0, 150, 300].map((delay) => (
                  <span
                    key={delay}
                    className={`w-1.5 h-1.5 rounded-full animate-bounce motion-reduce:animate-none ${
                      typingTwist
                        ? "bg-yellow-500 dark:bg-[#ebcb8b]"
                        : "bg-gray-400 dark:bg-[#81a1c1]"
                    }`}
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </span>
            </div>
          </div>
        )}

        {awaitingChoice &&
          cursorNode?.kind === "choice" &&
          renderChoice(cursorNode)}

        {canContinue && (
          <div className="flex justify-center pt-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                advance();
              }}
              className="inline-flex items-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
            >
              Continue
              <ChevronRightIcon className="w-4 h-4 ml-1" />
            </button>
          </div>
        )}
        {history.length <= 1 && !typing && (canContinue || awaitingChoice) && (
          <p className="text-center text-xs text-gray-400 dark:text-[#81a1c1]">
            Tap anywhere or press Space to continue · number keys 1–3 answer
            choices
          </p>
        )}
        <div ref={bottomRef} />
      </div>
      {lookupCard}
    </div>
  );
}

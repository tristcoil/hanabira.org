"use client";

/**
 * Knowledge-constrained conversation (BEST_ON_MARKET_INSIGHTS §3).
 *
 * The whole market is input-only, and the apps that do offer output have no
 * idea what the learner knows - so they either overshoot into noise or
 * undershoot into baby talk. Hanabira has the one ingredient that fixes it: a
 * per-user vocabulary profile. This screen hands that profile to the partner
 * as a hard constraint, and the server verifies each reply against it.
 *
 * Bonsai: the partner's current line is the only element with visual weight.
 * Translation, the word list, and the scenario picker are all deferred.
 *
 * Knowledge (Knowledge Everywhere T-PRACTICECHAT): partner lines are
 * segmented by ichiran and tappable through the tap-reader kit (lookups,
 * Known / Add / Mine, the word card's state chip). The partner's i+1 words
 * are words you are already learning, so they show as learning chips that
 * open the dossier; only words above your level offer an add, through the
 * mining door (mineWords, which every knowledge cache hears). One grammar
 * point you are learning (due first) rides along as the partner's target and
 * as one quiet header chip; when your reply uses it, that counts as practice.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@/lib/localUser";
import {
  SpeakerWaveIcon,
  EyeIcon,
  EyeSlashIcon,
  PaperAirplaneIcon,
  ArrowPathIcon,
  ShieldCheckIcon,
  PlusCircleIcon,
  CheckIcon,
} from "@heroicons/react/24/outline";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { getKnownWords } from "@/features/coverage/knownWords";
import { isJpContentToken } from "@/features/coverage/tokenKnowledge";
import { sendLexemeEncounters } from "@/features/knowledge/encounterSync";
import { invalidateGrammarStatus } from "@/features/knowledge/grammarStatus";
import { mineWords } from "@/features/knowledge/mineWords";
import { TIER_META } from "@/features/knowledge/stateStyles";
import {
  fetchGrammarStatus,
  GRAMMAR_PTAG_PREFIX,
  type GrammarPointStatus,
  type GrammarStatus,
} from "@/features/knowledge/grammarStatus";
import { lookupGlosses } from "@/features/readiness/lookup";
import { dictKana } from "@/features/reading/dictKana";
import { useTapReader, LOGIN_REQUIRED } from "@/features/reading/useTapReader";
import { slimIchiranParagraph, type SegToken } from "@/utils/readingSegmentation";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { API_LANG } from "@/lib/studyLang";
import { useToast } from "@/components/ui/ToastProvider";
import { useDossier } from "@/components/knowledge/DossierProvider";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import ReadingParagraph from "@/components/reading/ReadingParagraph";
import WordLookupPopover from "@/components/reading/WordLookupPopover";

interface Turn {
  /** Stable key: segmentation and grammar checks land on the turn later. */
  id: number;
  role: "partner" | "learner";
  text: string;
  english?: string;
  newWordsUsed?: string[];
  verified?: boolean;
  violations?: string[];
  /** Partner lines: ichiran segmentation (absent until it arrives or when it fails). */
  seg?: SegToken[];
  /** Learner lines: the target grammar point this reply used. */
  usedGrammar?: string;
}

const SCENARIOS = [
  { id: "cafe", label: "At a café", prompt: "ordering and chatting at a small café" },
  { id: "friend", label: "Catching up", prompt: "catching up with a friend you have not seen in a while" },
  { id: "station", label: "At the station", prompt: "asking for help at a train station" },
  { id: "shop", label: "Shopping", prompt: "buying something in a shop and asking about it" },
  { id: "free", label: "Anything", prompt: "a relaxed everyday chat" },
];

/** Words in progress are the natural i+1 candidates for the partner to use. */
const NEW_WORD_BUDGET = 6;

/**
 * The grammar points the partner can model: Japanese (JLPT_) points that are
 * due first, then those in learning (s === 3), in the server's order.
 * `?grammar=<title>` goes first when given - an explicit request.
 */
export function practiceGrammarList(status: GrammarStatus | null, override?: string | null): string[] {
  const due: string[] = [];
  const learning: string[] = [];
  for (const [title, p] of Object.entries(status?.points ?? {})) {
    if (!p.p_tag?.startsWith(GRAMMAR_PTAG_PREFIX.ja)) continue;
    if (p.due) due.push(title);
    else if (p.s === 3) learning.push(title);
  }
  const list = [...due, ...learning];
  const first = override?.trim();
  return first ? [first, ...list.filter((t) => t !== first)] : list;
}

/** "Verb てしまう (〜te shimau)" -> "～てしまう": the pattern, without romaji or a part-of-speech lead. */
export function grammarPatternLabel(title: string): string {
  const head = title.split(/\s*[(（]/)[0].trim() || title.trim();
  const lead = /^(?:Verb|Noun|Adjective)\s*(.+)$/.exec(head);
  if (lead && !/[A-Za-z]/.test(lead[1])) return `～${lead[1].trim()}`;
  return head;
}

/** A word's reading and meaning from the turn's own segmentation (dictionary form first). */
export function cardFieldsFrom(word: string, seg: readonly SegToken[] | undefined): { reading: string; meaning: string } {
  const tok = seg?.find((t) => (t.dict || t.text) === word) ?? seg?.find((t) => t.text === word);
  if (!tok) return { reading: "", meaning: "" };
  return { reading: dictKana(tok), meaning: (tok.gloss ?? []).map((g) => g.gloss).join("; ") };
}

/** One partner line, segmented (null when the splitter is unreachable - the line stays plain text). */
async function segmentLine(text: string): Promise<SegToken[] | null> {
  if (!text.trim()) return null;
  try {
    const res = await fetch("/i-api/v1/ichiran", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, format: "full" }),
    });
    if (!res.ok) return null;
    return slimIchiranParagraph(await res.json());
  } catch {
    return null;
  }
}

/** Grammar point titles detected in the learner's reply (empty when the service is unreachable). */
async function detectGrammar(text: string): Promise<string[]> {
  try {
    const res = await fetch("/e-api/v1/grammar-patterns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, maxResults: 100 }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.patterns ?? [])
      .map((p: { title?: unknown }) => p?.title)
      .filter((t: unknown): t is string => typeof t === "string");
  } catch {
    return [];
  }
}

export default function ConstrainedChatClient() {
  const { user } = useUser();
  const { showToast } = useToast();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const [knownCount, setKnownCount] = useState<number | null>(null);
  const [vocab, setVocab] = useState<{ known: string[]; learning: string[] } | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [scenario, setScenario] = useState(SCENARIOS[0]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [showEnglish, setShowEnglish] = useState(false);
  const [addingWord, setAddingWord] = useState<string | null>(null);
  const [vocabLoadError, setVocabLoadError] = useState(false);
  const [vocabLoadNonce, setVocabLoadNonce] = useState(0);
  const [minedWords, setMinedWords] = useState<Set<string>>(() => new Set());
  const bottomRef = useRef<HTMLDivElement>(null);
  const nextTurnId = useRef(0);
  const dossier = useDossier();

  // The grammar point the partner models: due first, then learning.
  const [grammarList, setGrammarList] = useState<string[]>([]);
  const [grammarIdx, setGrammarIdx] = useState(0);
  const [grammarPoints, setGrammarPoints] = useState<Record<string, GrammarPointStatus>>({});
  const targetGrammar = grammarList.length ? grammarList[grammarIdx % grammarList.length] : "";

  // Tappable partner lines: lookups, the Known / Add / Mine doors and the
  // word card's state chip. No contentId - each reply is fresh text, and its
  // i+1 words are sent as encounters per turn below.
  const contentDicts = useMemo(() => {
    const dicts = new Set<string>();
    for (const t of turns) for (const tok of t.seg ?? []) if (isJpContentToken(tok)) dicts.add(tok.dict || tok.text);
    return [...dicts];
  }, [turns]);
  const reader = useTapReader({ lang: "ja", source: "conversation", sTag: "conversation", contentDicts });
  const [lookupToken, setLookupToken] = useState<SegToken | null>(null);
  const [lookupTurn, setLookupTurn] = useState<Turn | null>(null);

  useEffect(() => {
    getTokens(setTokens).catch(() => {});
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    fetchGrammarStatus("ja").then((status) => {
      if (cancelled) return;
      let override: string | null = null;
      try {
        override = new URLSearchParams(window.location.search).get("grammar");
      } catch {
        /* no URL - no override */
      }
      setGrammarPoints(status?.points ?? {});
      setGrammarList(practiceGrammarList(status, override));
      setGrammarIdx(0);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!tokens.idToken) return;
    let cancelled = false;
    (async () => {
      try {
        const kw = await getKnownWords(tokens.idToken);
        if (cancelled) return;
        const known = [...kw.known];
        setVocab({ known, learning: [...kw.learning] });
        setKnownCount(known.length);
        setVocabLoadError(false);
      } catch {
        // A fetch failure is NOT "you don't know enough words" - flag it
        // separately so the UI offers a retry instead of study advice.
        if (!cancelled) setVocabLoadError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tokens.idToken, vocabLoadNonce]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns, thinking]);

  const speak = useCallback(
    (text: string) => {
      // Sentence audio is not pre-generated for generated turns, so this is the
      // one place browser TTS is the right tool rather than d-api clips.
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      // Without a Japanese voice the utterance is silent or mangled - say so
      // instead of appearing broken. (Voices can load async; only warn when
      // the list is populated and definitively has no ja voice.)
      const voices = window.speechSynthesis.getVoices();
      const jaVoice = voices.find((v) => v.lang?.toLowerCase().startsWith("ja"));
      if (voices.length > 0 && !jaVoice) {
        showToast({
          type: "info",
          message: "No Japanese voice installed",
          description: "Your browser has no Japanese text-to-speech voice.",
        });
        return;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ja-JP";
      if (jaVoice) utterance.voice = jaVoice;
      utterance.rate = 0.9;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    },
    [showToast]
  );

  const send = useCallback(
    async (learnerText?: string) => {
      if (!tokens.idToken || !vocab || thinking) return;
      const learnerId = nextTurnId.current++;
      const target = targetGrammar;
      const history: Turn[] = learnerText
        ? [...turns, { id: learnerId, role: "learner" as const, text: learnerText }]
        : turns;
      if (learnerText) {
        setTurns(history);
        setInput("");
      }
      setThinking(true);
      try {
        const res = await makeAuthenticatedRequest(
          "POST",
          "/llm-api/v1/constrained-conversation",
          tokens.idToken,
          {
            knownWords: vocab.known.slice(0, 1200),
            newWords: vocab.learning.slice(0, NEW_WORD_BUDGET),
            history: history.map((t) => ({ role: t.role, text: t.text })),
            scenario: scenario.prompt,
            targetGrammar: target,
          }
        );
        const partnerId = nextTurnId.current++;
        const partnerText: string = res?.japanese || "";
        setTurns((prev) => [
          ...prev,
          {
            id: partnerId,
            role: "partner",
            text: partnerText,
            english: res?.english || "",
            newWordsUsed: res?.newWordsUsed || [],
            verified: res?.verified !== false,
            violations: res?.violations ?? [],
          },
        ]);
        // §5.2 producer: the i+1 words the partner introduced are real
        // exposures - each reply is fresh text, so per-turn counts are right.
        const introduced: string[] = res?.newWordsUsed || [];
        if (introduced.length > 0) {
          void sendLexemeEncounters({
            source: "conversation",
            contentId: `conversation:chat:${scenario.id}`,
            contentTitle: `Conversation practice (${scenario.label})`,
            words: introduced.map((w) => [w, 1] as [string, number]),
            lang: API_LANG.ja,
          });
        }
        // The line becomes tappable once ichiran has split it.
        void segmentLine(partnerText).then((seg) => {
          if (seg) setTurns((prev) => prev.map((t) => t.id === partnerId ? { ...t, seg } : t));
        });
        // A reply that uses the target point is practice of it (checked
        // after the turn is committed, so a failed send never counts).
        if (learnerText && target) {
          void detectGrammar(learnerText).then((titles) => {
            if (!titles.includes(target)) return;
            vocabularyActivityLogger.logGrammarPractice(target, true, { lang: "ja" });
            // Once per exchange: send the queued practice first, so the
            // grammar dots re-read a status that already includes it.
            void vocabularyActivityLogger.flush().catch(() => false).then(() => invalidateGrammarStatus());
            setTurns((prev) => prev.map((t) => t.id === learnerId ? { ...t, usedGrammar: target } : t));
          });
        }
      } catch (e) {
        // makeAuthenticatedRequest throws a plain Error decorated with
        // responseData (not an axios error).
        const err = e as { responseData?: { code?: string } };
        const code = err?.responseData?.code;
        // Failed send: put the learner's text back in the input and drop the
        // committed turn so a retry doesn't duplicate it.
        if (learnerText) {
          setTurns((prev) =>
            prev[prev.length - 1]?.role === "learner" ? prev.slice(0, -1) : prev
          );
          setInput(learnerText);
        }
        showToast({
          type: "error",
          message:
            code === "VOCABULARY_TOO_SMALL"
              ? "Learn a few more words first"
              : "Could not reach your conversation partner",
          description:
            code === "VOCABULARY_TOO_SMALL"
              ? "The partner needs a vocabulary to stay inside. Study a lesson or two and come back."
              : "Your reply is back in the box - try sending again.",
          duration: 10000,
        });
      } finally {
        setThinking(false);
      }
    },
    [tokens.idToken, vocab, turns, scenario, thinking, showToast, targetGrammar]
  );

  // A word above your level: saved through the mining door with its reading
  // and meaning (from the line's own segmentation, else the dictionary), and
  // skipped when you already track it - no empty or duplicate cards.
  const mineViolation = useCallback(
    async (word: string, contextTurn: Turn) => {
      if (!tokens.idToken) return;
      setAddingWord(word);
      try {
        let { reading, meaning } = cardFieldsFrom(word, contextTurn.seg);
        if (!reading || !meaning) {
          const gloss = (await lookupGlosses([word], "ja"))[word];
          reading ||= gloss?.reading ?? "";
          meaning ||= gloss?.gloss ?? "";
        }
        const res = await mineWords(
          [{ word, reading, meaning, sentence: contextTurn.text, sentenceTranslation: contextTurn.english }],
          { lang: "ja", sTag: "conversation", idToken: tokens.idToken, skipTracked: reader.knowledge }
        );
        if (res.failed.length) throw new Error("mine-failed");
        setMinedWords((prev) => new Set(prev).add(word));
        showToast(
          res.tracked.length
            ? { type: "info", message: `${word} is already in your words`, duration: 7000 }
            : {
                type: "success",
                message: `${word} added to your reviews`,
                description: "Find it under Mining flashcards (SRS).",
                duration: 7000,
              }
        );
      } catch {
        showToast({ type: "error", message: `Could not add ${word}`, duration: 10000 });
      } finally {
        setAddingWord(null);
      }
    },
    [tokens.idToken, reader.knowledge, showToast]
  );

  // The tapped word's card doors (same contract as the conversation player).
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
        await reader.actions.mine(token, lookupTurn?.text ?? "", lookupTurn?.english);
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
    [reader.actions, lookupTurn, showToast, doorFailed]
  );



  const started = turns.length > 0;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">Talk</h1>
          <div className="flex items-center space-x-4 min-w-0">
            {targetGrammar && (
              <PractisingChip
                title={targetGrammar}
                point={grammarPoints[targetGrammar] ?? null}
                cycles={grammarList.length > 1}
                onNext={() => setGrammarIdx((i) => (i + 1) % grammarList.length)}
              />
            )}
            {knownCount !== null && (
              <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]">
                <ShieldCheckIcon className="w-3.5 h-3.5 mr-1" />
                {knownCount} words in bounds
              </span>
            )}
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTurns([]);
                  setInput("");
                  setLookupToken(null);
                }}
                aria-label="New conversation"
                title="New conversation"
                className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
              >
                <ArrowPathIcon className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowEnglish((v) => !v)}
              aria-label={showEnglish ? "Hide translations" : "Show translations"}
              className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              {showEnglish ? (
                <EyeSlashIcon className="w-5 h-5" />
              ) : (
                <EyeIcon className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!started && (
          <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden mb-6">
            <div className="px-4 py-5 sm:p-6">
              <div className="flex flex-col items-center justify-center bg-gray-50 dark:bg-[#2e3440] rounded-lg p-6 mb-5">
                <div className="text-8xl mb-4 font-bold dark:text-[#eceff4]">話</div>
                <p className="text-lg text-center text-gray-700 dark:text-[#d8dee9]">
                  A partner that never uses a word you have not learned
                </p>
              </div>

              <div className="flex flex-wrap gap-2 mb-5">
                {SCENARIOS.map((s) => (
                  <label
                    key={s.id}
                    className={`cursor-pointer inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                      scenario.id === s.id
                        ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                        : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-700 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="scenario"
                      className="sr-only"
                      checked={scenario.id === s.id}
                      onChange={() => setScenario(s)}
                    />
                    {s.label}
                  </label>
                ))}
              </div>

              <button
                type="button"
                onClick={() => send()}
                disabled={!vocab || thinking || (knownCount ?? 0) < 10}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium shadow-sm transition-all ${
                  !vocab || thinking || (knownCount ?? 0) < 10
                    ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                    : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                }`}
                title={(knownCount ?? 0) < 10 ? "Learn a few words first" : undefined}
              >
                {thinking ? "Starting…" : "Start talking"}
              </button>

              {vocabLoadError && (
                <p className="mt-3 text-sm text-center text-red-600 dark:text-[#bf616a]">
                  Couldn&apos;t load your vocabulary profile.{" "}
                  <button
                    type="button"
                    onClick={() => setVocabLoadNonce((n) => n + 1)}
                    className="underline hover:text-red-800 dark:hover:text-[#d08770]"
                  >
                    Retry
                  </button>
                </p>
              )}
              {!vocabLoadError && knownCount !== null && knownCount < 10 && (
                <p className="mt-3 text-sm text-gray-500 dark:text-[#81a1c1] italic text-center">
                  Your partner needs a vocabulary to stay inside. Finish a lesson or two
                  and come back.
                </p>
              )}
            </div>
          </div>
        )}

        {started && (
          <div className="space-y-4">
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={turn.role === "partner" ? "" : "flex justify-end"}
              >
                <div
                  className={`rounded-lg px-4 py-3 max-w-[85%] ${
                    turn.role === "partner"
                      ? "bg-white dark:bg-[#3b4252] shadow dark:shadow-lg"
                      : "bg-indigo-50 dark:bg-[#5e81ac]/30"
                  }`}
                >
                  {turn.role === "partner" && turn.seg ? (
                    <ReadingParagraph
                      text={turn.text}
                      tokens={turn.seg}
                      furiganaMode="none"
                      userLevel={5}
                      tapWords
                      onWordTap={(t) => {
                        setLookupTurn(turn);
                        setLookupToken(t);
                      }}
                      className="text-lg leading-relaxed text-gray-900 dark:text-[#eceff4]"
                    />
                  ) : (
                    <p className="text-lg leading-relaxed text-gray-900 dark:text-[#eceff4]">
                      {turn.text}
                    </p>
                  )}

                  {turn.role === "learner" && turn.usedGrammar && (
                    <p
                      className="mt-1 flex items-center justify-end gap-1 text-xs text-gray-500 dark:text-[#81a1c1]"
                      title={`Counted as practice of ${turn.usedGrammar}`}
                    >
                      <CheckIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span lang="ja">{grammarPatternLabel(turn.usedGrammar)}</span>
                    </p>
                  )}

                  {turn.role === "partner" && (
                    <>
                      {showEnglish && turn.english && (
                        <p className="mt-2 text-sm text-gray-600 dark:text-[#81a1c1] italic">
                          {turn.english}
                        </p>
                      )}
                      <div className="mt-2 flex items-center gap-3">
                        <button
                          type="button"
                          aria-label="Play this line"
                          onClick={() => speak(turn.text)}
                          className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
                        >
                          <SpeakerWaveIcon className="w-4 h-4" />
                        </button>
                        {turn.verified === false && (
                          <span className="text-xs text-gray-400 dark:text-[#81a1c1] italic">
                            not vocabulary-checked
                          </span>
                        )}
                        {/* i+1 words are words you are learning: they open
                            the word's card, never a second "add". */}
                        {(turn.newWordsUsed ?? []).map((w) => (
                          <button
                            key={w}
                            type="button"
                            lang="ja"
                            onClick={() => dossier.open(w, "ja")}
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium transition-opacity hover:opacity-80 ${TIER_META.learning.chip}`}
                            title={`${TIER_META.learning.label}: open ${w}`}
                          >
                            {w}
                          </button>
                        ))}
                      </div>
                      {turn.verified !== false && (turn.violations ?? []).length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="text-xs text-orange-700 dark:text-[#d08770]">
                            {(turn.violations ?? []).length} word
                            {(turn.violations ?? []).length > 1 ? "s" : ""} above your
                            level - tap to learn:
                          </span>
                          {(turn.violations ?? []).map((w) => (
                            <button
                              key={w}
                              type="button"
                              lang="ja"
                              onClick={() => mineViolation(w, turn)}
                              disabled={addingWord === w || minedWords.has(w)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770] hover:bg-orange-100 dark:hover:bg-[#d08770]/40 transition-colors disabled:cursor-default"
                              title={minedWords.has(w) ? `${w} is in your reviews` : `Add ${w} to your reviews`}
                            >
                              {minedWords.has(w) ? (
                                <CheckIcon className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <PlusCircleIcon className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              {w}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}

            {thinking && (
              <p className="text-sm text-blue-500 dark:text-[#88c0d0]">Thinking…</p>
            )}
            <div ref={bottomRef} />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (input.trim()) send(input.trim());
              }}
              className="sticky bottom-0 pt-2 pb-4 bg-gray-50 dark:bg-[#2e3440]"
            >
              <div className="flex gap-2">
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="日本語で返事してみましょう…"
                  aria-label="Your reply in Japanese"
                  className="block w-full rounded-md py-2 px-3 border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || thinking}
                  aria-label="Send"
                  className={`shrink-0 inline-flex items-center px-4 rounded-md text-sm font-medium shadow-sm transition-all ${
                    !input.trim() || thinking
                      ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                      : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                  }`}
                >
                  {thinking ? (
                    <ArrowPathIcon className="w-5 h-5 animate-spin" />
                  ) : (
                    <PaperAirplaneIcon className="w-5 h-5" />
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {/* The tapped word's card (fixed bottom sheet). */}
      <WordLookupPopover
        token={lookupToken}
        onClose={() => setLookupToken(null)}
        onAddWord={addTapped}
        onKnown={knownTapped}
        onMine={mineTapped}
        onOpen={reader.onWordOpen}
        lang="ja"
        knowledge={reader.chipFor(lookupToken)}
        leech={reader.isLeech(lookupToken)}
      />
    </div>
  );
}

/**
 * "Practising ～てしまう": the one grammar point the partner models. Quiet
 * neutral chip with the point's state dot; a tap moves to the next point you
 * are learning (a plain label when there is only one).
 */
function PractisingChip({
  title,
  point,
  cycles,
  onNext,
}: {
  title: string;
  point: GrammarPointStatus | null;
  cycles: boolean;
  onNext: () => void;
}) {
  const label = grammarPatternLabel(title);
  const body = (
    <>
      <GrammarStateDot title={title} lang="ja" point={point} />
      <span className="truncate">
        Practising <span lang="ja">{label}</span>
      </span>
    </>
  );
  const chip =
    "inline-flex items-center gap-1.5 min-w-0 max-w-[11rem] sm:max-w-xs px-2.5 py-0.5 rounded-md text-xs font-medium bg-gray-50 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a]";
  if (!cycles) {
    return (
      <span className={chip} title={`The partner models ${title}`}>
        {body}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onNext}
      className={`${chip} hover:border-indigo-300 dark:hover:border-[#5e81ac] transition-colors`}
      title={`The partner models ${title}. Tap for the next point you are learning.`}
      aria-label={`Practising ${title}. Next grammar point`}
    >
      {body}
    </button>
  );
}

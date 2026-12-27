"use client";

/**
 * Today's sentence - one sentence for the day, the item under study on the
 * dashboard (successor to the removed Daily Feed page, distilled to one
 * bonsai). Japanese only (langTables.sentence): the sentence bank is built
 * from the Japanese corpus.
 *
 * The pick: a word the learner is learning (a reviewed card in today's
 * queue, never a new one) in its most comprehensible bank sentence - at most
 * one other unknown word, ties rotating by day - else a sentence made only
 * of words they know. It is chosen once per account per local day and kept
 * on the device, so the chain of requests runs at most once a day and a
 * reload shows the same sentence. While it loads, the card's height is held
 * when a pick is likely (the learner knows some words), so nothing below it
 * jumps; when there is none, no card at all - calmer than an apology.
 *
 * The sentence is tappable word by word (TappableSentence). Its words come
 * from one ichiran segmentation made with the pick and stored in the same
 * entry, so the splitter runs at most once a day; a failed split is stored
 * too (the sentence shows as plain text until tomorrow's pick).
 */

import { useCallback, useEffect, useId, useState } from "react";
import { ChatBubbleBottomCenterTextIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest } from "@/utils/api";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { useToast } from "@/components/ui/ToastProvider";
import TappableSentence, { segmentSentence, type SentenceToken } from "@/components/TappableSentence";
import { writeWordStatus } from "@/features/familiarity/statusWrites";
import { useLevel } from "@/hooks/useLevel";
import { readOwned, writeOwned } from "@/lib/userScopedStorage";
import type { StudyLang } from "@/lib/studyLang";
import type { BankSentence } from "@/features/knowledge/sentenceBank";
import { langTables } from "@/features/dashboard/shared/langTables";
import { useDashboardSession } from "@/features/dashboard/shared/session";
import { card, iconBtn, muted, skeleton, tint, focusRing } from "@/features/dashboard/shared/ui";

const PICK_KEY = "hanabira-todays-sentence";
/** An i+1 sentence may hold at most this many unknown words besides the target. */
const MAX_OTHER_UNKNOWN = 1;

interface Sentence {
  original: string;
  english: string | null;
  audio: string | null;
}

interface Pick {
  /** The learning word the sentence was chosen for; absent for a sentence of known words. */
  word?: string;
  sentence: Sentence;
  /** The sentence's words; null when the split failed, absent until it has run. */
  tokens?: SentenceToken[] | null;
}

interface StoredPick {
  day: string;
  pick: Pick | null;
}

/** The learner's local calendar day, YYYY-MM-DD. */
export function localDay(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Stable within a local day, different across days. */
function dailyIndex(len: number): number {
  const now = new Date();
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
  return len > 0 ? day % len : 0;
}

/**
 * Words of reviewed cards in an srs-review-queue response. The queue tops up
 * with never-studied cards when little is due; a card counts as learning
 * once it has been scheduled or rated.
 */
export function learningWords(raw: unknown): string[] {
  const cards = (raw as { cards?: unknown } | null)?.cards;
  if (!Array.isArray(cards)) throw new Error("Unexpected review queue");
  const words: string[] = [];
  for (const entry of cards) {
    const c = (entry as { card?: Record<string, unknown> } | null)?.card;
    const word = c?.vocabulary_original;
    if (typeof word !== "string" || !word.trim()) continue;
    const stage = typeof c?.srs_stage === "number" ? c.srs_stage : 0;
    const rated = ["hard", "medium", "easy"].includes(String(c?.difficulty));
    if ((stage > 0 || c?.next_review_at || rated) && !words.includes(word)) words.push(word);
  }
  return words;
}

function toSentences(raw: unknown): (Sentence & { unknownCount: number })[] {
  const rows = (raw as { sentences?: unknown } | null)?.sentences;
  if (!Array.isArray(rows)) throw new Error("Unexpected sentence bank response");
  return rows
    .filter((s): s is BankSentence => Boolean(s) && typeof s.original === "string" && s.original.trim() !== "")
    .map((s) => ({
      original: s.original,
      english: typeof s.english === "string" && s.english.trim() ? s.english : null,
      audio: typeof s.audio === "string" && s.audio ? s.audio : null,
      unknownCount: typeof s.unknownCount === "number" ? s.unknownCount : Number.POSITIVE_INFINITY,
    }));
}

/** The most comprehensible i+1 sentences (fewest other unknowns, at most MAX_OTHER_UNKNOWN); ties rotate by day. */
export function bestOf(sentences: (Sentence & { unknownCount: number })[]): Sentence | null {
  const usable = sentences.filter((s) => s.unknownCount <= MAX_OTHER_UNKNOWN);
  if (usable.length === 0) return null;
  const fewest = Math.min(...usable.map((s) => s.unknownCount));
  const best = usable.filter((s) => s.unknownCount === fewest);
  const { original, english, audio } = best[dailyIndex(best.length)];
  return { original, english, audio };
}

/** Today's pick, or null when the bank has nothing for this learner. Rejects when a request fails (nothing is stored then). */
async function choosePick(idToken: string): Promise<Pick | null> {
  const queue = await makeAuthenticatedRequest("GET", "/f-api/v1/srs-review-queue?deck=words&limit=3&lang=ja", idToken);
  for (const word of learningWords(queue)) {
    const hits = await makeAuthenticatedRequest("POST", "/f-api/v1/best-sentences", idToken, { word, mode: "i1", limit: 5 });
    const sentence = bestOf(toSentences(hits));
    if (sentence) return { word, sentence };
  }
  const known = toSentences(await makeAuthenticatedRequest("POST", "/f-api/v1/best-sentences", idToken, { word: null, mode: "i0", limit: 5 }));
  if (known.length === 0) return null;
  const { original, english, audio } = known[dailyIndex(known.length)];
  return { sentence: { original, english, audio } };
}

function storedPickFor(sub: string, day: string): StoredPick | null {
  const stored = readOwned<StoredPick>(PICK_KEY, sub);
  return stored && stored.day === day && (stored.pick === null || typeof stored.pick?.sentence?.original === "string") ? stored : null;
}

function JapaneseSentence() {
  const { sub, idToken } = useDashboardSession();
  const { data: level } = useLevel(sub);
  // undefined while choosing, null when there is nothing to show today
  const [pick, setPick] = useState<Pick | null | undefined>(() => storedPickFor(sub, localDay())?.pick);
  const [showEn, setShowEn] = useState(false);
  const translationId = useId();
  const { showToast } = useToast();

  useEffect(() => {
    const day = localDay();
    const stored = storedPickFor(sub, day);
    if (stored) {
      setPick(stored.pick);
      return;
    }
    let cancelled = false;
    setPick(undefined);
    choosePick(idToken)
      .then((chosen) => {
        writeOwned<StoredPick>(PICK_KEY, sub, { day, pick: chosen });
        if (!cancelled) setPick(chosen);
      })
      .catch(() => {
        // a failed request is not "nothing today": try again on the next visit
        if (!cancelled) setPick(null);
      });
    return () => {
      cancelled = true;
    };
  }, [sub, idToken]);

  // Split the pick once (new picks, and entries stored before words were tappable).
  useEffect(() => {
    if (!pick || pick.tokens !== undefined) return;
    const day = localDay();
    const original = pick.sentence.original;
    let cancelled = false;
    void segmentSentence(original).then((tokens) => {
      const stored = storedPickFor(sub, day);
      if (!stored?.pick || stored.pick.sentence.original !== original) return;
      const next = { ...stored.pick, tokens };
      writeOwned<StoredPick>(PICK_KEY, sub, { day, pick: next });
      if (!cancelled) setPick(next);
    });
    return () => {
      cancelled = true;
    };
  }, [sub, pick]);

  const markKnown = useCallback(
    (dict: string) => {
      writeWordStatus({ idToken, words: [dict], status: "known", lang: "ja", source: "manage" })
        .then(() => vocabularyActivityLogger.logMarkedKnown(dict, "", { lang: "ja" }))
        .catch(() =>
          showToast({
            type: "error",
            message: "Couldn't save that word",
            description: "It stays checked on this device. Its dossier can mark it again later.",
            duration: 10000,
          }),
        );
    },
    [idToken, showToast],
  );

  if (pick === undefined) {
    if (!level?.knownWords) return null;
    return (
      <div className={`${card} min-h-[112px] p-4`} aria-hidden="true">
        <div className={`h-4 w-32 ${skeleton}`} />
        <div className={`mt-4 h-6 w-full ${skeleton}`} />
        <div className={`mt-3 h-4 w-40 ${skeleton}`} />
      </div>
    );
  }
  if (!pick) return null;

  const { word, sentence, tokens } = pick;
  return (
    <section className={`${card} min-h-[112px] p-4`} aria-labelledby={`${translationId}-title`}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={`${translationId}-title`} className={`flex items-center gap-1.5 text-sm font-medium ${muted}`}>
          <ChatBubbleBottomCenterTextIcon className="h-4 w-4" aria-hidden="true" />
          Today&apos;s sentence
        </h2>
        {sentence.audio && (
          <button
            type="button"
            aria-label="Play the sentence"
            onClick={() => new Audio(sentence.audio!).play().catch(() => {})}
            className={`${iconBtn} -my-2 -mr-2`}
          >
            <SpeakerWaveIcon className="h-5 w-5" />
          </button>
        )}
      </div>
      <TappableSentence
        sentence={sentence.original}
        tokens={tokens}
        target={word}
        onMarkKnown={markKnown}
        className="mt-1 font-jp text-lg text-gray-900 dark:text-[#eceff4] sm:text-xl"
      />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className={`flex items-center gap-1.5 text-xs ${muted}`}>
          {word ? (
            <>
              <span lang="ja" className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${tint.info}`}>
                {word}
              </span>
              a word you&apos;re learning
            </>
          ) : (
            "made of words you know"
          )}
        </p>
        {sentence.english && (
          <button
            type="button"
            onClick={() => setShowEn((v) => !v)}
            aria-expanded={showEn}
            aria-controls={translationId}
            className={`-my-2 rounded px-1 py-2 text-xs text-gray-500 transition-colors hover:text-gray-700 dark:text-[#81a1c1] dark:hover:text-[#88c0d0] ${focusRing}`}
          >
            {showEn ? "Hide translation" : "Show translation"}
          </button>
        )}
      </div>
      {sentence.english && showEn && (
        <p id={translationId} className={`mt-1 text-sm ${muted}`}>
          {sentence.english}
        </p>
      )}
    </section>
  );
}

export default function TodaysSentence({ lang }: { lang: StudyLang }) {
  return langTables.sentence[lang] ? <JapaneseSentence /> : null;
}

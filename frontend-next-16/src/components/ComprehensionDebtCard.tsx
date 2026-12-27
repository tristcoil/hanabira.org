"use client";

/**
 * Comprehension debt (§2): the words this learner's own media diet keeps
 * serving, ranked by encounters × source spread - personal frequency over
 * global frequency. Today shows them as one collapsed row
 * (features/dashboard/today/MediaWordsTodayRow); this module owns the data,
 * the learner's choices and the row's body.
 *
 * "Add to my reviews" writes real flashcards (today/cardWriters.ts): words
 * the dictionary has no entry for are named and never offered again, a word
 * whose write failed stays for another try, and once the words are in the
 * row rests until tomorrow. "Not now" rests it for a week. Both choices are
 * stored for this account only (a shared browser keeps them apart).
 *
 * Each word is a door: a tap opens its card in place
 * (meaning, audio, known check) with a Dossier link. A known check goes
 * through the status door and the chip drops at once; the row stays up for
 * the words that remain.
 */

import { useCallback, useId, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import { WordCardPanel, logLookupOnce, type CardLang } from "@/components/TappableSentence";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { notifyWordStatusWritten, writeWordStatus } from "@/features/familiarity/statusWrites";
import { refreshSrsDue } from "@/hooks/useSrsDue";
import { readOwned, writeOwned } from "@/lib/userScopedStorage";
import { API_LANG, htmlLang, type StudyLang } from "@/lib/studyLang";
import { invalidateCached, useCached } from "@/features/dashboard/shared/cachedRequest";
import { useDashboardSession } from "@/features/dashboard/shared/session";
import { muted, secondaryBtn, focusRing } from "@/features/dashboard/shared/ui";
import { addMediaWordsToReviews, cardWriterDeps, describeAddResult } from "@/features/dashboard/today/cardWriters";

export interface DebtWord {
  word: string;
  encounters: number;
  sources: number;
  topSource: string;
}

/** Words on the row (the top of the ranking). */
export const MAX_CHIPS = 5;
/** Fewer than this and the row stays hidden: two words are not a pattern. */
export const MIN_WORDS = 3;
const NOT_NOW_MS = 7 * 24 * 60 * 60 * 1000;
const PREFS_KEY = "hanabira-media-words";
/** Words with no dictionary entry are remembered so the row stops offering them; capped per language. */
const MAX_SKIPPED = 100;

export function debtEndpoint(lang: StudyLang): string {
  return `/f-api/v1/comprehension-debt?lang=${API_LANG[lang]}&limit=20`;
}

/** Shape guard for GET /comprehension-debt: {words: [{word, encounters, sources, topSource}]}. */
export function parseDebt(raw: unknown): DebtWord[] | null {
  const words = (raw as { words?: unknown } | null)?.words;
  if (!Array.isArray(words)) return null;
  const out: DebtWord[] = [];
  for (const item of words) {
    const w = item as Partial<DebtWord> | null;
    if (!w || typeof w.word !== "string" || !w.word.trim() || typeof w.encounters !== "number") continue;
    out.push({
      word: w.word,
      encounters: Math.max(0, Math.round(w.encounters)),
      sources: typeof w.sources === "number" ? w.sources : 1,
      topSource: typeof w.topSource === "string" ? w.topSource : "",
    });
  }
  return out;
}

interface LangPrefs {
  /** Epoch ms until which the row rests. */
  until?: number;
  /** Words that cannot become cards (no dictionary entry). */
  skip?: string[];
}
type Prefs = Partial<Record<StudyLang, LangPrefs>>;

function readPrefs(sub: string): Prefs {
  const stored = readOwned<unknown>(PREFS_KEY, sub);
  return stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as Prefs) : {};
}

/** Midnight at the end of the learner's local day. */
function endOfToday(): number {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export interface MediaWords {
  /** The words on the row, after the ones that cannot become cards. */
  words: DebtWord[];
  /** Enough words, and the learner has not set the row aside. */
  visible: boolean;
  adding: boolean;
  add: () => Promise<void>;
  notNow: () => void;
  /** Declare a word known: it leaves the row now, the server write follows. */
  markKnown: (word: string) => void;
}

export function useMediaWords(lang: StudyLang): MediaWords {
  const { sub, idToken } = useDashboardSession();
  const { showToast } = useToast();
  const endpoint = debtEndpoint(lang);
  const { data } = useCached(endpoint, { parse: parseDebt });
  const [prefsState, setPrefsState] = useState(() => ({ sub, prefs: readPrefs(sub) }));
  const prefs = prefsState.sub === sub ? prefsState.prefs : readPrefs(sub);
  const [adding, setAdding] = useState(false);
  // Words declared known here this session: they drop before the re-ranked list arrives.
  const [dropped, setDropped] = useState<Set<string>>(() => new Set());

  const mine = prefs[lang] ?? {};
  const skip = new Set(mine.skip ?? []);
  const words = (data ?? []).filter((w) => !skip.has(w.word) && !dropped.has(w.word)).slice(0, MAX_CHIPS);
  // A row the learner is working through stays up while words remain.
  const visible = (mine.until ?? 0) <= Date.now() && (words.length >= MIN_WORDS || (dropped.size > 0 && words.length > 0));

  const update = useCallback(
    (change: (current: LangPrefs) => LangPrefs) => {
      const all = readPrefs(sub);
      const next = { ...all, [lang]: change(all[lang] ?? {}) };
      writeOwned(PREFS_KEY, sub, next);
      setPrefsState({ sub, prefs: next });
    },
    [sub, lang],
  );

  const add = useCallback(async () => {
    if (adding || words.length === 0) return;
    setAdding(true);
    try {
      const result = await addMediaWordsToReviews(lang, words, cardWriterDeps(idToken));
      const toast = describeAddResult(result);
      showToast({ ...toast, duration: toast.type === "success" ? 7000 : 10000 });
      const restToday = result.added.length > 0 && result.failed.length === 0;
      if (result.noEntry.length || restToday) {
        update((current) => ({
          until: restToday ? endOfToday() : current.until,
          skip: [...(current.skip ?? []), ...result.noEntry].slice(-MAX_SKIPPED),
        }));
      }
      if (result.added.length) {
        notifyWordStatusWritten(); // saved words join the learning tier everywhere
        void refreshSrsDue();
      }
      // re-rank: the server leaves out every word that now has a card
      if (result.added.length || result.noEntry.length) invalidateCached(endpoint);
    } finally {
      setAdding(false);
    }
  }, [adding, words, lang, idToken, showToast, update, endpoint]);

  const notNow = useCallback(() => update((current) => ({ ...current, until: Date.now() + NOT_NOW_MS })), [update]);

  const markKnown = useCallback(
    (word: string) => {
      setDropped((prev) => new Set(prev).add(word));
      // The write tells every knowledge cache, this row's list included.
      writeWordStatus({ idToken, words: [word], status: "known", lang, source: "manage" })
        .then(() => vocabularyActivityLogger.logMarkedKnown(word, "", { lang }))
        .catch(() => {
          setDropped((prev) => {
            const next = new Set(prev);
            next.delete(word);
            return next;
          });
          showToast({ type: "error", message: "Couldn't save that word", description: "It is back on the row - try again in a moment.", duration: 10000 });
        });
    },
    [idToken, lang, showToast],
  );

  return { words, visible, adding, add, notNow, markKnown };
}

export interface ComprehensionDebtCardProps {
  lang: StudyLang;
  words: DebtWord[];
  adding: boolean;
  onAdd: () => void;
  onNotNow: () => void;
  /** Known check from a word's card (ja/ko). */
  onMarkKnown?: (word: string) => void;
}

/** Languages whose words open a card. */
const CARD_LANG: Record<StudyLang, CardLang | null> = { ja: "ja", };

const chipClass = "inline-flex h-8 items-center rounded-md px-2.5 text-sm text-gray-900 dark:text-[#eceff4]";

function Count({ n }: { n: number }) {
  return (
    <span className={`ml-1.5 text-xs ${muted}`}>
      <span aria-hidden="true">×{n}</span>
      <span className="sr-only">, {n} times</span>
    </span>
  );
}

/** The row's body: the words with how often they came up, and the one action. */
export default function ComprehensionDebtCard({ lang, words, adding, onAdd, onNotNow, onMarkKnown }: ComprehensionDebtCardProps) {
  const total = words.reduce((n, w) => n + w.encounters, 0);
  const cardLang = CARD_LANG[lang];
  const [openWord, setOpenWord] = useState<string | null>(null);
  const panelId = useId();
  const active = cardLang && openWord && words.some((w) => w.word === openWord) ? openWord : null;
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-1.5">
        {words.map((w) =>
          cardLang ? (
            <li key={w.word}>
              <button
                type="button"
                aria-expanded={active === w.word}
                aria-controls={active === w.word ? panelId : undefined}
                onClick={() => {
                  const opening = active !== w.word;
                  setOpenWord(opening ? w.word : null);
                  if (opening) logLookupOnce(w.word, lang);
                }}
                className={`${chipClass} transition-colors ${
                  active === w.word ? "bg-indigo-50 dark:bg-[#5e81ac]/30" : "bg-gray-100 hover:bg-gray-200 dark:bg-[#434c5e] dark:hover:bg-[#4c566a]"
                } ${focusRing}`}
              >
                <span lang={htmlLang(lang)}>{w.word}</span>
                <Count n={w.encounters} />
              </button>
            </li>
          ) : (
            <li key={w.word} className={`${chipClass} bg-gray-100 dark:bg-[#434c5e]`}>
              <span lang={htmlLang(lang)}>{w.word}</span>
              <Count n={w.encounters} />
            </li>
          ),
        )}
      </ul>
      {cardLang && active && (
        <WordCardPanel
          id={panelId}
          word={active}
          lang={cardLang}
          onMarkKnown={() => {
            setOpenWord(null);
            onMarkKnown?.(active);
          }}
          onClose={() => setOpenWord(null)}
        />
      )}
      <p className={`text-xs ${muted}`}>
        These {words.length} came up {total.toLocaleString("en-US")} times.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onAdd} disabled={adding} className={secondaryBtn}>
          {adding ? "Adding…" : `Add ${words.length} to my reviews`}
        </button>
        <button
          type="button"
          onClick={onNotNow}
          disabled={adding}
          className={`h-10 rounded-md px-2 text-sm text-gray-500 transition-colors hover:text-gray-700 disabled:cursor-not-allowed dark:text-[#81a1c1] dark:hover:text-[#d8dee9] ${focusRing}`}
        >
          Not now
        </button>
      </div>
    </div>
  );
}

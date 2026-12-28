"use client";

/**
 * A sentence the learner can tap word by word (Knowledge Everywhere: Today's
 * sentence). The tokens come from one ichiran segmentation (segmentSentence),
 * stored with the day's pick, so rendering never calls the splitter.
 *
 * Quiet by design: the target word keeps its accent, other words the learner
 * does not know yet (neither known nor learning) carry a muted dotted
 * underline, and nothing else changes on the line. A tap opens the word's
 * card in place - meaning, audio and the known check - with a Dossier link
 * one step further. Underlines never move text, so knowledge arriving late
 * shifts nothing.
 *
 * WordCardPanel is the shared in-place card (also used by the media-word
 * chips on Today).
 */

import { Fragment, useEffect, useId, useState, type ComponentProps } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { XMarkIcon } from "@heroicons/react/24/outline";
import type { StudyLang } from "@/lib/studyLang";
import { isChipWorthy, parseIchiranResponse } from "@/features/manga/segmentation";
import type { SegToken } from "@/features/manga/types";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { lookupGlosses, type WordGloss } from "@/features/readiness/lookup";
import { wordDossierHref } from "@/features/dashboard/shell/tabs";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { focusRing, inset, iconBtn, textLink } from "@/features/dashboard/shared/ui";

import type MiniFlipCardImpl from "@/features/familiarity/MiniFlipCard";

// Loaded on the first tap: the card's stores stay out of the dashboard's first load.
const MiniFlipCard = dynamic(() => import("@/features/familiarity/MiniFlipCard"), {
  ssr: false,
  loading: () => <div className="h-[6.5rem]" aria-hidden="true" />,
});

/** The languages the word card has a face for. */
export type CardLang = NonNullable<ComponentProps<typeof MiniFlipCardImpl>["lang"]>;

/** Card languages whose meaning is handed in: the card has a dictionary fallback for Japanese only. */
const HANDED_GLOSS: Record<CardLang, boolean> = { ja: false, };

/** One piece of the sentence. `dict` is the dictionary form for a content word, "" for glue (particles, punctuation). */
export interface SentenceToken {
  surface: string;
  dict: string;
  /** Kana reading of the dictionary form (content words only). */
  reading?: string;
}

/**
 * ichiran's tokens laid back onto the original sentence. The splitter drops
 * punctuation and may skip text it cannot place, so every gap becomes a glue
 * piece: the surfaces always join back to the sentence exactly. Adjacent glue
 * is merged to keep the stored entry small.
 */
export function alignTokens(sentence: string, seg: SegToken[]): SentenceToken[] {
  const out: SentenceToken[] = [];
  const glue = (text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && !last.dict) last.surface += text;
    else out.push({ surface: text, dict: "" });
  };
  let cursor = 0;
  for (const tok of seg) {
    if (!tok.text) continue;
    const at = sentence.indexOf(tok.text, cursor);
    if (at < 0) continue;
    glue(sentence.slice(cursor, at));
    if (isChipWorthy(tok)) {
      const reading = tok.dictionaryReading || tok.reading;
      out.push({ surface: tok.text, dict: tok.dictionary || tok.text, ...(reading ? { reading } : {}) });
    } else {
      glue(tok.text);
    }
    cursor = at + tok.text.length;
  }
  glue(sentence.slice(cursor));
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * A compound's head word: 勉強しています -> 勉強, 食べている -> 食べる. The
 * shared parser keys a compound by its whole surface, which neither the
 * dictionary nor the learner's knowledge holds; the first component is the
 * word the learner would look up.
 */
function compoundHead(info: any): { dict: string; reading: string } | null {
  const head = info?.compound && Array.isArray(info.components) ? info.components[0] : null;
  if (!head?.text) return null;
  const conj = head.conj?.[0]?.reading ? String(head.conj[0].reading) : "";
  if (conj) return { dict: conj.split("【")[0].trim(), reading: /【([^】]+)】/.exec(conj)?.[1] ?? head.kana ?? "" };
  return { dict: String(head.text), reading: head.kana ?? "" };
}

/**
 * ichiran's `full` data -> the sentence's tokens, compounds keyed by their
 * head word. A word ichiran cannot settle (本: ほん or もと) arrives as
 * `alternative` readings with no text of its own; its best-scored reading
 * stands in, or the shared parser would drop the word.
 */
export function tokensFromIchiran(sentence: string, data: any[]): SentenceToken[] {
  // Walk the entries in the order parseIchiranResponse emits them.
  const fixes: ((tok: SegToken) => SegToken)[] = [];
  for (const seg of data ?? []) {
    if (typeof seg === "string" || !Array.isArray(seg)) continue;
    const [wordList] = seg[0] ?? [];
    for (const entry of wordList ?? []) {
      const info = entry?.[1];
      if (!info) continue;
      const alt = !info.text && Array.isArray(info.alternative) ? info.alternative[0] : null;
      const word = alt ?? info;
      const base = alt ? parseIchiranResponse([[[[[entry[0], alt, []]], 0]]])[0] : null;
      const head = compoundHead(word);
      fixes.push((tok) => {
        const t = base ?? tok;
        return head ? { ...t, dictionary: head.dict, dictionaryReading: head.reading } : t;
      });
    }
  }
  const seg = parseIchiranResponse(data).map((tok, i) => fixes[i]?.(tok) ?? tok);
  return alignTokens(sentence, seg);
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/** One ichiran call for a sentence (no auth). Never throws: null when the splitter fails. */
export async function segmentSentence(sentence: string): Promise<SentenceToken[] | null> {
  try {
    const res = await fetch("/i-api/v1/ichiran", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: sentence, format: "full" }),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body?.data) ? tokensFromIchiran(sentence, body.data) : null;
  } catch {
    return null;
  }
}

/** Stored tokens that still spell the sentence, else null (a stale or damaged entry renders as plain text). */
export function validTokens(sentence: string, tokens: unknown): SentenceToken[] | null {
  if (!Array.isArray(tokens)) return null;
  const ok = tokens.every(
    (t) => t && typeof (t as SentenceToken).surface === "string" && typeof (t as SentenceToken).dict === "string",
  );
  if (!ok) return null;
  const list = tokens as SentenceToken[];
  return list.map((t) => t.surface).join("") === sentence ? list : null;
}

/**
 * Where the target word sits in the sentence: the word itself, or its
 * suru-stem (the bank's tokenizer splits suru-verbs, so a sentence may only
 * hold 勉強 for 勉強する). Half-open [start, end) ranges.
 */
export function targetRanges(sentence: string, word: string | undefined): [number, number][] {
  if (!word) return [];
  let needle = word;
  if (!sentence.includes(needle) && word.endsWith("する") && word.length > 2) needle = word.slice(0, -2);
  if (!needle || !sentence.includes(needle)) return [];
  const ranges: [number, number][] = [];
  for (let at = sentence.indexOf(needle); at >= 0; at = sentence.indexOf(needle, at + needle.length)) {
    ranges.push([at, at + needle.length]);
  }
  return ranges;
}

const lookedUp = new Set<string>();

/** Log a lookup once per word per language per session (a second tap on the same word is not a new lookup). */
export function logLookupOnce(word: string, lang: StudyLang): boolean {
  const key = `${lang}:${word}`;
  if (!word || lookedUp.has(key)) return false;
  lookedUp.add(key);
  try {
    vocabularyActivityLogger.logLookup(word, { lang });
  } catch {
    /* logging never breaks the card */
  }
  return true;
}

const accent = "font-semibold text-indigo-600 dark:text-[#88c0d0]";

// Meanings fetched for HANDED_GLOSS cards, by "lang:word".
const handedGlosses = new Map<string, WordGloss>();

/** The in-place word card: meaning, audio and known check, plus the Dossier link. */
export function WordCardPanel({
  id,
  word,
  dictionary,
  reading,
  lang,
  declaredKnown,
  onMarkKnown,
  onClose,
}: {
  id?: string;
  word: string;
  dictionary?: string;
  reading?: string;
  lang: CardLang;
  declaredKnown?: boolean;
  onMarkKnown: () => void;
  onClose: () => void;
}) {
  const key = dictionary || word;
  const cacheKey = `${lang}:${key}`;
  const handed = HANDED_GLOSS[lang];
  const [fetched, setFetched] = useState<WordGloss | undefined>(() => handedGlosses.get(cacheKey));

  useEffect(() => {
    if (!handed) return;
    const hit = handedGlosses.get(cacheKey);
    setFetched(hit);
    if (hit) return;
    let live = true;
    void lookupGlosses([key], lang).then((found) => {
      const entry = found[key];
      if (entry) handedGlosses.set(cacheKey, entry); // a miss may be a network blip: ask again next session
      if (live) setFetched(entry ?? {});
    });
    return () => {
      live = false;
    };
  }, [cacheKey, handed, key, lang]);

  const waiting = handed && !fetched;
  return (
    <div id={id} className={`${inset} relative mt-2 px-3 pb-2 pt-1`}>
      {waiting ? (
        <div className="h-[6.5rem]" aria-hidden="true" />
      ) : (
        <MiniFlipCard
          key={cacheKey}
          word={word}
          dictionary={key}
          furigana={reading}
          lang={lang}
          gloss={handed ? { gloss: fetched?.gloss ? [fetched.gloss] : [], reading: fetched?.reading } : undefined}
          declaredKnown={declaredKnown}
          onMarkKnown={onMarkKnown}
          variant="answer"
          bare
        />
      )}
      <div className="flex items-center justify-between">
        <Link href={wordDossierHref(key, lang)} className={`${textLink} text-xs`}>
          Dossier →
        </Link>
        <button type="button" onClick={onClose} aria-label="Close the word card" className={`${iconBtn} -mb-1 -mr-2 h-8 w-8`}>
          <XMarkIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export interface TappableSentenceProps {
  sentence: string;
  /** Stored segmentation; null/undefined renders the plain sentence (target still accented). */
  tokens?: SentenceToken[] | null;
  /** The word the sentence was chosen for. */
  target?: string;
  /** Classes for the sentence line itself. */
  className?: string;
  /** Server write for a known check (the card has already marked it locally). */
  onMarkKnown: (dict: string) => void;
}

/** Japanese only: the daily sentence is built from the Japanese corpus. */
export default function TappableSentence({ sentence, tokens, target, className = "", onMarkKnown }: TappableSentenceProps) {
  const knowledge = useWordKnowledge("ja");
  const [openAt, setOpenAt] = useState<number | null>(null);
  const [marked, setMarked] = useState<Set<string>>(() => new Set());
  const panelId = useId();
  const ranges = targetRanges(sentence, target);
  const pieces = validTokens(sentence, tokens) ?? [{ surface: sentence, dict: "" }];

  // 勉強 (a compound's head) is known as 勉強する.
  const knows = (t: SentenceToken) =>
    marked.has(t.dict) ||
    [t.dict, t.surface, `${t.dict}する`].some((w) => knowledge?.known.has(w) || knowledge?.learning.has(w));

  // Split plain text at the target's edges so the accent survives without tokens.
  const accented = (text: string, start: number) => {
    const cuts = new Set<number>([start, start + text.length]);
    for (const [a, b] of ranges) {
      if (a > start && a < start + text.length) cuts.add(a);
      if (b > start && b < start + text.length) cuts.add(b);
    }
    const edges = Array.from(cuts).sort((x, y) => x - y);
    return edges.slice(0, -1).map((a, i) => {
      const part = sentence.slice(a, edges[i + 1]);
      const hit = ranges.some(([s, e]) => a >= s && a < e);
      return hit ? (
        <span key={a} className={accent}>
          {part}
        </span>
      ) : (
        <Fragment key={a}>{part}</Fragment>
      );
    });
  };

  let offset = 0;
  const nodes = pieces.map((t, i) => {
    const start = offset;
    offset += t.surface.length;
    if (!t.dict) return <Fragment key={i}>{accented(t.surface, start)}</Fragment>;
    const isTarget = t.dict === target || ranges.some(([a, b]) => start < b && offset > a);
    const unknown = Boolean(knowledge) && !isTarget && !knows(t);
    const open = openAt === i;
    return (
      <button
        key={i}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setOpenAt(open ? null : i);
          if (!open) logLookupOnce(t.dict, "ja");
        }}
        className={`rounded-sm transition-colors ${isTarget ? accent : ""} ${
          unknown ? "underline decoration-dotted decoration-gray-400 underline-offset-[6px] dark:decoration-[#81a1c1]" : ""
        } ${open ? "bg-indigo-50 dark:bg-[#5e81ac]/30" : "hover:bg-gray-100 dark:hover:bg-[#434c5e]"} ${focusRing}`}
      >
        {t.surface}
      </button>
    );
  });

  const active = openAt !== null ? pieces[openAt] : null;
  return (
    <>
      <p lang="ja" className={className}>
        {nodes}
      </p>
      {active?.dict && (
        <WordCardPanel
          id={panelId}
          word={active.surface}
          dictionary={active.dict}
          reading={active.reading}
          lang="ja"
          declaredKnown={knowledge?.known.has(active.dict) || marked.has(active.dict)}
          onMarkKnown={() => {
            setMarked((prev) => new Set(prev).add(active.dict));
            onMarkKnown(active.dict);
          }}
          onClose={() => setOpenAt(null)}
        />
      )}
    </>
  );
}

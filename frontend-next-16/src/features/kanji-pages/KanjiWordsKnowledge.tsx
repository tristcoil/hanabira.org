"use client";

/**
 * The learner's knowledge on a kanji page, as quiet client islands
 * (Knowledge Everywhere T-KANJI-PAGE). Every island first renders exactly
 * what the server rendered, so guests and crawlers see the page unchanged;
 * signed-in learners get their state once it loads, in the same muted style
 * and in reserved space.
 */
import { useCallback, useMemo, useState } from "react";
import { useUser } from "@/lib/localUser";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import RubyLine from "./RubyLine";

const KANJI_RE = /[一-龯㐀-䶿]/;

/** "1 word" / "12 words". */
export function wordCountText(n: number): string {
  return `${n} ${n === 1 ? "word" : "words"}`;
}

/** True when `base` has kanji and every one of them is in `known`. */
export function allKanjiKnown(base: string, known: ReadonlySet<string>): boolean {
  const kanji = Array.from(base).filter((c) => KANJI_RE.test(c));
  return kanji.length > 0 && kanji.every((c) => known.has(c));
}

/** How many of `chars` the learner knows. */
export function knownCount(chars: readonly string[], known: ReadonlySet<string>): number {
  return new Set(chars.filter((c) => known.has(c))).size;
}

/** A word's state dot in its reserved 6px slot; empty for guests (and new words). */
export function KanjiWordDot({ word }: { word: string }) {
  useUser();
  return <WordStateDot word={word} lang="ja" dossier />;
}

/** A reading group's "N words", which becomes "k of N known" for a signed-in learner. */
export function KnownOfCount({ words }: { words: string[] }) {
  useUser();
  const { counts, ready } = useLexemeStates(words, "ja");
  const total = words.length;
  const text = ready && counts.total > 0 ? `${counts.known} of ${total} known` : wordCountText(total);
  return <span className="text-xs text-gray-400 dark:text-[#81a1c1] tabular-nums">{text}</span>;
}

/** " · you know 6" after "Part of 23 kanji"; nothing for guests or none known. */
export function KnownKanjiCaption({ chars }: { chars: string[] }) {
  const kk = useKnownKanji();
  const n = kk ? knownCount(chars, kk.known) : 0;
  if (n === 0) return null;
  return <span className="font-normal"> · you know {n}</span>;
}

/**
 * Personal furigana: a sentence's ruby runs whose kanji the learner all
 * knows hide their reading (the space stays) and show it on tap.
 */
export function PersonalRubyLine({ text, mark, className }: { text: string; mark: string; className?: string }) {
  const kk = useKnownKanji();
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(new Set());
  const knownSet = kk?.known;
  const known = useMemo(
    () => knownSet && knownSet.size > 0 ? (base: string) => allKanjiKnown(base, knownSet) : undefined,
    [knownSet]
  );
  const onReveal = useCallback((i: number) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }, []);
  return <RubyLine text={text} mark={mark} className={className} known={known} revealed={revealed} onReveal={onReveal} />;
}

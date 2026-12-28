'use client';

/**
 * Romaji-to-kana typing driven by the input's own value.
 *
 * The previous implementation intercepted `keydown`, called preventDefault on
 * every printable character and rebuilt the text from a private romaji buffer.
 * That only works when every keystroke arrives as a discrete `keydown` with a
 * one-character `key` - which is exactly what phone keyboards do not
 * guarantee: while composing or suggesting they report `key: "Unidentified"`
 * (keyCode 229) and deliver the text through `input` events instead. Those
 * keystrokes hit the `key.length !== 1` guard and vanished, so on some
 * Android/iOS keyboards a reading could not be typed at all. Paste and
 * physical Japanese IMEs were broken for the same reason.
 *
 * Here the input is an ordinary controlled field: the value carries completed
 * syllables as kana and still-ambiguous romaji as latin, and every change
 * re-runs the conversion over the whole string. That is safe because
 * convertRomajiToKana passes kana through untouched, so conversion is
 * idempotent - "かんじ" converts to itself.
 */

import { useCallback, useRef, useState } from 'react';
import { ROMAJI_TO_KANA, convertRomajiToKana } from './kanaUtils';

export type InputMode = 'english' | 'hiragana' | 'katakana';

const KEYS = Object.keys(ROMAJI_TO_KANA);
/** Longest romaji key, so we never test a tail longer than could ever match. */
const MAX_KEY = KEYS.reduce((n, k) => Math.max(n, k.length), 0);

/**
 * What the field expects, in one line. Every surface that types kana shows
 * this, so the two conventions below are never something a learner has to
 * discover by failing an answer.
 */
export const KANA_TYPING_HINT = 'Romaji becomes kana · "nn" or "n\'" for ん';

/**
 * True when `tail` could still grow into a longer romaji syllable, so it must
 * be left as latin rather than converted yet. This is what keeps "n" from
 * becoming ん before we know whether the user meant な - the single case that
 * makes naive whole-string conversion wrong.
 */
function isPending(tail: string): boolean {
  return KEYS.some((k) => k.length > tail.length && k.startsWith(tail));
}

/** Convert everything except a trailing romaji run that is still ambiguous. */
export function toKana(value: string, mode: 'hiragana' | 'katakana'): string {
  const run = value.match(/[a-zA-Z]+$/);
  if (run) {
    const lower = run[0].toLowerCase();
    // Longest tail first: "kyu" is settled, but its suffix "u" is too.
    for (let len = Math.min(MAX_KEY, lower.length); len >= 1; len--) {
      const tail = lower.slice(lower.length - len);
      if (isPending(tail)) {
        const head = value.slice(0, value.length - len);
        return convertRomajiToKana(head, mode) + tail;
      }
    }
  }
  return convertRomajiToKana(value, mode);
}

/**
 * Resolve what is still pending, for the moment the answer is submitted.
 *
 * While typing, a trailing "n" is deliberately held as latin - it cannot know
 * yet whether ん or な/に/ぬ/ね/の was meant - so the raw field value of 本 is
 * "ほn". Enter is the signal that nothing more is coming, so the tail converts
 * here rather than being submitted as latin (which the server scored as a
 * near-miss and the learner as "it ignored my answer").
 *
 * The second half of the "nn" escape is dropped rather than converted: the ん
 * it asks for was already produced by the first n, and ん never doubles in
 * Japanese, so "honn" and "hon" both settle on ほん.
 */
export function commitKana(value: string, mode: 'hiragana' | 'katakana'): string {
  return convertRomajiToKana(value.replace(/([んン])n$/i, '$1'), mode);
}

export interface KanaInput {
  /** What the field shows, and what should be submitted. */
  value: string;
  /** Bind to the input's onChange. */
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** Bind both so an active IME is never fought mid-composition. */
  onCompositionStart: () => void;
  onCompositionEnd: (e: React.CompositionEvent<HTMLInputElement>) => void;
  /** Settle the pending romaji tail on submit; returns what was committed. */
  commit: () => string;
  /** On-screen keyboards: append a character, or delete the last one. */
  insert: (char: string) => void;
  backspace: () => void;
  clear: () => void;
}

export function useKanaInput(mode: InputMode): KanaInput {
  const [value, setValue] = useState('');
  const composing = useRef(false);

  const apply = useCallback(
    (raw: string) => (mode === 'english' || composing.current ? raw : toKana(raw, mode)),
    [mode]
  );

  const onChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setValue(apply(e.target.value)),
    [apply]
  );

  const onCompositionStart = useCallback(() => {
    composing.current = true;
  }, []);

  const onCompositionEnd = useCallback(
    (e: React.CompositionEvent<HTMLInputElement>) => {
      composing.current = false;
      // The IME just committed its text; run it through once now that we are
      // no longer interfering with an in-flight composition.
      setValue(mode === 'english' ? e.currentTarget.value : toKana(e.currentTarget.value, mode));
    },
    [mode]
  );

  const commit = useCallback(() => {
    const settled = mode === 'english' ? value : commitKana(value, mode);
    if (settled !== value) setValue(settled);
    return settled;
  }, [mode, value]);

  const insert = useCallback(
    (char: string) => setValue((v) => apply(v + char)),
    [apply]
  );

  const backspace = useCallback(() => setValue((v) => v.slice(0, -1)), []);
  const clear = useCallback(() => setValue(''), []);

  return { value, onChange, onCompositionStart, onCompositionEnd, commit, insert, backspace, clear };
}

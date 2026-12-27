"use client";

import { useRef, useState } from "react";
import { CheckCircleIcon, XCircleIcon } from "@heroicons/react/24/solid";
import { katakanaToHiragana } from "@/utils/kana/kanaUtils";
import {
  KANA_TYPING_HINT,
  commitKana,
  toKana,
} from "@/utils/kana/kanaInput";

interface TypedRecallInputProps {
  /** Acceptable answers for the current card (kana readings or cloze text). */
  targets: string[];
  /** Called once when the answer is finally checked (Enter). */
  onCheck: (correct: boolean) => void;
  placeholder?: string;
}

const normalize = (s: string) => katakanaToHiragana(s.trim());

/**
 * Answer input for "Type" study mode. Romaji converts to hiragana as you
 * type (via the shared kana converter); Enter checks the answer and
 * reveals the card. A near-miss (prefix of the answer, or one step past it)
 * gets one amber "almost" warning instead of failing - BunPro-style.
 * The result row has a reserved height so checking doesn't shift the footer.
 */
export default function TypedRecallInput({
  targets,
  onCheck,
  placeholder = "Type the reading, then Enter…",
}: TypedRecallInputProps) {
  const [value, setValue] = useState("");
  const [result, setResult] = useState<"correct" | "incorrect" | null>(null);
  const [warning, setWarning] = useState(false);
  const lastWarnedValue = useRef("");
  const composing = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const check = () => {
    if (result !== null || !value.trim()) return;
    // Settle whatever romaji is still pending (a trailing "n" is held back as
    // latin while it could still become な/に/の) and show the learner the kana
    // that was actually judged.
    const settled = commitKana(value.trim(), "hiragana");
    setValue(settled);
    const answer = normalize(settled);
    const correct = targets.some((t) => normalize(t) === answer);

    if (!correct) {
      // Near-miss: incomplete answer or slight overshoot → warn once, let the
      // learner finish instead of failing them.
      const close =
        answer.length >= 2 &&
        targets.some((t) => {
          const n = normalize(t);
          return n.startsWith(answer) || answer.startsWith(n);
        });
      if (close && lastWarnedValue.current !== answer) {
        lastWarnedValue.current = answer;
        setWarning(true);
        return;
      }
    }

    setResult(correct ? "correct" : "incorrect");
    setWarning(false);
    // Blur so the 1/2/3 rating shortcuts work right after checking
    inputRef.current?.blur();
    onCheck(correct);
  };

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => {
            // toKana leaves a still-ambiguous romaji tail as latin, so "n"
            // stays "n" until the next key decides between ん and な/に/ぬ/ね/の.
            setValue(composing.current ? e.target.value : toKana(e.target.value, "hiragana"));
            setWarning(false);
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={(e) => {
            // A Japanese IME types its own kana - convert only after it commits,
            // never mid-composition, or the field fights the IME.
            composing.current = false;
            setValue(toKana(e.currentTarget.value, "hiragana"));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              check();
            }
          }}
          disabled={result !== null}
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          lang="ja"
          placeholder={placeholder}
          aria-label={placeholder}
          className={`font-jp block w-full rounded-md border py-2 pl-3 pr-10 text-center text-lg placeholder-gray-400 placeholder:text-base focus:outline-none focus:ring-2 dark:placeholder-[#81a1c1] ${
            result === "correct"
              ? "border-green-500 bg-green-50 text-green-700 dark:border-[#a3be8c] dark:bg-[#a3be8c]/20 dark:text-[#a3be8c]"
              : result === "incorrect"
                ? "border-red-500 bg-red-50 text-red-600 dark:border-[#bf616a] dark:bg-[#bf616a]/20 dark:text-[#bf616a]"
                : warning
                  ? "border-yellow-500 bg-yellow-50 text-yellow-700 focus:ring-yellow-500/40 dark:border-[#ebcb8b] dark:bg-[#ebcb8b]/20 dark:text-[#ebcb8b] dark:focus:ring-[#ebcb8b]/40"
                  : "border-gray-300 bg-white text-gray-900 focus:border-indigo-500 focus:ring-indigo-500 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:focus:border-[#88c0d0] dark:focus:ring-[#88c0d0]"
          }`}
        />
        {result && (
          <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
            {result === "correct" ? (
              <CheckCircleIcon className="h-5 w-5 text-green-600 dark:text-[#a3be8c]" />
            ) : (
              <XCircleIcon className="h-5 w-5 text-red-600 dark:text-[#bf616a]" />
            )}
          </span>
        )}
      </div>
      {/* Reserved-height result line - no footer shift when it appears */}
      <p className="min-h-[1.25rem] text-center text-xs text-gray-500 dark:text-[#81a1c1]" aria-live="polite">
        {/* The reserved line doubles as the place the typing convention is
            stated - free of layout cost, and gone once there is a verdict. */}
        {!warning && !result && KANA_TYPING_HINT}
        {warning && (
          <span className="text-yellow-700 dark:text-[#ebcb8b]">
            Almost - check the ending and try again
          </span>
        )}
        {result === "incorrect" && (
          <>
            Expected:{" "}
            <span className="font-jp font-medium text-gray-700 dark:text-[#d8dee9]" lang="ja">
              {targets.join(" / ")}
            </span>
            <span className="hidden sm:inline"> · Enter to continue</span>
          </>
        )}
        {result === "correct" && (
          <>
            Correct!
            <span className="hidden sm:inline"> · Enter to continue</span>
          </>
        )}
      </p>
    </div>
  );
}

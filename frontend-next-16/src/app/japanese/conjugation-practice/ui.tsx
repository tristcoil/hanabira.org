// Shared look for the Conjugation Dojo: palette tokens (CLAUDE.md light
// indigo/gray + Nord dark), the furigana renderer and the "how it's built" line.

import React, { useEffect } from "react";
import { furiganaSplit, ConjugatedForm } from "./conjugation";
import type { Breakdown, WordGroup } from "./drill";

/** Semantic pastel tint per word group: badge background, text, dot. */
export const GROUP_ACCENT: Record<WordGroup, { text: string; badge: string; dot: string }> = {
  godan: {
    text: "text-blue-700 dark:text-[#88c0d0]",
    badge: "bg-blue-50 dark:bg-[#5e81ac]/30",
    dot: "bg-blue-400 dark:bg-[#5e81ac]",
  },
  ichidan: {
    text: "text-green-700 dark:text-[#a3be8c]",
    badge: "bg-green-50 dark:bg-[#a3be8c]/30",
    dot: "bg-green-500 dark:bg-[#a3be8c]",
  },
  irregular: {
    text: "text-purple-700 dark:text-[#b48ead]",
    badge: "bg-purple-50 dark:bg-[#b48ead]/30",
    dot: "bg-purple-400 dark:bg-[#b48ead]",
  },
  i_adj: {
    text: "text-orange-700 dark:text-[#d08770]",
    badge: "bg-orange-50 dark:bg-[#d08770]/30",
    dot: "bg-orange-400 dark:bg-[#d08770]",
  },
  na_adj: {
    text: "text-yellow-700 dark:text-[#ebcb8b]",
    badge: "bg-yellow-50 dark:bg-[#ebcb8b]/30",
    dot: "bg-yellow-400 dark:bg-[#ebcb8b]",
  },
};

export const PRIMARY_BTN =
  "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] dark:focus:ring-offset-[#3b4252]";

export const SECONDARY_BTN =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors";

// Hover styles only where a real pointer can hover: on touch screens a :hover
// sticks to whatever sits under the finger after the next question renders.
export const ICON_BTN =
  "inline-flex items-center justify-center w-10 h-10 shrink-0 rounded-lg text-gray-500 dark:text-[#81a1c1] [@media(hover:hover)]:hover:text-gray-700 dark:[@media(hover:hover)]:hover:text-[#88c0d0] [@media(hover:hover)]:hover:bg-gray-100 dark:[@media(hover:hover)]:hover:bg-[#434c5e] active:bg-gray-100 dark:active:bg-[#434c5e] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]";

/** Answer tiles (tap + identify), per state. */
export const CHOICE = {
  idle:
    "bg-white dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-800 dark:text-[#eceff4] [@media(hover:hover)]:hover:border-indigo-300 dark:[@media(hover:hover)]:hover:border-[#5e81ac] [@media(hover:hover)]:hover:bg-indigo-50 dark:[@media(hover:hover)]:hover:bg-[#434c5e] active:bg-indigo-50 dark:active:bg-[#434c5e] cursor-pointer",
  correct: "bg-green-50 dark:bg-[#a3be8c]/30 border-green-400 dark:border-[#a3be8c] text-gray-900 dark:text-[#eceff4]",
  wrong: "conj-shake bg-red-50 dark:bg-[#bf616a]/20 border-red-400 dark:border-[#bf616a] text-gray-800 dark:text-[#eceff4]",
  dim: "bg-white dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1]",
  eliminated: "bg-gray-50 dark:bg-[#2e3440] border-gray-100 dark:border-[#3b4252] text-gray-400 dark:text-[#4c566a] line-through",
};

/** Toggle chip (multi-select): selected = info tint, unselected = inset surface. */
export const chipCls = (active: boolean) =>
  `px-3 py-1.5 rounded-lg text-sm border transition-colors ${
    active
      ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
      : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
  }`;

export const SECTION_LABEL =
  "text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-[#81a1c1] mb-2";

export const Switch: React.FC<{ label: string; desc: string; on: boolean; onToggle: () => void }> = ({
  label,
  desc,
  on,
  onToggle,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    onClick={onToggle}
    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left [@media(hover:hover)]:hover:bg-gray-50 dark:[@media(hover:hover)]:hover:bg-[#434c5e] transition-colors"
  >
    <span>
      <span className="block text-sm font-medium text-gray-800 dark:text-[#eceff4]">{label}</span>
      <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">{desc}</span>
    </span>
    <span
      aria-hidden="true"
      className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors ${
        on ? "bg-indigo-600 dark:bg-[#5e81ac]" : "bg-gray-200 dark:bg-[#4c566a]"
      }`}
    >
      <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`} />
    </span>
  </button>
);

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Modal focus handling: focus moves into the panel (an element marked
 * data-autofocus, else the first focusable), Tab cycles inside it, Escape
 * closes, and focus returns to whatever opened it.
 */
export function useDialog(ref: React.RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = ref.current;
    const first = panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const [head, tail] = [items[0], items[items.length - 1]];
      if (e.shiftKey && document.activeElement === head) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && document.activeElement === tail) {
        e.preventDefault();
        head.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
    // onClose identity changes every render; the dialog only mounts once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Ruby furigana from a kanji form + its reading (local, no API round-trip). */
export const Furigana: React.FC<{ kanji: string; kana: string; show: boolean }> = ({ kanji, kana, show }) => {
  if (!show || kanji === kana) return <>{kanji}</>;
  const [kBase, rBase, okurigana] = furiganaSplit(kanji, kana);
  if (!kBase) return <>{kanji}</>;
  return (
    <>
      <ruby>
        {kBase}
        <rp>(</rp>
        <rt>{rBase}</rt>
        <rp>)</rp>
      </ruby>
      {okurigana}
    </>
  );
};

export const FormText: React.FC<{ c: ConjugatedForm; show: boolean }> = ({ c, show }) => (
  <Furigana kanji={c.kanji} kana={c.kana} show={show} />
);

/**
 * "How it's built": 帰る → 帰り + ます, with the sound change (る → り) as a
 * caption under the stem. One compact line; wraps on narrow screens.
 */
export const BuildLine: React.FC<{ b: Breakdown; furigana: boolean }> = ({ b, furigana }) => {
  const piece =
    "inline-flex flex-col items-center px-2 py-0.5 rounded-md bg-gray-50 dark:bg-[#2e3440] text-gray-800 dark:text-[#eceff4]";
  return (
    <div lang="ja" className={`conj-option flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-base ${b.change ? "pb-3" : ""}`}>
      <span className={piece}>
        <span><FormText c={b.dict} show={furigana} /></span>
      </span>
      <span className="text-gray-400 dark:text-[#81a1c1]" aria-hidden="true">→</span>
      <span className="relative inline-flex">
        <span className={piece}>
          <span><FormText c={b.stem} show={furigana} /></span>
        </span>
        {b.change && (
          <span className="absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap text-[10px] leading-none text-gray-500 dark:text-[#81a1c1]">{b.change}</span>
        )}
      </span>
      {b.ending && (
        <>
          <span className="text-gray-400 dark:text-[#81a1c1]" aria-hidden="true">+</span>
          <span className="inline-flex px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] font-medium">
            {b.ending}
          </span>
        </>
      )}
      {b.irregular && (
        <span className="ml-1 mb-0.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]">
          irregular
        </span>
      )}
    </div>
  );
};

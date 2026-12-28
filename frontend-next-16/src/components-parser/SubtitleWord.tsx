"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { WordStatusIndicator } from "@/components-parser/WordStatusIndicator";

/*
 * The one subtitle word. Every word engine - Quick (MeCab), Precise
 * (ichiran), AI segments - renders its tokens
 * through SubtitleWord inside a SubtitleLineFrame, so switching engines
 * changes how a line is split, never how it looks or behaves.
 */

interface SubtitleWordProps {
  surface: string;
  /** Furigana, shown in the reserved band above. */
  reading?: string;
  /** Styled form of `reading` for the band; `reading` still drives the
      spoken label. */
  readingNode?: React.ReactNode;
  showReading: boolean;
  /** Status color from the active word-color scheme ('' = unstyled). */
  colorClass?: string;
  /** Known / seen / unknown dot after the word. */
  status?: string | null;
  /** This word's card is open. */
  selected?: boolean;
  /** First-tap hint (static tint, shown until the learner's first tap). */
  hint?: boolean;
  /** Punctuation that must wrap with this word (kinsoku): an opening bracket
      before it, closing punctuation after it. Part of the chip, not the word. */
  leading?: string;
  trailing?: string;
  /** Extra classes/style, e.g. the flip-familiarity heat tint. */
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  onTap: (e: React.MouseEvent<HTMLSpanElement>) => void;
  onStatusMenu?: (e: React.MouseEvent<HTMLSpanElement>) => void;
  onPointerEnter?: (e: React.PointerEvent<HTMLSpanElement>) => void;
  onPointerLeave?: (e: React.PointerEvent<HTMLSpanElement>) => void;
}

export function SubtitleWord({
  surface,
  reading,
  readingNode,
  showReading,
  colorClass = "",
  status,
  selected = false,
  hint = false,
  leading,
  trailing,
  className = "",
  style,
  title,
  onTap,
  onStatusMenu,
  onPointerEnter,
  onPointerLeave,
}: SubtitleWordProps) {
  const state = selected
    ? "bg-sky-50 dark:bg-[#88c0d0]/15 ring-1 ring-sky-300 dark:ring-[#88c0d0]/50"
    : hint
      ? "bg-[#88c0d0]/10 ring-1 ring-[#88c0d0]/40"
      : colorClass;
  const band = reading && reading !== surface ? reading : "";
  const statusWord = status === "known" || status === "unknown" || status === "seen" ? status : "";
  return (
    <span
      // Keyboard + screen readers: a real button with a spoken label; the
      // line frame makes the words one Tab stop with arrow-key movement.
      role="button"
      tabIndex={-1}
      data-subtitle-word=""
      aria-label={[surface, band && `reading ${band}`, statusWord].filter(Boolean).join(", ")}
      aria-haspopup="dialog"
      aria-pressed={selected}
      className={`group inline-block rounded px-[0.08em] cursor-pointer transition-colors duration-100 hover:bg-sky-100 dark:hover:bg-[#88c0d0]/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] ${state} ${className}`}
      style={style}
      title={title}
      onClick={onTap}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onTap(e as unknown as React.MouseEvent<HTMLSpanElement>);
        }
      }}
      onContextMenu={onStatusMenu}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      {leading && <span aria-hidden="true">{leading}</span>}
      <ruby className="ruby-fixed">
        {surface}
        {/* Hidden readings still peek on hover (desktop). */}
        <rt className={`ruby-rt text-gray-500 dark:text-[#81a1c1] transition-opacity duration-100 ${
          !band ? "opacity-0" : showReading ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}>
          {band ? readingNode ?? band : " "}
        </rt>
      </ruby>
      <WordStatusIndicator
        status={status === "known" || status === "unknown" || status === "seen" ? status : null}
        className="ml-0.5"
      />
      {trailing && <span aria-hidden="true">{trailing}</span>}
    </span>
  );
}

/** The line around SubtitleWords: one size formula and alignment for every
    engine, and roving focus - the line is one Tab stop, arrow keys move
    between its words (Home / End jump to the ends). */
export function SubtitleLineFrame({
  fontScale,
  lang,
  children,
  className = "",
  balance = true,
}: {
  fontScale: number;
  /** BCP 47 tag, e.g. "ja". */
  lang: string;
  children: React.ReactNode;
  className?: string;
  /** A centred caption (default): balanced rows and flush CJK words. Reading
      surfaces that render paragraphs (left-aligned) turn it off. */
  balance?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const words = () => Array.from(ref.current?.querySelectorAll<HTMLElement>("[data-subtitle-word]") ?? []);
  // Exactly one word is tabbable: the one last focused, else the first.
  useEffect(() => {
    const list = words();
    if (list.length && !list.some((w) => w.tabIndex === 0)) list[0].tabIndex = 0;
  });
  const focusWord = (target: HTMLElement) => {
    words().forEach((w) => { w.tabIndex = w === target ? 0 : -1; });
    target.focus();
  };
  return (
    <div
      ref={ref}
      role="group"
      aria-label="Subtitle line - use the arrow keys to move between words, Enter to look one up"
      // Block, not flex: words wrap like text, so `text-wrap: balance` can
      // even out the rows (no lone 「ます。」 on a row of its own). Row
      // spacing and bottom alignment live in text-parser.css (.subtitle-line).
      className={`subtitle-cjk subtitle-line block text-center ${balance ? "subtitle-caption [text-wrap:balance]" : ""} ${className}`}
      style={{ fontSize: `${(1.25 * fontScale).toFixed(3)}rem` }}
      lang={lang}
      onFocus={(e) => {
        const t = e.target as HTMLElement;
        if (t.hasAttribute("data-subtitle-word")) words().forEach((w) => { w.tabIndex = w === t ? 0 : -1; });
      }}
      onKeyDown={(e) => {
        const list = words();
        const i = list.indexOf(e.target as HTMLElement);
        if (i < 0) return;
        const to =
          e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(list.length - 1, i + 1)
          : e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(0, i - 1)
          : e.key === "Home" ? 0
          : e.key === "End" ? list.length - 1
          : -1;
        if (to < 0) return;
        e.preventDefault();
        e.stopPropagation();
        focusWord(list[to]);
      }}
    >
      {children}
    </div>
  );
}

/** A tap on a word card's backdrop that lands on a subtitle word re-targets
    that word (the open card switches to it) instead of closing the card:
    reading a line word by word must not cost two taps per word, nor a
    resume-then-pause of the video between them. Returns true when it did. */
export function tapWordUnder(x: number, y: number): boolean {
  if (typeof document === "undefined" || !document.elementsFromPoint) return false;
  for (const el of document.elementsFromPoint(x, y)) {
    const word = (el as HTMLElement).closest?.<HTMLElement>("[data-subtitle-word]");
    if (word) {
      word.click();
      return true;
    }
  }
  return false;
}

// ---- First-tap hint --------------------------------------------------------
// One hint for all engines: the first word of the line carries a static tint
// until the learner taps any word once, in any engine (the old per-engine
// keys count as already tapped).
const HINT_KEY = "subtitleWordTapped";
let tappedOnce: boolean | null = null;
const hintSubscribers = new Set<() => void>();
function readTapped(): boolean {
  if (tappedOnce === null) {
    try {
      tappedOnce =
        localStorage.getItem(HINT_KEY) === "true" ||
        localStorage.getItem("ichiranWordClicked") === "true";
    } catch {
      tappedOnce = true;
    }
  }
  return tappedOnce;
}

export function useFirstTapHint() {
  const [tapped, setTapped] = useState<boolean>(readTapped);
  useEffect(() => {
    const onTapped = () => setTapped(true);
    hintSubscribers.add(onTapped);
    return () => { hintSubscribers.delete(onTapped); };
  }, []);
  const markTapped = useCallback(() => {
    if (tappedOnce) return;
    tappedOnce = true;
    try { localStorage.setItem(HINT_KEY, "true"); } catch { /* storage blocked */ }
    hintSubscribers.forEach((fn) => fn());
  }, []);
  return { showHint: !tapped, markTapped };
}

// ---- Right-click status menu (desktop) ------------------------------------
type MenuState = { word: string; x: number; y: number } | null;

/** Desktop right-click → Unknown / Seen / Known. Touch devices use the word card. */
export function useWordStatusMenu() {
  const [menu, setMenu] = useState<MenuState>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menu]);
  const open = useCallback((word: string, e: React.MouseEvent) => {
    e.preventDefault();
    // A long-press on a phone raises contextmenu too - there it loops the
    // line (and status lives in the word card), so no menu.
    if (typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches) return;
    setMenu({ word, x: Math.min(e.clientX, window.innerWidth - 160), y: Math.min(e.clientY, window.innerHeight - 140) });
  }, []);
  return { menu, open, close: () => setMenu(null), ref };
}

export function WordStatusMenu({
  menu,
  menuRef,
  onPick,
  onClose,
}: {
  menu: MenuState;
  menuRef: React.RefObject<HTMLDivElement | null>;
  onPick: (word: string, status: "unknown" | "seen" | "known") => void;
  onClose: () => void;
}) {
  if (!menu) return null;
  return (
    <div
      ref={menuRef}
      role="menu"
      className="fixed z-[90] bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] rounded-lg shadow-lg py-1 min-w-[140px] font-sans text-sm"
      style={{ left: menu.x, top: menu.y }}
    >
      <div className="px-3 py-1 text-xs text-gray-400 dark:text-[#81a1c1] truncate max-w-[180px]">{menu.word}</div>
      <hr className="border-gray-100 dark:border-[#4c566a] my-0.5" />
      {(["unknown", "seen", "known"] as const).map((s) => (
        <button
          key={s}
          type="button"
          role="menuitem"
          onClick={() => { onPick(menu.word, s); onClose(); }}
          className="w-full text-left px-3 py-1.5 hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors flex items-center gap-2"
        >
          <span className={`w-2 h-2 rounded-full ${s === "unknown" ? "bg-orange-400" : s === "seen" ? "bg-blue-400" : "bg-emerald-400"}`} />
          <span className="text-gray-700 dark:text-[#d8dee9] capitalize">{s}</span>
        </button>
      ))}
    </div>
  );
}

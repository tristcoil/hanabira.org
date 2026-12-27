"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { FireIcon as FireIconSolid, PauseCircleIcon } from "@heroicons/react/24/solid";
import { FireIcon as FireIconOutline } from "@heroicons/react/24/outline";
import { useStreak } from "@/hooks/useStreak";
import { useLevel } from "@/hooks/useLevel";
import { bandFor, registerLevel } from "@/features/quest/level";
import { shareCardPagePath } from "@/data/shareCards";
import { useToast } from "@/components/ui/ToastProvider";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { countLink, langTables, wordsHref } from "@/features/dashboard/shared/langTables";
import { useStudyLang } from "@/lib/studyLangPref";
import { LANG_NAME, type StudyLang } from "@/lib/studyLang";

/**
 * The popover's knowledge line where the language has no level: "1,240 words known"
 * from that language's known-words union, a door to those words. Mounted
 * only while the popover is open, so the chrome costs no request.
 */
function KnownWordsLine({ lang, onOpen }: { lang: StudyLang; onOpen: () => void }) {
  const known = useWordKnowledge(lang)?.known.size ?? null;
  return (
    <p className="min-h-4 text-xs text-gray-500 dark:text-[#81a1c1]">
      {known !== null && known > 0 && (
        <Link href={wordsHref({ status: "known" })} onClick={onOpen} className={countLink}>
          {known.toLocaleString("en-US")} {LANG_NAME[lang]} words known
        </Link>
      )}
    </p>
  );
}

/**
 * Compact streak chip for the global nav / TodayHero. Renders nothing for
 * anonymous visitors, missing data, or a zero streak with no activity today
 * (absence rule - same as DueBadge).
 *
 * `align` controls which edge the popover anchors to; use "left" when the
 * chip sits at the left screen edge (desktop sidebar).
 *
 * The popover renders in a body portal: the desktop sidebar sets
 * `overflow-y: auto`, which makes `overflow-x` compute to `auto` as well, so an
 * absolutely-positioned panel would be clipped to the 64px collapsed rail.
 */
export default function StreakChip({ align = "right" }: { align?: "left" | "right" }) {
  useUser();
  const { data } = useStreak();
  const [open, setOpen] = useState(false);
  const { data: level } = useLevel();
  // The Level measures the Japanese video corpus: its line, share and
  // level-up moment belong to Japanese learners (null while hydrating).
  const studyLang = useStudyLang() ?? "ja";
  const showLevel = langTables.level[studyLang];
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const { showToast } = useToast();

  // Level identity (A5): server truth via useLevel, and the level-up moment
  // is no longer gated behind opening this popover - it fires on load. The
  // chip mounts several times (sidebar x3, TodayHero); registerLevel writes
  // localStorage synchronously, so the first mount to see the increase shows
  // it and the rest read the updated marker and stay quiet.
  useEffect(() => {
    if (!level || !showLevel) return;
    const newLevel = registerLevel(level.peakLevel);
    if (newLevel !== null) {
      const band = bandFor(newLevel);
      showToast({
        type: "success",
        message: `Level ${newLevel} · ${band.jp} ${band.romaji}`,
        description: `${level.provenWords.toLocaleString()} words proven on Hanabira`,
        duration: 7000,
        // The one moment worth sharing - the /share page unfurls the card.
        actionUrl: shareCardPagePath({
          type: "level_up",
          level: newLevel,
          words: Math.max(1, level.provenWords),
        }),
        actionLabel: "Share",
      });
    }
  }, [level, showLevel, showToast]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Anchor the portalled panel to the chip, clamped to the viewport so it never
  // hangs off-screen (the chip sits at the left edge inside the sidebar).
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = rootRef.current?.getBoundingClientRect();
      if (!anchor) return;
      const width = 256; // w-64
      const gap = 8;
      const raw = align === "left" ? anchor.left : anchor.right - width;
      const left = Math.min(Math.max(gap, raw), Math.max(gap, window.innerWidth - width - gap));
      const height = panelRef.current?.offsetHeight ?? 0;
      let top = anchor.bottom + gap;
      if (height && top + height > window.innerHeight - gap) {
        top = Math.max(gap, anchor.top - gap - height);
      }
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, align, level]);

  if (!data) return null;

  const streak = data.currentStreak ?? 0;
  const credited = Boolean(data.todayCredited);
  if (streak === 0 && !credited) return null;

  const onVacation = Boolean(data.onVacationToday) && !credited;
  const atRisk = !credited && !onVacation && new Date().getHours() >= 18;

  let chipClass = "bg-gray-100 text-gray-600 dark:bg-[#434c5e] dark:text-[#d8dee9]";
  let icon = <FireIconOutline className="h-3.5 w-3.5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />;
  let title: string | undefined;

  if (credited) {
    chipClass = "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]";
    icon = <FireIconSolid className="h-3.5 w-3.5 text-[#d08770]" aria-hidden="true" />;
  } else if (onVacation) {
    icon = <PauseCircleIcon className="h-3.5 w-3.5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />;
    title = "Vacation mode active";
  } else if (atRisk) {
    chipClass = "bg-yellow-50 text-yellow-700 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]";
    icon = <FireIconOutline className="h-3.5 w-3.5 text-yellow-500 dark:text-[#ebcb8b]" aria-hidden="true" />;
    title = `Study today to keep your ${streak}-day streak`;
  }

  return (
    <div ref={rootRef} className="relative inline-block shrink-0">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setPos(null);
        }}
        aria-label={`${streak}-day streak`}
        aria-expanded={open}
        title={title}
        className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium tabular-nums transition-colors hover:opacity-80 ${chipClass}`}
      >
        {icon}
        {streak}
      </button>
      {open && createPortal(
        <div
          ref={panelRef}
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
          className="fixed w-64 z-[60] rounded-lg overflow-hidden bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-xl dark:shadow-lg text-left"
        >
          <div className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600 dark:text-[#d8dee9]">Current streak</span>
              <span className="font-semibold tabular-nums text-gray-900 dark:text-[#eceff4]">
                {streak} {streak === 1 ? "day" : "days"}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600 dark:text-[#d8dee9]">Longest streak</span>
              <span className="font-semibold tabular-nums text-gray-900 dark:text-[#eceff4]">
                {data.longestStreak ?? 0} {(data.longestStreak ?? 0) === 1 ? "day" : "days"}
              </span>
            </div>
            {typeof data.freezesRemaining === "number" && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-600 dark:text-[#d8dee9]">Streak freezes</span>
                <span className="font-semibold tabular-nums text-gray-900 dark:text-[#eceff4]">
                  🧊 ×{data.freezesRemaining}
                </span>
              </div>
            )}
            {!showLevel && <KnownWordsLine lang={studyLang} onOpen={() => setOpen(false)} />}
            {showLevel && level && (
              <p
                className="text-xs text-gray-500 dark:text-[#81a1c1]"
                title={`${bandFor(level.level).en} · ${level.provenWords.toLocaleString()} words proven on Hanabira${
                  level.knownWords !== null && level.knownWords > level.provenWords
                    ? ` (${level.knownWords.toLocaleString()} known incl. imports)`
                    : ""
                }`}
              >
                Lv {level.level} · {bandFor(level.level).jp} {bandFor(level.level).romaji}
                {level.toNextLevel !== null && level.toNextLevel > 0
                  ? ` · ${level.toNextLevel.toLocaleString()} words to Lv ${level.level + 1}`
                  : ""}
                {level.level >= 1 && (
                  <Link
                    href={shareCardPagePath({
                      type: "level_up",
                      level: level.level,
                      words: Math.max(1, level.provenWords),
                    })}
                    className="ml-1.5 text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                    onClick={() => setOpen(false)}
                  >
                    Share →
                  </Link>
                )}
              </p>
            )}
            {!credited && !onVacation && (
              <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                No study credited today yet.
              </p>
            )}
          </div>
          <div className="px-4 py-2.5 border-t border-gray-200 dark:border-[#4c566a] flex items-center justify-between">
            <Link
              href="/user-dashboard?tab=progress#habit"
              className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
              onClick={() => setOpen(false)}
            >
              Streak history
            </Link>
            <Link
              href="/user-dashboard?tab=account#vacation"
              className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
              onClick={() => setOpen(false)}
            >
              Vacation mode
            </Link>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

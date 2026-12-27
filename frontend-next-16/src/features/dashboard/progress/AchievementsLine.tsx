"use client";

/**
 * "3 of 8 achievements · Comeback King, Weekend Warrior · See all": one line
 * under Your streak, the full grid one tap away (#achievements opens it).
 * Reads the shell's single achievements request (useAchievements), so
 * Progress never asks twice.
 */

import { useState, type ComponentType, type SVGProps } from "react";
import {
  AcademicCapIcon,
  BookOpenIcon,
  BookmarkIcon,
  ChevronDownIcon,
  ClockIcon,
  FireIcon,
  ShareIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
  SunIcon,
  TrophyIcon,
} from "@heroicons/react/24/outline";
import ShareCardModal from "@/components/share/ShareCardModal";
import { SHARE_ACHIEVEMENTS } from "@/data/shareCards";
import { useAchievements, type Achievement } from "../shell/useAchievementUnlocks";
import { useDisclosure } from "../shared/Disclosure";
import { hashTarget, iconBtn, inset, muted, textLink } from "../shared/ui";
import { formatDay, parseDayKey } from "./localDate";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

// every icon name the server sends (login_streak.py's catalog); unknown names fall back to a trophy
const ICONS: Record<string, Icon> = {
  SparklesIcon,
  ShieldCheckIcon,
  SunIcon,
  AcademicCapIcon,
  TrophyIcon,
  StarIcon,
  BookOpenIcon,
  BookmarkIcon,
  FireIcon,
  ClockIcon,
};

/** Unlocked first, newest unlock first. */
function byRecentUnlock(a: Achievement, b: Achievement): number {
  if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
  return (b.unlockedAt ?? "").localeCompare(a.unlockedAt ?? "");
}

export default function AchievementsLine() {
  const { data, error, reload } = useAchievements();
  const { open, buttonProps, panelId } = useDisclosure({ id: "achievements" });
  const [sharing, setSharing] = useState<string | null>(null);

  if (!data) {
    return (
      <p id="achievements" className={`${hashTarget} text-sm ${muted}`}>
        {error ? (
          <>
            Couldn&apos;t load your achievements
            <span aria-hidden="true"> · </span>
            <button type="button" onClick={() => void reload()} className={textLink}>
              Retry
            </button>
          </>
        ) : (
          "Loading achievements…"
        )}
      </p>
    );
  }

  const list = [...data.achievements].sort(byRecentUnlock);
  const unlocked = list.filter((a) => a.unlocked);
  const names = unlocked.slice(0, 2).map((a) => a.name);
  const more = unlocked.length - names.length;
  const shared = sharing ? SHARE_ACHIEVEMENTS[sharing] : undefined;

  return (
    <div id="achievements" className={hashTarget}>
      <div className="flex items-center gap-3">
        <TrophyIcon className="h-5 w-5 shrink-0 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
        <p className="min-w-0 flex-1 text-sm text-gray-700 dark:text-[#d8dee9]">
          {unlocked.length} of {list.length} achievements
          {names.length > 0 && (
            <span className={muted}>
              {" "}
              · {names.join(", ")}
              {more > 0 ? ` +${more}` : ""}
            </span>
          )}
        </p>
        <button {...buttonProps} className={`${textLink} inline-flex h-10 shrink-0 items-center gap-1 px-1`}>
          {open ? "Hide" : "See all"}
          <ChevronDownIcon className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      </div>

      {open && (
        <ul id={panelId} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {list.map((a) => {
            const Icon = ICONS[a.icon] ?? TrophyIcon;
            const day = parseDayKey(a.unlockedAt);
            return (
              <li key={a.id} className={`flex items-start gap-3 p-3 ${inset}`}>
                <Icon
                  className={`mt-0.5 h-6 w-6 shrink-0 ${a.unlocked ? "text-green-600 dark:text-[#a3be8c]" : "text-gray-300 dark:text-[#4c566a]"}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-medium ${a.unlocked ? "text-gray-900 dark:text-[#eceff4]" : "text-gray-600 dark:text-[#d8dee9]"}`}>{a.name}</p>
                  <p className={`text-xs ${muted}`}>{a.description}</p>
                  <p className={`mt-0.5 text-xs ${a.unlocked ? "text-green-700 dark:text-[#a3be8c]" : muted}`}>
                    {a.unlocked ? (day ? `Unlocked ${formatDay(day, "long")}` : "Unlocked") : "Not yet"}
                  </p>
                </div>
                {a.unlocked && SHARE_ACHIEVEMENTS[a.id] && (
                  <button type="button" onClick={() => setSharing(a.id)} aria-label={`Share ${a.name}`} className={`${iconBtn} -mr-2 -mt-2 shrink-0`}>
                    <ShareIcon className="h-5 w-5" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {sharing && shared && (
        <ShareCardModal cards={[{ type: "achievement", id: sharing, ...shared }]} onClose={() => setSharing(null)} />
      )}
    </div>
  );
}

"use client";

/**
 * Achievements unlock when /f-api/v1/achievements is read, so the shell reads
 * it on every visit to the dashboard (each shell mount, as the old page did),
 * whichever tab is open, and announces new unlocks with one toast ("See it"
 * opens Progress › achievements). The response lands in the session cache:
 * useAchievements() on Progress shares the same request, no second GET.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/ToastProvider";
import { cachedRequest, useCached } from "../shared/cachedRequest";
import { useDashboardSession } from "../shared/session";
import { dashboardHref } from "./tabs";
import { goToDashboard } from "./useDashboardTab";

export const ACHIEVEMENTS_ENDPOINT = "/f-api/v1/achievements";

export interface Achievement {
  id: string;
  name: string;
  description: string;
  /** Heroicon component name chosen by the server (e.g. "SparklesIcon"). */
  icon: string;
  unlocked: boolean;
  /** UTC day it first unlocked ("2026-10-23"); null when locked or unlocked before dates were kept. */
  unlockedAt: string | null;
}

export interface AchievementsResponse {
  achievements: Achievement[];
  /** Ids this very request unlocked. */
  newUnlocked: string[];
}

/** Shape guard for the achievements response; tolerates missing optional fields. */
export function parseAchievements(raw: unknown): AchievementsResponse | null {
  if (!raw || typeof raw !== "object") return null;
  const list = (raw as { achievements?: unknown }).achievements;
  if (!Array.isArray(list)) return null;
  const achievements: Achievement[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    if (typeof a.id !== "string" || typeof a.name !== "string") continue;
    achievements.push({
      id: a.id,
      name: a.name,
      description: typeof a.description === "string" ? a.description : "",
      icon: typeof a.icon === "string" ? a.icon : "",
      unlocked: a.unlocked === true,
      unlockedAt: typeof a.unlockedAt === "string" ? a.unlockedAt : null,
    });
  }
  const fresh = (raw as { newUnlocked?: unknown }).newUnlocked;
  const newUnlocked = Array.isArray(fresh) ? fresh.filter((id): id is string => typeof id === "string") : [];
  return { achievements, newUnlocked };
}

/** The achievements list for Progress (shared with the shell's single request). */
export function useAchievements() {
  return useCached<AchievementsResponse>(ACHIEVEMENTS_ENDPOINT, { parse: parseAchievements });
}

// "<sub> <achievement id>" pairs already told this page session: a remount never repeats a toast, a later unlock still gets one
const announced = new Set<string>();

export function useAchievementUnlocks(): void {
  const { sub, idToken } = useDashboardSession();
  const { showToast } = useToast();
  const router = useRouter();

  useEffect(() => {
    let alive = true;
    // forced: the GET is what unlocks. A request already in flight (Progress mounting) is shared, not repeated.
    cachedRequest<AchievementsResponse>(sub, idToken, ACHIEVEMENTS_ENDPOINT, { parse: parseAchievements, force: true })
      .then(({ achievements, newUnlocked }) => {
        if (!alive) return;
        const fresh = Array.from(new Set(newUnlocked)).filter((id) => !announced.has(`${sub} ${id}`));
        if (fresh.length === 0) return;
        fresh.forEach((id) => announced.add(`${sub} ${id}`));
        const names = fresh.map((id) => achievements.find((a) => a.id === id)?.name ?? id);
        const only = fresh.length === 1 ? achievements.find((a) => a.id === fresh[0]) : undefined;
        showToast({
          type: "success",
          message: only ? `Achievement unlocked: ${only.name}` : `${names.length} achievements unlocked`,
          description: only ? only.description || undefined : names.join(", "),
          actionLabel: "See it",
          // the toast can outlive the dashboard: from another page this navigates instead of pushing
          onAction: () => goToDashboard(dashboardHref("progress", "achievements"), router),
          duration: 7000,
        });
      })
      .catch(() => {
        /* no toast is better than a wrong one; Progress shows its own error state */
      });
    return () => {
      alive = false;
    };
  }, [sub, idToken, showToast, router]);
}

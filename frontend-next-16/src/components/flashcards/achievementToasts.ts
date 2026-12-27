// Session/quiz-end achievement check (W6.2): GET /achievements runs the
// server-side unlock checks; anything in `newUnlocked` becomes a toast.
// Max 2 toasts - with 3+ unlocks the second toast summarizes the rest.
// Silent no-op for anonymous users and on any failure.

import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";

interface AchievementEntry {
  id: string;
  name: string;
  description: string;
}

type ShowToast = (toast: {
  type: "success" | "error" | "warning" | "info";
  message: string;
  description?: string;
  duration?: number;
  actionUrl?: string;
  actionLabel?: string;
}) => void;

// Achievements are listed on the dashboard.
const PROMO_CARD = { actionUrl: "/user-dashboard?tab=progress", actionLabel: "See achievements" };

export async function notifyNewAchievements(showToast: ShowToast): Promise<void> {
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) return;
    const res = await makeAuthenticatedRequest("GET", "/f-api/v1/achievements", token);
    const catalog: AchievementEntry[] = res?.achievements ?? [];
    const fresh = ((res?.newUnlocked ?? []) as string[])
      .map((id) => catalog.find((a) => a.id === id))
      .filter((a): a is AchievementEntry => Boolean(a));
    if (fresh.length === 0) return;
    showToast({
      type: "info",
      message: `🏆 ${fresh[0].name}`,
      description: fresh[0].description,
      duration: 10000,
      ...PROMO_CARD,
    });
    if (fresh.length === 2) {
      showToast({
        type: "info",
        message: `🏆 ${fresh[1].name}`,
        description: fresh[1].description,
        duration: 10000,
        ...PROMO_CARD,
      });
    } else if (fresh.length > 2) {
      showToast({
        type: "info",
        message: `+${fresh.length - 1} more achievements`,
        description: "See your dashboard for the full list.",
        duration: 10000,
      });
    }
  } catch {
    // Celebration path only - never surface errors here.
  }
}

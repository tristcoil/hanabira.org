"use client";

import { makeAuthedRequest } from "@/features/parser/auth";
import { extractYouTubeVideoId } from "@/lib/youtube-utils";
import { getPersonalIdealPct } from "@/features/knowledge/comprehensibility";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

export type NextVideo = { videoId: string; url: string; title: string; channel: string; pct: number };

/** Which shelves of data/videoLibrary.ts hold each language's videos. */
const SHELF_OF: Record<StudyLang, (exportName: string) => boolean> = {
  ja: (name) => !name.startsWith("korean") && !name.startsWith("chinese"),
};

/**
 * Two or three library videos closest to the learner's ideal coverage, for
 * the end-of-video card and the empty player. Same ranking service as "Ready
 * for you" (/f-api/v1/comprehensible-content), scoped to the shared library
 * of `lang` so every result has a title. Logged-in only (ranking needs your
 * words); null when unavailable. The library module loads lazily - it is
 * only needed once a video has ended.
 */
export async function fetchNextVideos(
  excludeUrl: string,
  lang: StudyLang = "ja",
  count = 3
): Promise<NextVideo[] | null> {
  try {
    const lib = await import("@/data/videoLibrary");
    const catalog = new Map<string, { url: string; title: string; channel: string }>();
    for (const [key, value] of Object.entries(lib)) {
      if (!Array.isArray(value) || !SHELF_OF[lang](key)) continue;
      for (const v of value as { url?: string; customTitle?: string; customDescription?: string }[]) {
        const id = v?.url ? extractYouTubeVideoId(v.url) : null;
        if (!id || catalog.has(id)) continue;
        catalog.set(id, { url: v.url!, title: v.customTitle || "Untitled", channel: v.customDescription || "" });
      }
    }
    const exclude = extractYouTubeVideoId(excludeUrl);
    const ideal = getPersonalIdealPct();
    const res = await makeAuthedRequest<{ items?: { type: string; id: string; pct: number }[] }>(
      "POST",
      `/f-api/v1/comprehensible-content?ideal=${ideal}&limit=40&min=35&kinds=video&lang=${API_LANG[lang]}`,
      { ids: Array.from(catalog.keys()) },
    );
    const items = (res?.items ?? [])
      .filter((it) => it.type === "video" && it.id !== exclude && catalog.has(it.id))
      .sort((a, b) => Math.abs(a.pct - ideal) - Math.abs(b.pct - ideal))
      .slice(0, count);
    return items.map((it) => {
      const c = catalog.get(it.id)!;
      return { videoId: it.id, url: c.url, title: c.title, channel: c.channel, pct: Math.round(it.pct) };
    });
  } catch {
    return null;
  }
}

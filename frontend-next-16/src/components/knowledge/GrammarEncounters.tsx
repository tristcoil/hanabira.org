"use client";

/**
 * Where the learner has met a grammar point in their own content
 * (Knowledge Everywhere P4): watched videos, mined cards, graded readings,
 * from GET /f-api/v1/grammar-encounters/<title> (Japanese patterns only).
 *
 * At rest it is one muted caption ("Met in 3 videos · 2 cards · 1 story");
 * a tap opens the hits, each with a deep link (videos jump to the line).
 * Fetched once it scrolls into view, signed-in only. Renders nothing for
 * guests, for an unsearchable pattern, while nothing was found, or when
 * the service is down - an empty personal block is noise.
 */
import React, { useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";

interface VideoHit {
  text: string;
  startSeconds: number;
  matched: string[];
}

interface EncounterData {
  searchable: boolean;
  videos: { videoId: string; videoUrl: string; title: string; hits: VideoHit[] }[];
  cards: {
    cardId: string;
    word: string;
    sentence: string;
    english: string;
    videoUrl: string;
    startTime: number;
    matched: string[];
  }[];
  readings: { slug: string; title: string; hits: { text: string; english: string; matched: string[] }[] }[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Met in 3 videos · 2 cards · 1 story"; "" when nothing was found. */
export function encounterCaption(d: Pick<EncounterData, "videos" | "cards" | "readings">): string {
  const parts = [
    d.videos.length ? plural(d.videos.length, "video", "videos") : "",
    d.cards.length ? plural(d.cards.length, "card", "cards") : "",
    d.readings.length ? plural(d.readings.length, "story", "stories") : "",
  ].filter(Boolean);
  return parts.length ? `Met in ${parts.join(" · ")}` : "";
}

function formatTimestamp(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function highlight(text: string, matched: string[] | undefined): React.ReactNode {
  if (!matched?.length) return text;
  const nodes: React.ReactNode[] = [];
  let pos = 0;
  matched.forEach((comp, i) => {
    const idx = text.indexOf(comp, pos);
    if (idx < 0) return;
    if (idx > pos) nodes.push(text.slice(pos, idx));
    nodes.push(
      <mark key={i} className="bg-amber-100 dark:bg-[#ebcb8b]/30 text-gray-900 dark:text-[#eceff4] rounded px-0.5">
        {comp}
      </mark>
    );
    pos = idx + comp.length;
  });
  if (pos < text.length) nodes.push(text.slice(pos));
  return nodes;
}

const videoHref = (url: string, t: number) =>
  `/text-parser?type=youtube&url=${encodeURIComponent(url)}&t=${Math.floor(t || 0)}`;

const ROW =
  "flex items-start justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors";
const LINE = "text-sm text-gray-700 dark:text-[#d8dee9] leading-relaxed";
const META = "shrink-0 text-xs text-gray-400 dark:text-[#81a1c1]";

export default function GrammarEncounters({
  title,
  collapsed = true,
  className = "",
}: {
  title: string;
  /** Start closed (the caption only); false opens the hits at once. */
  collapsed?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [data, setData] = useState<EncounterData | null>(null);
  const [open, setOpen] = useState(!collapsed);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || !title) return;
    let cancelled = false;
    setData(null);
    (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        const res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/grammar-encounters/${encodeURIComponent(title)}`,
          token
        );
        if (!cancelled && res && Array.isArray(res.videos)) setData(res as EncounterData);
      } catch {
        /* guest or service down - render nothing */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, title]);

  const caption = data?.searchable ? encounterCaption(data) : "";
  // The sentinel stays mounted (zero height) so the observer has a target.
  if (!caption) return <div ref={ref} className={className} aria-hidden="true" />;

  return (
    <div ref={ref} className={className}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors"
      >
        {caption}
        <ChevronDownIcon className={`w-3.5 h-3.5 transform transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && data && (
        <ul className="mt-2 space-y-0.5">
          {data.videos.flatMap((v) =>
            v.hits.map((h, i) => (
              <li key={`v:${v.videoId}:${i}`}>
                <a href={videoHref(v.videoUrl, h.startSeconds)} className={ROW} title={v.title}>
                  <span className={LINE} lang="ja">
                    {highlight(h.text, h.matched)}
                  </span>
                  <span className={META}>▶ {formatTimestamp(h.startSeconds)}</span>
                </a>
              </li>
            ))
          )}
          {data.cards.map((c) => (
            <li key={`c:${c.cardId}`}>
              <a href={c.videoUrl ? videoHref(c.videoUrl, c.startTime) : "/my-vocabulary"} className={ROW}>
                <span className={LINE} lang="ja">
                  {highlight(c.sentence, c.matched)}
                </span>
                <span className={META} lang="ja">
                  {c.word}
                </span>
              </a>
            </li>
          ))}
          {data.readings.flatMap((r) =>
            r.hits.map((h, i) => (
              <li key={`r:${r.slug}:${i}`}>
                <a href={`/japanese/reading/${encodeURIComponent(r.slug)}`} className={ROW}>
                  <span className={LINE} lang="ja">
                    {highlight(h.text, h.matched)}
                  </span>
                  <span className={`${META} max-w-[8rem] truncate`}>{r.title}</span>
                </a>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

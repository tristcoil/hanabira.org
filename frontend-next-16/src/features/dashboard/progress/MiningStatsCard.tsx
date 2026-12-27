"use client";

/**
 * Sentence mining (#mining): words mined from immersion in the study
 * language - totals, a 30-day bar strip, the JLPT spread (Japanese only) and
 * the videos that gave the most words. One GET /f-api/v1/mining-stats?lang=;
 * ported from the pre-tabs dashboard. The total opens the mined words.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { FireIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { API_LANG, type StudyLang } from "@/lib/studyLang";
import { useCached } from "../shared/cachedRequest";
import { wordsHref } from "../shared/langTables";
import { card, cardBody, focusRing, hashTarget, inset, muted, primaryText, secondaryText, sectionHeader, sectionTitle, textLink } from "../shared/ui";
import { LoadingLines } from "./states";

interface MiningStats {
  total_words: number;
  words_today: number;
  streak: number;
  jlpt_distribution: Record<string, number>;
  daily_counts: Array<{ date: string; count: number }>;
  top_videos: Array<{ video_id: string; word_count: number; notes: string }>;
}

function parseMiningStats(raw: unknown): MiningStats | null {
  const v = raw as Partial<MiningStats> | null;
  if (!v || typeof v.total_words !== "number") return null;
  return {
    total_words: v.total_words,
    words_today: typeof v.words_today === "number" ? v.words_today : 0,
    streak: typeof v.streak === "number" ? v.streak : 0,
    jlpt_distribution: v.jlpt_distribution && typeof v.jlpt_distribution === "object" ? v.jlpt_distribution : {},
    daily_counts: Array.isArray(v.daily_counts) ? v.daily_counts : [],
    top_videos: Array.isArray(v.top_videos) ? v.top_videos : [],
  };
}

/** The JLPT spread reads the level from Japanese mined cards' notes. */
const JLPT_STRIP: Record<StudyLang, boolean> = { ja: true, };

const LEVEL_BAR: Record<string, string> = {
  N5: "bg-green-300 dark:bg-[#a3be8c]/60",
  N4: "bg-sky-300 dark:bg-[#88c0d0]/60",
  N3: "bg-purple-300 dark:bg-[#b48ead]/60",
  N2: "bg-orange-300 dark:bg-[#d08770]/60",
  N1: "bg-red-300 dark:bg-[#bf616a]/60",
};

/** The video's title from the mined card's notes ("Mined from YouTube | Video: <title> | N4"). */
function videoTitle(notes: string): string {
  const parts = (notes || "").split("|").map((p) => p.trim());
  if (parts.length < 2) return "Video";
  const named = parts.find((p) => p.startsWith("Video:"));
  if (named) return named.replace("Video:", "").trim();
  return parts.find((p) => !p.startsWith("Mined") && !p.startsWith("JLPT") && !p.startsWith("Channel") && !/^N[1-5]$/.test(p)) ?? "Video";
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function Tile({ value, label, icon, href }: { value: number; label: string; icon?: boolean; href?: string }) {
  const body: ReactNode = (
    <>
      <div className={`flex items-baseline justify-center gap-1 text-xl font-semibold tabular-nums ${primaryText}`}>
        {value.toLocaleString("en-US")}
        {icon && value > 0 && <FireIcon className="h-3.5 w-3.5 text-orange-400 dark:text-[#d08770]" aria-hidden="true" />}
      </div>
      <div className={`mt-0.5 text-xs ${muted}`}>{label}</div>
    </>
  );
  return href ? (
    <Link href={href} className={`${inset} block px-2 py-3 text-center decoration-gray-300 underline-offset-2 hover:underline dark:decoration-[#4c566a] ${focusRing}`}>
      {body}
    </Link>
  ) : (
    <div className={`${inset} px-2 py-3 text-center`}>{body}</div>
  );
}

export default function MiningStatsCard({ lang }: { lang: StudyLang }) {
  const { data: stats, loading } = useCached(`/f-api/v1/mining-stats?lang=${API_LANG[lang]}`, { parse: parseMiningStats });
  const jlpt = JLPT_STRIP[lang];
  const max = Math.max(1, ...(stats?.daily_counts.map((d) => d.count) ?? []));
  const jlptTotal = Object.values(stats?.jlpt_distribution ?? {}).reduce((a, b) => a + b, 0) || 1;

  return (
    <section id="mining" aria-labelledby="mining-title" className={`${hashTarget} ${card}`}>
      <div className={sectionHeader}>
        <h3 id="mining-title" className={sectionTitle}>
          <SparklesIcon className="h-5 w-5" aria-hidden="true" />
          Sentence mining
        </h3>
        <Link href="/my-vocabulary" className={textLink}>
          Saved words →
        </Link>
      </div>
      <div className={`${cardBody} space-y-4`}>
        {loading && !stats ? (
          <LoadingLines lines={3} />
        ) : !stats ? (
          <p className={`text-sm italic ${muted}`}>No mining data yet - mine words from YouTube or Netflix to see them here.</p>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-2">
              <Tile value={stats.total_words} label="Total" href={wordsHref({ source: "mined" })} />
              <Tile value={stats.words_today} label="Today" />
              <Tile value={stats.streak} label="Streak" icon />
              <Tile value={stats.top_videos.length} label="Videos" />
            </div>

            {stats.daily_counts.length > 0 && (
              <div className={`${inset} px-3 py-3`}>
                <div className={`mb-2 flex justify-between text-xs ${muted}`}>
                  <span>Last 30 days</span>
                  <span>{stats.daily_counts.reduce((sum, d) => sum + d.count, 0).toLocaleString("en-US")} words</span>
                </div>
                <div className="flex h-14 items-end gap-[2px]">
                  {stats.daily_counts.map((day, i) => (
                    <div
                      key={day.date}
                      title={`${shortDate(day.date)}: ${day.count}`}
                      className={`flex-1 rounded-sm ${
                        day.count === 0
                          ? "bg-gray-200/60 dark:bg-[#3b4252]"
                          : i === stats.daily_counts.length - 1
                            ? "bg-green-400 dark:bg-[#a3be8c]"
                            : "bg-indigo-300 dark:bg-[#5e81ac]"
                      }`}
                      // eslint-disable-next-line react/forbid-dom-props
                      style={{ height: `${Math.max((day.count / max) * 100, 3)}%` }}
                    />
                  ))}
                </div>
                <div className={`mt-1 flex justify-between text-xs ${muted}`}>
                  <span>{shortDate(stats.daily_counts[0].date)}</span>
                  <span>Today</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {jlpt && (
                <div className={`${inset} px-3 py-3`}>
                  <h4 className={`mb-2 text-xs font-medium ${muted}`}>JLPT level</h4>
                  <ul className="space-y-2">
                    {(["N5", "N4", "N3", "N2", "N1"] as const).map((level) => {
                      const count = stats.jlpt_distribution[level] || 0;
                      return (
                        <li key={level} className="flex items-center gap-2 text-xs">
                          <span className={`w-5 font-medium ${muted}`}>{level}</span>
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200/60 dark:bg-[#3b4252]">
                            {/* eslint-disable-next-line react/forbid-dom-props */}
                            <span
                              className={`block h-full rounded-full ${LEVEL_BAR[level]}`}
                              style={{ width: `${(count / jlptTotal) * 100}%` }}
                            />
                          </span>
                          <span className={`w-8 text-right tabular-nums ${muted}`}>{count}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {stats.top_videos.length > 0 && (
                <div className={`${inset} px-3 py-3`}>
                  <h4 className={`mb-2 text-xs font-medium ${muted}`}>Top videos</h4>
                  <ol className="divide-y divide-gray-200 dark:divide-[#4c566a]">
                    {stats.top_videos.slice(0, 5).map((video, i) => (
                      <li key={`${video.video_id}-${i}`} className="flex items-center gap-2 py-1.5 text-xs first:pt-0 last:pb-0">
                        <span className={`w-3 text-right tabular-nums ${muted}`}>{i + 1}</span>
                        <span className={`flex-1 truncate ${secondaryText}`}>{videoTitle(video.notes)}</span>
                        <span className={`tabular-nums ${muted}`}>{video.word_count}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

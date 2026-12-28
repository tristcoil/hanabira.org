"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { ClockIcon, SparklesIcon } from "@heroicons/react/24/outline";
import {
  CONVERSATION_CATEGORIES,
  ConversationCatalogEntry,
  ConversationCategory,
  keyWordFit,
} from "@/data/conversationCatalog";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import type { StudyLang } from "@/lib/studyLang";
import {
  ConversationProgressMap,
  loadConversationProgress,
  pullConversationProgress,
} from "./progress";

export default function ConversationIndexGrid({
  entries,
  basePath = "/japanese/conversations",
  titleLang = "ja",
  lang = "ja",
  keyWords,
}: {
  entries: ConversationCatalogEntry[];
  basePath?: string;
  /** lang attribute of the native-script title (CJK glyph shapes follow it) */
  titleLang?: string;
  /** The scenarios' study language (whose knowledge the fit reads). */
  lang?: StudyLang;
  /** Key vocabulary per scenario slug - powers the muted "9/14 words" fit. */
  keyWords?: Record<string, string[]>;
}) {
  // Personal fit, signed-in learners only: one read of the shared knowledge
  // union over every scenario's key words (no request of its own).
  const { user } = useUser();
  const allKeyWords = useMemo(() => keyWords ? Object.values(keyWords).flat() : [], [user, keyWords]);
  const { get, ready } = useLexemeStates(allKeyWords, lang);
  const showFit = ready && allKeyWords.length > 0;
  const [progress, setProgress] = useState<ConversationProgressMap>({});
  const [category, setCategory] = useState<ConversationCategory | "all">("all");
  useEffect(() => {
    setProgress(loadConversationProgress());
    // Signed-in: merge the account copy so endings from other devices show.
    let cancelled = false;
    pullConversationProgress().then((merged) => {
      if (!cancelled && merged) setProgress(merged);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Chips only for catalogs that carry categories, and only categories in use.
  const categories = CONVERSATION_CATEGORIES.map((c) => ({
    ...c,
    count: entries.filter((e) => e.category === c.id).length,
  })).filter((c) => c.count > 0);
  const visible =
    category === "all" ? entries : entries.filter((e) => e.category === category);

  const totalEndings = entries.reduce((sum, e) => sum + e.endings, 0);
  const foundEndings = entries.reduce(
    (sum, e) => sum + Math.min(e.endings, progress[e.slug]?.endings.length ?? 0),
    0
  );

  const chip = (active: boolean) =>
    `shrink-0 inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
      active
        ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-indigo-300 dark:border-[#5e81ac] text-indigo-700 dark:text-[#88c0d0]"
        : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
    }`;

  return (
    <div>
      {(categories.length > 1 || foundEndings > 0) && (
        <div className="mb-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
          {categories.length > 1 ? (
            <div
              role="group"
              aria-label="Filter scenarios by situation"
              className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                aria-pressed={category === "all"}
                onClick={() => setCategory("all")}
                className={chip(category === "all")}
              >
                All
                <span className="ml-1.5 text-gray-400 dark:text-[#81a1c1]">{entries.length}</span>
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={category === c.id}
                  onClick={() => setCategory(c.id)}
                  className={chip(category === c.id)}
                >
                  {c.label}
                  <span className="ml-1.5 text-gray-400 dark:text-[#81a1c1]">{c.count}</span>
                </button>
              ))}
            </div>
          ) : (
            <span />
          )}
          {foundEndings > 0 && (
            <div
              className="shrink-0 flex items-center gap-2 text-xs text-gray-500 dark:text-[#81a1c1]"
              title="Endings you have discovered across all scenarios"
            >
              <SparklesIcon className="w-4 h-4" />
              <span>
                {foundEndings}/{totalEndings} endings found
              </span>
              <span className="w-20 h-1 rounded-full bg-gray-200 dark:bg-[#4c566a] overflow-hidden" aria-hidden="true">
                <span
                  className="block h-full rounded-full bg-indigo-500 dark:bg-[#88c0d0]"
                  style={{ width: `${Math.round((foundEndings / totalEndings) * 100)}%` }}
                />
              </span>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visible.map((entry) => {
          const collected = progress[entry.slug]?.endings.length ?? 0;
          const finished = (progress[entry.slug]?.completions ?? 0) > 0;
          const inProgress = !!progress[entry.slug]?.started && !finished;
          return (
            <Link
              key={entry.slug}
              href={`${basePath}/${entry.slug}`}
              className="group rounded-xl overflow-hidden bg-white dark:bg-[#3b4252] shadow dark:shadow-lg dark:border dark:border-[#4c566a] hover:shadow-xl transition-shadow flex flex-col focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]"
            >
              <div className="relative aspect-video overflow-hidden bg-gray-50 dark:bg-[#2e3440]">
                {entry.image ? (
                  <Image
                    src={entry.image.src}
                    alt={entry.image.alt}
                    fill
                    sizes="(min-width: 1024px) 400px, (min-width: 768px) 50vw, 100vw"
                    className="object-cover opacity-80 saturate-[.85] dark:brightness-[.8] group-hover:opacity-100 group-hover:saturate-100 group-hover:scale-105 transition-all duration-300"
                  />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-6xl" aria-hidden="true">
                    {entry.heroEmoji}
                  </span>
                )}
                {finished && (
                  <span className="absolute top-2 left-2 px-2 py-1 rounded-md text-xs font-medium bg-[#a3be8c]/90 text-[#2e3440]">
                    {collected}/{entry.endings} endings
                  </span>
                )}
                {inProgress && (
                  <span className="absolute top-2 left-2 px-2 py-1 rounded-md text-xs font-medium bg-[#5e81ac]/90 text-white">
                    ▶ in progress
                  </span>
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col">
                <p lang={titleLang} className="text-sm text-gray-500 dark:text-[#81a1c1]">
                  {entry.titleJp}
                </p>
                <h3 className="text-base font-semibold line-clamp-2 text-gray-900 dark:text-[#eceff4]">
                  {entry.title}
                </h3>
                <p className="mt-1 text-sm line-clamp-2 text-gray-600 dark:text-[#d8dee9] flex-1">
                  {entry.description}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-[#81a1c1]">
                  <span>{entry.jlptBand}</span>
                  <span className="inline-flex items-center">
                    <ClockIcon className="w-3.5 h-3.5 mr-1" />
                    {entry.estMinutes} min
                  </span>
                  <span className="inline-flex items-center">
                    <SparklesIcon className="w-3.5 h-3.5 mr-1" />
                    {entry.endings} endings
                  </span>
                  {showFit && keyWords?.[entry.slug]?.length ? (() => {
                    const fit = keyWordFit(keyWords[entry.slug], (w) => get(w)?.tier === "known");
                    return (
                      <span className="tabular-nums" title="Key words of this scenario you already know">
                        {fit.known}/{fit.total} words
                      </span>
                    );
                  })() : null}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, PlayIcon } from "@heroicons/react/24/outline";
import { useUser } from "@/lib/localUser";
import { fetchNextVideos, type NextVideo } from "@/features/coverage/nextVideos";
import { readWatchEntry, watchedPct, watchHref, type WatchEntry } from "@/features/today/watchEntry";
import type { StudyLang } from "@/lib/studyLang";

/** Where each language's own video library lives. */
export const VIDEO_LIBRARY_HREF: Record<StudyLang, string> = {
  ja: "/comprehensible",
};

interface NextAtYourLevelProps {
  lang: StudyLang;
  /** The video just watched (recap) - never suggested again. */
  excludeUrl?: string;
  /** "list": the recap's stacked rows. "row": the empty player's one calm row. */
  layout: "list" | "row";
  onNavigate?: () => void;
}

const videoHref = (v: NextVideo, lang: StudyLang) =>
  `/text-parser?type=youtube&url=${encodeURIComponent(v.url)}&lang=${lang}`;

const THUMB =
  "w-full h-full object-cover opacity-80 saturate-[.85] dark:brightness-[.8] group-hover:opacity-100 group-hover:saturate-100 transition";

/**
 * Library videos closest to the learner's ideal coverage, captioned with how
 * much of each they already know. Shared by the session recap (list) and the
 * empty player under the URL form (row, plus "Continue: <title>").
 */
export default function NextAtYourLevel({ lang, excludeUrl = "", layout, onNavigate }: NextAtYourLevelProps) {
  const [next, setNext] = useState<NextVideo[] | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setNext(undefined);
    fetchNextVideos(excludeUrl, lang).then((v) => {
      if (!cancelled) setNext(v);
    });
    return () => { cancelled = true; };
  }, [excludeUrl, lang]);

  if (layout === "row") return <NextRow lang={lang} next={next} />;

  return (
    <div>
      <h3 className="text-xs font-medium text-gray-500 dark:text-[#81a1c1] mb-2">Next at your level</h3>
      {next === undefined ? (
        <p className="text-sm text-gray-400 dark:text-[#81a1c1] italic">Finding videos at your level…</p>
      ) : next && next.length > 0 ? (
        <ul className="space-y-1">
          {next.map((v) => (
            <li key={v.videoId}>
              <Link
                href={videoHref(v, lang)}
                onClick={onNavigate}
                className="group flex items-center gap-3 -mx-2 p-2 rounded-lg hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
              >
                <div className="w-24 aspect-video flex-shrink-0 overflow-hidden rounded-md bg-gray-100 dark:bg-[#2e3440]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`https://img.youtube.com/vi/${v.videoId}/mqdefault.jpg`} alt="" loading="lazy" className={THUMB} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm text-gray-900 dark:text-[#eceff4] line-clamp-2">{v.title}</p>
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1]">You know {v.pct}%</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Link
          href={VIDEO_LIBRARY_HREF[lang]}
          className="inline-flex items-center gap-1 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
        >
          Browse videos at your level <ArrowRightIcon className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
  );
}

/** The empty player's row: resume line + up to three dormant thumbnails. */
function NextRow({ lang, next, }: { lang: StudyLang; next: NextVideo[] | null | undefined; }) {
  const { user } = useUser();
  const [resume, setResume] = useState<WatchEntry | null>(null);
  useEffect(() => {
    setResume(user?.sub ? readWatchEntry(user.sub) : null);
  }, [user?.sub]);

  const hasVideos = next === undefined || (next && next.length > 0);
  if (!resume && !hasVideos) return null;
  const pct = resume ? watchedPct(resume) : 0;

  return (
    <div className="mt-6 w-full max-w-2xl mx-auto text-left">
      {/* Reserved line: the resume entry is read after mount. */}
      <div className="min-h-[1.25rem]">
        {resume && (
          <Link
            href={watchHref(resume)}
            className="inline-flex max-w-full items-center gap-1.5 text-sm text-gray-600 dark:text-[#d8dee9] hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors"
          >
            <PlayIcon className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1]" />
            <span className="flex-shrink-0">Continue:</span>
            <span className="truncate">{resume.title || "your last video"}</span>
            {pct > 0 && <span className="flex-shrink-0 text-gray-400 dark:text-[#81a1c1] tabular-nums">· {pct}%</span>}
          </Link>
        )}
      </div>
      {hasVideos && (
        <ul className="mt-3 flex gap-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {next === undefined
            ? [0, 1, 2].map((i) => (
                <li key={i} aria-hidden="true" className="w-40 sm:flex-1 flex-shrink-0">
                  <div className="aspect-video rounded-md bg-gray-100 dark:bg-[#3b4252]" />
                  <div className="mt-1.5 h-8" />
                </li>
              ))
            : next!.map((v) => (
                <li key={v.videoId} className="w-40 sm:flex-1 flex-shrink-0 min-w-0">
                  <Link href={videoHref(v, lang)} className="group block">
                    <div className="aspect-video overflow-hidden rounded-md bg-gray-100 dark:bg-[#3b4252]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://img.youtube.com/vi/${v.videoId}/mqdefault.jpg`}
                        alt=""
                        loading="lazy"
                        className={`${THUMB} group-hover:scale-105`}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-gray-600 dark:text-[#d8dee9] line-clamp-1 group-hover:text-indigo-700 dark:group-hover:text-[#88c0d0] transition-colors">
                      {v.title}
                    </p>
                    <p className="text-xs text-gray-400 dark:text-[#81a1c1] tabular-nums">You know {v.pct}%</p>
                  </Link>
                </li>
              ))}
        </ul>
      )}
    </div>
  );
}

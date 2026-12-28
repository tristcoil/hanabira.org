"use client";

import { useRouter } from "next/navigation";
import { PlayCircleIcon } from "@heroicons/react/24/outline";

/** The landing page's sample video (Bite Size Japanese). */
const DEMO_VIDEO_ID = "J7BXhKSqH6o";

/** Compact banner linking grammar pages to the immersion demo. */
export default function DemoCallout({ lang = "ja" }: { lang?: "ja" }) {
  const router = useRouter();
  const languageName = "Japanese";

  const openDemo = () => {
    const params = new URLSearchParams({
      type: "youtube",
      url: `https://www.youtube.com/watch?v=${DEMO_VIDEO_ID}`,
      lang,
    });
    router.push(`/text-parser?${params.toString()}`);
  };

  return (
    <button
      type="button"
      onClick={openDemo}
      className="w-full flex items-center gap-2 px-3 py-2 mb-2 rounded-md bg-white dark:bg-nord1 border border-indigo-200 dark:border-[#5e81ac]/40 hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/10 transition-colors text-sm text-gray-800 dark:text-nord6 text-left"
    >
      <PlayCircleIcon className="h-4 w-4 shrink-0 text-indigo-500 dark:text-[#88c0d0]" />
      <span className="flex-1">
        Watch real {languageName} with interactive subtitles
      </span>
      <span aria-hidden className="text-indigo-500 dark:text-[#88c0d0]">→</span>
    </button>
  );
}

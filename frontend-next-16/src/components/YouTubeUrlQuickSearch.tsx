"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function YouTubeUrlQuickSearch() {
  const [url, setUrl] = useState("https://www.youtube.com/watch?v=J7BXhKSqH6o");
  const lang = "ja";
  const router = useRouter();

  const openDemo = (demoLang: "ja") => {
    const videoUrl = "https://www.youtube.com/watch?v=J7BXhKSqH6o";
    const params = new URLSearchParams({ type: "youtube", url: videoUrl, lang: demoLang });
    router.push(`/text-parser?${params.toString()}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    const params = new URLSearchParams({ type: "youtube", url: trimmed, lang });
    router.push(`/text-parser?${params.toString()}`);
  };

  return (
    <div className="mt-5 w-full max-w-xl">
      <p className="block text-sm font-semibold text-gray-800 mb-1">
        ▶ Now see it on real video, with audio and subtitles
      </p>
      <div className="grid grid-cols-2 gap-2">
        {/* Japanese demo */}
        <div className="rounded-lg overflow-hidden border border-gray-200 bg-gray-50 hover:border-indigo-200 transition-all">
        <button
          type="button"
          onClick={() => openDemo("ja")}
          className="block w-full text-left group cursor-pointer"
        >
          <div className="relative w-full aspect-video overflow-hidden bg-gray-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://img.youtube.com/vi/J7BXhKSqH6o/mqdefault.jpg"
              alt="Japanese immersion demo"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/30 transition-colors">
              <svg className="w-7 h-7 text-white drop-shadow" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-2 py-1.5">
            <svg width="14" height="14" fill="none" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className="flex-shrink-0">
              <g clipPath="url(#jp-qs-a)">
                <path d="M12 24c6.627 0 12-5.373 12-12S18.627 0 12 0 0 5.373 0 12s5.373 12 12 12Z" fill="#F0F0F0"/>
                <path d="M12 17.218a5.217 5.217 0 1 0 0-10.435 5.217 5.217 0 0 0 0 10.435Z" fill="#D80027"/>
              </g>
              <defs><clipPath id="jp-qs-a"><path fill="#fff" d="M0 0h24v24H0z"/></clipPath></defs>
            </svg>
            <span className="text-[11px] font-medium text-gray-600 group-hover:text-indigo-700 transition-colors">Japanese</span>
          </div>
        </button>
          <a
            href="https://www.youtube.com/channel/UCc8QJqwkWe9RcKYZTY2Ezuw"
            target="_blank"
            rel="noopener noreferrer"
            className="block truncate border-t border-gray-100 px-2 py-1 text-[10px] text-gray-400 hover:text-red-600 transition-colors"
          >
            Video by Bite Size Japanese
          </a>
        </div>

      </div>

      {/* Paste any URL */}
      <form onSubmit={handleSubmit} className="mt-4">
        <label htmlFor="yt-url" className="block text-xs font-medium text-gray-500 mb-1.5">
          Or paste any YouTube URL
        </label>
        <div className="flex items-stretch gap-2">
          <div className="relative flex-1 min-w-0">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9" />
              </svg>
            </div>
            <input
              id="yt-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="block w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-10 pr-3 text-sm text-gray-900 placeholder-gray-400 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none transition-colors"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 transition-colors"
          >
            <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
            Go
          </button>
        </div>
      </form>

      {/* Explore all features link */}
      <a
        href="/immersion-landing"
        className="mt-3 flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 hover:border-indigo-300 transition-all text-xs font-medium text-indigo-700 group"
      >
        <svg className="h-3.5 w-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z" />
        </svg>
        Explore all immersion features
        <svg className="h-3 w-3 flex-shrink-0 group-hover:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
        </svg>
      </a>
    </div>
  );
}

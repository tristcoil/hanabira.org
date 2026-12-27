"use client";

// "Where did they say that?" - a search over every line of the volume that has
// text. A result jumps to its page and opens the bubble.

import { useMemo, useState } from "react";
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useReader } from "./store";
import { searchBlocks } from "./pageTools";

export default function SearchOverlay() {
  const open = useReader((s) => s.searchOpen);
  const ocr = useReader((s) => s.ocr);
  const [query, setQuery] = useState("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const results = useMemo(() => searchBlocks(query), [query, ocr]);
  if (!open) return null;
  const close = () => {
    useReader.getState().set({ searchOpen: false });
    setQuery("");
  };
  const textPages = Object.keys(ocr).length;
  return (
    <div className="absolute inset-x-0 top-0 z-30 flex justify-center px-3 pt-14" role="dialog" aria-label="Search this volume">
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-[#4c566a] dark:bg-[#3b4252]">
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-[#81a1c1]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              if (e.key === "Enter" && results[0]) {
                const r = results[0];
                useReader.getState().goTo(r.page);
                useReader.getState().select(r.page, r.block);
                close();
              }
            }}
            lang="ja"
            placeholder="Find a line in this volume…"
            aria-label="Search this volume"
            className="block w-full border-0 bg-transparent py-3 pl-10 pr-10 text-sm text-gray-900 placeholder-gray-400 focus:ring-0 dark:text-[#eceff4] dark:placeholder-[#81a1c1]"
          />
          <button type="button" onClick={close} aria-label="Close search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]">
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
        {query.trim() && (
          <div className="max-h-72 divide-y divide-gray-100 overflow-y-auto border-t border-gray-100 dark:divide-[#434c5e] dark:border-[#434c5e]">
            {results.length === 0 ? (
              <p className="px-4 py-3 text-sm italic text-gray-500 dark:text-[#81a1c1]">
                Not on the {textPages} page{textPages === 1 ? "" : "s"} with text.
              </p>
            ) : (
              results.map(({ page, block }, i) => (
                <button
                  key={`${page}:${i}`}
                  type="button"
                  onClick={() => {
                    useReader.getState().goTo(page);
                    useReader.getState().select(page, block);
                    close();
                  }}
                  className="flex w-full items-baseline gap-3 px-4 py-2.5 text-left transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e]"
                >
                  <span className="flex-shrink-0 text-xs tabular-nums text-gray-400 dark:text-[#81a1c1]">p.{page + 1}</span>
                  <span lang="ja" className="line-clamp-2 text-sm text-gray-700 dark:text-[#d8dee9]">{block.text}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

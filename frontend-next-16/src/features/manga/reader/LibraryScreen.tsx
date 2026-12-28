"use client";

// The shelf page. A returning reader sees their library; a first-time visitor
// sees the reader itself (a picture of the free sample, one tap to open it).
// Everything else - how to open files, what happens to your pages, the FAQ -
// is quiet, and the legal detail sits behind one disclosure instead of three
// boxes.

import { useState } from "react";
import {
  ArrowUpTrayIcon,
  FolderOpenIcon,
  PlayCircleIcon,
  ShieldCheckIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import MangaShelf from "../MangaShelf";
import { mangaReaderFaq } from "@/app/manga-reader/faq";
import { useReader } from "./store";
import { handleDrop, isInSession, loadSample, openFolder, openFromShelf, pickFiles, removeFromShelf, renameVolume } from "./volume";
import { openRefresher, showWordsFor } from "./vocab";

export default function LibraryScreen() {
  const library = useReader((s) => s.library);
  const shelfCoverage = useReader((s) => s.shelfCoverage);
  useReader((s) => s.sessionList); // re-render when this tab's volumes change
  const [dragging, setDragging] = useState(false);
  const readyIds = new Set(library.filter((v) => isInSession(v.id)).map((v) => v.id));
  const firstVisit = library.length === 0;

  return (
    <div
      className="min-h-screen bg-gray-50 dark:bg-[#2e3440]"
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer?.types?.includes("Files")) setDragging(true);
      }}
      onDragLeave={(e) => {
        const next = e.relatedTarget as Node | null;
        if (!next || !(e.currentTarget as Node).contains(next)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleDrop(e.dataTransfer);
      }}
    >
      <header className="bg-white shadow-sm dark:bg-[#3b4252] dark:shadow-lg">
        <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 lg:px-8">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">Manga Reader</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
            Tap any speech bubble to read it - readings, meanings and grammar, right on the page.
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {firstVisit ? (
          <button
            type="button"
            onClick={() => void loadSample()}
            aria-label="Read the free sample manga"
            className="group relative block w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-900 text-left shadow-lg transition-shadow hover:shadow-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:border-[#4c566a] dark:focus:ring-[#88c0d0]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/img/screenshots/manga-reader-sample-1600.webp"
              srcSet="/img/screenshots/manga-reader-sample-960.webp 960w, /img/screenshots/manga-reader-sample-1600.webp 1600w"
              sizes="(max-width: 1024px) 100vw, 1024px"
              width={1600}
              height={1000}
              fetchPriority="high"
              decoding="async"
              alt="The manga reader with a bubble of the free sample open: the line with furigana, its words and a Kyoto-dialect note"
              className="max-h-[420px] w-full object-cover object-top opacity-95 transition-opacity group-hover:opacity-100"
              draggable={false}
            />
            <span className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-gray-900/80 to-transparent px-4 pb-5 pt-16">
              <span className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition-colors group-hover:bg-indigo-700 dark:bg-[#5e81ac] dark:group-hover:bg-[#81a1c1]">
                <PlayCircleIcon className="h-5 w-5" />
                Read the sample
              </span>
            </span>
          </button>
        ) : (
          <MangaShelf
            volumes={library}
            onOpen={(v) => { void openFromShelf(v); }}
            onRemove={(id) => { void removeFromShelf(id); }}
            onRename={renameVolume}
            onShowWords={(title, records) => { void showWordsFor(title, records); }}
            onReview={openRefresher}
            coverage={shelfCoverage}
            readyIds={readyIds}
          />
        )}

        <div id="own-manga" className="scroll-mt-8">
          <section
              className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors sm:p-8 ${
                dragging
                  ? "border-indigo-500 bg-indigo-50 dark:border-[#88c0d0] dark:bg-[#3b4252]"
                  : "border-gray-300 bg-white dark:border-[#4c566a] dark:bg-[#3b4252]"
              }`}
            >
              <ArrowUpTrayIcon className="mx-auto h-8 w-8 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
              <h2 className="mt-3 text-lg font-medium text-gray-900 dark:text-[#eceff4]">{dragging ? "Drop to open" : "Open your manga"}</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-[#81a1c1]">
                Page images, .cbz/.zip archives or a whole folder - with its .mokuro file if you have one.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={pickFiles}
                  className="inline-flex items-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1] dark:focus:ring-[#88c0d0]"
                >
                  Choose files
                </button>
                <button
                  type="button"
                  onClick={() => void openFolder()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a]"
                >
                  <FolderOpenIcon className="h-4 w-4" />
                  Open a folder
                </button>
              </div>
              {!firstVisit && (
                <button
                  type="button"
                  onClick={() => void loadSample()}
                  className="mt-3 text-sm text-indigo-600 hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]"
                >
                  or read the sample manga
                </button>
              )}
            </section>
        </div>

        <details className="group rounded-lg bg-white px-4 py-3 shadow dark:bg-[#3b4252] dark:shadow-lg sm:px-6">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-gray-700 dark:text-[#d8dee9]">
            <ShieldCheckIcon className="h-5 w-5 flex-shrink-0 text-green-600 dark:text-[#a3be8c]" aria-hidden="true" />
            <span className="flex-1">
              <span className="font-medium">Private by design.</span> Your pages are read from your device and never stored on our server.
            </span>
            <ChevronDownIcon className="h-4 w-4 flex-shrink-0 text-gray-400 transition-transform group-open:rotate-180 dark:text-[#81a1c1]" />
          </summary>
          <div className="mt-3 space-y-2 border-t border-gray-100 pt-3 text-sm leading-relaxed text-gray-600 dark:border-[#434c5e] dark:text-[#d8dee9]">
            <p>When you ask for a page&apos;s text, that page is sent once to the text reader, held in memory while it is read, and discarded. Translations and grammar work on the text only.</p>
            <p>Text and your place are kept in this browser, matched to the page images - renaming or re-zipping files never reads a page twice. With sync on, text and positions (never images) follow you to your other devices.</p>
            <p>&quot;Keep on this device&quot; copies a volume&apos;s pages into this browser&apos;s own storage so it reopens without picking files. They are never uploaded.</p>
            <p className="text-gray-500 dark:text-[#81a1c1]">
              Only open manga you own or have licensed - for example from{" "}
              <a href="https://bookwalker.jp/" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700 dark:hover:text-[#d8dee9]">BookWalker Japan</a>. You are responsible for having the right to use what you open, and the service accepts no liability for how you use it.
            </p>
          </div>
        </details>

        <section className="overflow-hidden rounded-lg bg-white shadow dark:bg-[#3b4252] dark:shadow-lg">
          <h2 className="border-b border-gray-200 px-4 py-4 text-lg font-medium text-gray-900 dark:border-[#4c566a] dark:text-[#eceff4] sm:px-6">
            Questions
          </h2>
          <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
            {mangaReaderFaq.map(({ q, a }) => (
              <details key={q} className="group px-4 py-3 sm:px-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium text-gray-700 transition-colors hover:text-indigo-600 dark:text-[#eceff4] dark:hover:text-[#88c0d0]">
                  {q}
                  <ChevronDownIcon className="h-4 w-4 flex-shrink-0 text-gray-400 transition-transform group-open:rotate-180 dark:text-[#81a1c1]" />
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-[#d8dee9]">{a}</p>
              </details>
            ))}
          </div>
          <p className="border-t border-gray-100 px-4 py-3 text-xs text-gray-500 dark:border-[#434c5e] dark:text-[#81a1c1] sm:px-6">
            mokuro is an open-source project by kha-white:{" "}
            <a href="https://github.com/kha-white/mokuro" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700 dark:hover:text-[#d8dee9]">
              github.com/kha-white/mokuro
            </a>
          </p>
        </section>

      </main>
    </div>
  );
}

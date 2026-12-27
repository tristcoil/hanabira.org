"use client";

// The reader's smaller dialogs: why reading text needs an account, the
// keyboard shortcuts, the privacy note (it used to be a ⚖️ icon on the
// toolbar, and a second copy in a hover-only popover), and the refresher - the
// words mined from a series, to go over before the next volume.

import { useState, type ReactNode } from "react";
import { XMarkIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { playWord } from "../speech";
import { useReader } from "./store";
import { Kbd } from "./ui";

function Modal({ label, onClose, children, width = "sm:max-w-md" }: { label: string; onClose: () => void; children: ReactNode; width?: string }) {
  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={label}>
      <div className="absolute inset-0 bg-gray-500/75 dark:bg-black/80" onClick={onClose} aria-hidden="true" />
      <div className={`relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl dark:bg-[#3b4252] sm:rounded-xl ${width}`}>
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-[#4c566a]">
          <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">{label}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ["← →", "Turn the page (follows the reading direction)"],
  ["Space", "Next bubble - Shift+Space for the previous one"],
  ["N", "Next i+1 bubble"],
  ["/", "Search this volume"],
  ["F", "Full screen"],
  ["+ − 0", "Zoom in, out, reset"],
  ["Esc", "Close whatever is open"],
];

export function ShortcutsHelp() {
  const open = useReader((s) => s.shortcutsOpen);
  if (!open) return null;
  return (
    <Modal label="Keyboard shortcuts" onClose={() => useReader.getState().set({ shortcutsOpen: false })}>
      <dl className="divide-y divide-gray-100 px-5 py-2 dark:divide-[#434c5e]">
        {SHORTCUTS.map(([keys, what]) => (
          <div key={keys} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-sm text-gray-700 dark:text-[#d8dee9]">{what}</dt>
            <dd><Kbd>{keys}</Kbd></dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export function PrivacyNote({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <Modal label="Privacy & your pages" onClose={onClose}>
      <div className="space-y-3 px-5 py-4 text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">
        <p>Your pages are read from your own device. Our server never stores your manga images.</p>
        <p>
          When you ask for a page&apos;s text, that page is sent once to the text reader, held in memory while it is
          read, and discarded. Translations and grammar work on the text only, never the image.
        </p>
        <p>
          Text, reading position and your word list are saved in this browser - matched to the page images, so
          renaming or re-zipping files never reads a page twice. With sync on, the same text and
          positions (never images) follow you to your other devices.
        </p>
        <p>
          &quot;Keep on this device&quot; copies a volume&apos;s pages into this browser&apos;s own storage so it reopens
          without picking files. They are never uploaded, and one click removes them.
        </p>
        <p className="text-gray-500 dark:text-[#81a1c1]">
          Only use manga you own or have licensed - for example from{" "}
          <a href="https://bookwalker.jp/" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-700 dark:hover:text-[#d8dee9]">
            BookWalker Japan
          </a>
          . You are responsible for having the right to use what you open here.
        </p>
      </div>
    </Modal>
  );
}

/** Words mined from a series, to go over before its next volume. */
export function Refresher() {
  const refresher = useReader((s) => s.refresher);
  const [shown, setShown] = useState<Set<string>>(new Set());
  if (!refresher) return null;
  const close = () => {
    useReader.getState().set({ refresher: null });
    setShown(new Set());
  };
  return (
    <Modal label={`Before you read on: ${refresher.title}`} onClose={close} width="sm:max-w-lg">
      {refresher.words.length === 0 ? (
        <p className="px-5 py-6 text-sm italic text-gray-500 dark:text-[#81a1c1]">No cards made from this series yet - tap a word while you read and press + Card.</p>
      ) : (
        <>
          <p className="px-5 pt-3 text-xs text-gray-500 dark:text-[#81a1c1]">
            {refresher.words.length} word{refresher.words.length === 1 ? "" : "s"} you carded from it. Tap one to check yourself. Your spaced reviews stay in Flashcards.
          </p>
          <ul className="divide-y divide-gray-100 dark:divide-[#434c5e]">
            {refresher.words.map((w) => {
              const open = shown.has(w.w);
              return (
                <li key={w.w}>
                  <button
                    type="button"
                    onClick={() => setShown((prev) => { const next = new Set(prev); if (next.has(w.w)) next.delete(w.w); else next.add(w.w); return next; })}
                    className="flex w-full items-start gap-3 px-5 py-3 text-left transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e]"
                  >
                    <span className="min-w-0 flex-1">
                      <span lang="ja" className="text-base font-medium text-gray-900 dark:text-[#eceff4]">{w.w}</span>
                      {open ? (
                        <>
                          {w.r && <span lang="ja" className="ml-2 text-sm text-gray-500 dark:text-[#81a1c1]">{w.r}</span>}
                          {w.g && <span className="mt-0.5 block text-sm text-gray-700 dark:text-[#d8dee9]">{w.g}</span>}
                          {w.s && <span lang="ja" className="mt-1 block border-l-2 border-gray-300 pl-3 text-sm text-gray-600 dark:border-[#4c566a] dark:text-[#d8dee9]">{w.s}</span>}
                        </>
                      ) : (
                        <span className="ml-2 text-xs text-gray-400 dark:text-[#81a1c1]">tap to check</span>
                      )}
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-label={`Hear ${w.w}`}
                      onClick={(e) => { e.stopPropagation(); playWord(w.w); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); playWord(w.w); } }}
                      className="rounded p-1 text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]"
                    >
                      <SpeakerWaveIcon className="h-4 w-4" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="border-t border-gray-100 px-5 py-3 text-right dark:border-[#434c5e]">
            <a href="/japanese/flashcards" className="text-sm font-medium text-indigo-600 hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]">
              Review the Manga deck →
            </a>
          </div>
        </>
      )}
    </Modal>
  );
}

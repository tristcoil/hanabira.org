"use client";

// One row of chrome that gets out of the way: back to the shelf, the volume
// (its menu holds everything about the volume), where you are, one figure
// about how much of it you can read, the reading panel, and a menu for the
// rest. It hides while you read and comes back when the mouse moves (or, on a
// phone, when you tap the middle of the page).

import { useState } from "react";
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  EllipsisHorizontalIcon,
  PencilIcon,
  PhotoIcon,
  ArchiveBoxArrowDownIcon,
  ArrowDownTrayIcon,
  XMarkIcon,
  QueueListIcon,
  DocumentTextIcon,
  ArrowPathIcon,
  LanguageIcon,
  MagnifyingGlassIcon,
  ForwardIcon,
  SparklesIcon,
  ArrowsPointingOutIcon,
  Cog6ToothIcon,
  CommandLineIcon,
  ShieldCheckIcon,
  BookOpenIcon,
  MinusIcon,
  PlusIcon,
} from "@heroicons/react/24/outline";
import LearnKanjiHere from "@/features/coverage/LearnKanjiHere";
import { charsPerHour, formatChars, formatReadingTime, formatSpeed, getTodayStats } from "../readingStats";
import { formatBytes } from "../mokuro";
import { levelLabel } from "../levelKnowledge";
import { currentVisible, useReader } from "./store";
import { ChromeButton, MenuDivider, MenuItem, MenuLabel, Popover } from "./ui";
import { closeVolume, exportText, openSessionVolume, renameVolume, setCoverFromPage, toggleKeepOnDevice } from "./volume";
import { MAX_BATCH, pagesWithoutText, readRemainingPages, readVisiblePages } from "./ocr";
import { canFullscreen, nextIPlusOne, stepBubble, toggleFullscreen, translatePage } from "./pageTools";
import { iPlusOneOnVisible, volumeWordText } from "./knowledge";

function coverageTint(pct: number): string {
  if (pct >= 95) return "bg-green-50 text-green-700 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]";
  if (pct >= 85) return "bg-blue-50 text-blue-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]";
  if (pct >= 70) return "bg-yellow-50 text-yellow-700 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]";
  return "bg-orange-50 text-orange-700 dark:bg-[#d08770]/30 dark:text-[#d08770]";
}

function TitleMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const volume = useReader((s) => s.volume);
  const pages = useReader((s) => s.pages);
  const current = useReader((s) => s.current);
  const sessionList = useReader((s) => s.sessionList);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState("");
  if (!volume) return null;
  const bytes = pages.reduce((n, p) => n + p.file.size, 0);
  const others = sessionList.filter((v) => v.id !== volume.id);
  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  return (
    <Popover open={open} onClose={() => { setRenaming(false); onClose(); }} align="left" label="Volume menu" className="w-72">
      <div className="px-3 pb-2 pt-1.5">
        {renaming ? (
          <input
            autoFocus
            value={draft}
            maxLength={120}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                renameVolume(volume.id, draft);
                setRenaming(false);
                onClose();
              }
              if (e.key === "Escape") setRenaming(false);
            }}
            aria-label="Volume title"
            className="block w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 focus:border-indigo-500 focus:ring-indigo-500 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:focus:border-[#88c0d0] dark:focus:ring-[#88c0d0]"
          />
        ) : (
          <p className="truncate text-sm font-medium text-gray-900 dark:text-[#eceff4]">{volume.title}</p>
        )}
        <p className="mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">
          {pages.length} pages{volume.series ? ` · ${volume.series}` : ""}
        </p>
      </div>
      <MenuDivider />
      {!volume.isSample && (
        <MenuItem icon={PencilIcon} label="Rename" onClick={() => { setDraft(volume.title); setRenaming(true); }} />
      )}
      <MenuItem icon={QueueListIcon} label="Words in this volume" onClick={run(() => useReader.getState().openPanel("words"))} />
      {others.length > 0 && (
        <>
          <MenuDivider />
          <MenuLabel>Switch volume</MenuLabel>
          {others.map((v) => (
            <MenuItem key={v.id} icon={BookOpenIcon} label={v.title} onClick={run(() => openSessionVolume(v.id))} />
          ))}
        </>
      )}
      {!volume.isSample && (
        <>
          <MenuDivider />
          <MenuItem icon={PhotoIcon} label="Use this page as the cover" onClick={run(() => { void setCoverFromPage(current); })} />
          <MenuItem
            icon={ArchiveBoxArrowDownIcon}
            label={volume.cached ? "Remove pages from this device" : `Keep on this device (${formatBytes(bytes)})`}
            hint={volume.cached ? undefined : "Reopens from your shelf without picking files. Never uploaded."}
            onClick={run(() => { void toggleKeepOnDevice(); })}
          />
          <MenuItem icon={ArrowDownTrayIcon} label="Export the text (.mokuro)" hint="Opens in any mokuro reader" onClick={run(exportText)} />
        </>
      )}
      <MenuDivider />
      <MenuItem icon={XMarkIcon} label="Close volume" onClick={run(closeVolume)} />
    </Popover>
  );
}

function MoreMenu({ open, onClose, onPrivacy }: { open: boolean; onClose: () => void; onPrivacy: () => void }) {
  const zoom = useReader((s) => s.zoom);
  const iPlusOne = useReader((s) => s.settings.iPlusOne);
  const touch = useReader((s) => s.viewport.touch);
  const job = useReader((s) => s.job);
  const translating = useReader((s) => s.pageTranslating);
  const visibleKey = useReader((s) => currentVisible(s).join(","));
  const visible = visibleKey.split(",").filter(Boolean).map(Number);
  const ocr = useReader((s) => s.ocr);
  const hasText = visible.some((i) => ocr[i] !== undefined);
  const needsText = visible.filter((i) => ocr[i] === undefined).length;
  const remaining = open ? pagesWithoutText().length : 0;
  const batchRunning = job && (job.phase === "uploading" || job.phase === "processing");
  const run = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const set = useReader.getState().set;
  const textItems = needsText > 0 || (remaining > 0 && !batchRunning) || (hasText);
  return (
    <Popover open={open} onClose={onClose} label="More" className="w-72">
      {textItems && <MenuLabel>Text</MenuLabel>}
      {needsText > 0 && (
        <MenuItem
          icon={DocumentTextIcon}
          label={needsText > 1 ? "Read the text of these pages" : "Read this page's text"}
          onClick={run(() => { void readVisiblePages(); })}
        />
      )}
      {remaining > 0 && !batchRunning && (
        <MenuItem
          icon={SparklesIcon}
          label={`Read ${remaining > MAX_BATCH ? `the next ${MAX_BATCH}` : `all ${remaining}`} pages without text`}
          hint="From this page on"
          onClick={run(() => { void readRemainingPages(); })}
        />
      )}
      {hasText && (
        <MenuItem icon={ArrowPathIcon} label="Re-read this page" hint="If the text came out wrong" onClick={run(() => { void readVisiblePages({ force: true }); })} />
      )}
      {textItems && <MenuDivider />}
      <MenuLabel>Page</MenuLabel>
      {hasText && (
        <MenuItem
          icon={LanguageIcon}
          label={translating ? "Translating the page…" : "Translate this page"}
          hint="One AI call for every bubble"
          disabled={translating}
          onClick={run(() => { void translatePage(); })}
        />
      )}
      <MenuItem icon={MagnifyingGlassIcon} label="Search this volume" kbd={touch ? undefined : "/"} onClick={run(() => set({ searchOpen: true }))} />
      {hasText && <MenuItem icon={ForwardIcon} label="Read bubble by bubble" kbd={touch ? undefined : "Space"} onClick={run(() => stepBubble(1))} />}
      {hasText && iPlusOne && (
        <MenuItem icon={SparklesIcon} label="Next i+1 bubble" hint="One new word, the rest known" kbd={touch ? undefined : "N"} onClick={run(nextIPlusOne)} />
      )}
      <MenuDivider />
      <div className="flex items-center gap-2 px-3 py-1.5">
        <span className="flex-1 text-sm text-gray-700 dark:text-[#d8dee9]">Zoom</span>
        <button type="button" aria-label="Zoom out" onClick={() => set({ zoom: Math.max(0.5, +(zoom / 1.15).toFixed(3)) })} className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:text-[#81a1c1] dark:hover:bg-[#434c5e]">
          <MinusIcon className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => set({ zoom: 1 })} className="min-w-[3rem] text-center text-xs tabular-nums text-gray-600 dark:text-[#d8dee9]" title="Reset zoom">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" aria-label="Zoom in" onClick={() => set({ zoom: Math.min(4, +(zoom * 1.15).toFixed(3)) })} className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:text-[#81a1c1] dark:hover:bg-[#434c5e]">
          <PlusIcon className="h-4 w-4" />
        </button>
      </div>
      {canFullscreen() && <MenuItem icon={ArrowsPointingOutIcon} label="Full screen" kbd={touch ? undefined : "F"} onClick={run(toggleFullscreen)} />}
      <MenuItem icon={Cog6ToothIcon} label="Settings" onClick={run(() => set({ settingsOpen: true }))} />
      {!touch && <MenuItem icon={CommandLineIcon} label="Keyboard shortcuts" kbd="?" onClick={run(() => set({ shortcutsOpen: true }))} />}
      <MenuItem icon={ShieldCheckIcon} label="Privacy & your pages" onClick={run(onPrivacy)} />
    </Popover>
  );
}

function StatsPopover({ open, onClose }: { open: boolean; onClose: () => void }) {
  const coverage = useReader((s) => s.coverage);
  const chars = useReader((s) => s.volumeChars);
  const ms = useReader((s) => s.volumeMs);
  const level = useReader((s) => s.settings.level);
  const iPlusOne = useReader((s) => s.settings.iPlusOne);
  useReader((s) => s.readiness); // re-render when i+1 verdicts change
  if (!open) return null;
  const speed = charsPerHour(chars, ms);
  const today = getTodayStats();
  const todaySpeed = charsPerHour(today.chars, today.ms);
  const oneAway = iPlusOneOnVisible().length;
  const kanjiText = volumeWordText();
  return (
    <Popover open={open} onClose={onClose} label="Reading stats" className="w-72">
      <div className="space-y-2 px-3 py-2 text-sm">
        {coverage && (
          <div>
            <p className="font-medium text-gray-900 dark:text-[#eceff4]">
              {coverage.estimated ? `About ${coverage.pct}% of the words` : `${coverage.pct}% of the words known`}
            </p>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              {coverage.estimated
                ? `An estimate from the JLPT lists at ${levelLabel(level)}. It follows the words you actually know once you have saved some.`
                : `Across the ${coverage.pages} pages read so far${coverage.seenPct >= 1 ? ` · +${coverage.seenPct}% warming up` : ""}.`}
            </p>
            {coverage.kanjiTotal ? (
              <p className="mt-1 text-xs text-gray-600 dark:text-[#d8dee9]">
                {Math.round(((coverage.kanjiKnown ?? 0) / coverage.kanjiTotal) * 100)}% of its kanji ({coverage.kanjiKnown}/{coverage.kanjiTotal})
              </p>
            ) : null}
          </div>
        )}
        {chars > 0 && (
          <div>
            <p className="font-medium text-gray-900 dark:text-[#eceff4]">{formatChars(chars)}字 read in this volume</p>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              {ms > 60_000 ? formatReadingTime(ms) : "Under a minute"}
              {speed ? ` · ${formatSpeed(speed)}` : ""}
              {today.chars > 0 ? ` · today ${formatChars(today.chars)}字${todaySpeed ? ` at ${formatSpeed(todaySpeed)}` : ""}` : ""}
            </p>
          </div>
        )}
        {iPlusOne && (
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-gray-600 dark:text-[#d8dee9]">
              <span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#a3be8c]" />
              {oneAway} bubble{oneAway === 1 ? "" : "s"} here with exactly one new word
            </p>
            {oneAway > 0 && (
              <button type="button" onClick={() => { onClose(); nextIPlusOne(); }} className="text-xs font-medium text-indigo-600 hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]">
                Show →
              </button>
            )}
          </div>
        )}
        {!coverage && !chars && <p className="text-xs italic text-gray-500 dark:text-[#81a1c1]">Read a page with text and the figures appear here.</p>}
      </div>
      {kanjiText && (
        <div className="border-t border-gray-100 px-3 py-2 dark:border-[#434c5e]">
          <LearnKanjiHere text={kanjiText} label="in this volume" compact />
        </div>
      )}
    </Popover>
  );
}

export default function TopBar({ onPrivacy }: { onPrivacy: () => void }) {
  const volume = useReader((s) => s.volume);
  const pagesCount = useReader((s) => s.pages.length);
  const visibleKey = useReader((s) => currentVisible(s).join(","));
  const chrome = useReader((s) => s.chrome);
  const coverage = useReader((s) => s.coverage);
  const chars = useReader((s) => s.volumeChars);
  const panel = useReader((s) => s.panel);
  const [menu, setMenu] = useState<"title" | "more" | "stats" | null>(null);
  if (!volume) return null;
  const visible = visibleKey.split(",").filter(Boolean).map(Number);
  const counter = visible.length > 1 ? `${visible[0] + 1}–${visible[visible.length - 1] + 1}` : `${(visible[0] ?? 0) + 1}`;
  const toggle = (m: typeof menu) => setMenu((cur) => cur === m ? null : m);
  const shown = chrome || menu !== null;

  return (
    <header
      data-reader-chrome=""
      className={`absolute inset-x-0 top-0 z-20 flex h-12 items-center gap-1 border-b border-gray-200/80 bg-white/90 px-2 backdrop-blur-sm transition-all duration-200 dark:border-[#4c566a]/80 dark:bg-[#3b4252]/90 sm:px-3 ${
        shown ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0"
      }`}
      onMouseEnter={() => useReader.getState().showChrome(true)}
    >
      <ChromeButton label="Back to your library" onClick={closeVolume}>
        <ArrowLeftIcon className="h-5 w-5" />
        <span className="ml-1.5 hidden text-sm sm:inline">Library</span>
      </ChromeButton>

      <div className="relative min-w-0">
        <button
          type="button"
          data-popover-anchor=""
          onClick={() => toggle("title")}
          aria-haspopup="menu"
          aria-expanded={menu === "title"}
          className="flex min-w-0 max-w-[44vw] items-center gap-1 rounded-md px-2 py-1.5 text-sm font-medium text-gray-800 transition-colors hover:bg-gray-100 dark:text-[#eceff4] dark:hover:bg-[#434c5e] sm:max-w-[22rem]"
        >
          <span className="truncate">{volume.title}</span>
          <ChevronDownIcon className="h-4 w-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1]" />
        </button>
        <TitleMenu open={menu === "title"} onClose={() => setMenu(null)} />
      </div>

      <div className="flex-1" />

      <span className="px-1 text-sm tabular-nums text-gray-500 dark:text-[#81a1c1]" aria-label={`Page ${counter} of ${pagesCount}`}>
        {counter}
        <span className="text-gray-300 dark:text-[#4c566a]"> / </span>
        {pagesCount}
      </span>

      {(coverage || chars > 0) && (
        <div className="relative hidden sm:block">
          <button
            type="button"
            data-popover-anchor=""
            onClick={() => toggle("stats")}
            aria-haspopup="menu"
            aria-expanded={menu === "stats"}
            className={`ml-1 rounded-md px-2 py-1 text-xs font-medium tabular-nums transition-colors ${
              coverage ? coverageTint(coverage.pct) : "bg-gray-100 text-gray-600 dark:bg-[#434c5e] dark:text-[#d8dee9]"
            }`}
            title="How much of this volume you can read"
          >
            {coverage ? `${coverage.estimated ? "≈" : ""}${coverage.pct}% known` : `${formatChars(chars)}字`}
          </button>
          <StatsPopover open={menu === "stats"} onClose={() => setMenu(null)} />
        </div>
      )}

      <ChromeButton
        label={panel.open ? "Close the reading panel" : "Open the reading panel"}
        onClick={() => panel.open ? useReader.getState().closePanel() : useReader.getState().openPanel(panel.tab)}
        active={panel.open}
      >
        <span className="text-[15px] font-semibold leading-none" aria-hidden="true">Aa</span>
      </ChromeButton>

      <div className="relative">
        <ChromeButton label="More" onClick={() => toggle("more")} active={menu === "more"} data-popover-anchor="">
          <EllipsisHorizontalIcon className="h-5 w-5" />
        </ChromeButton>
        <MoreMenu open={menu === "more"} onClose={() => setMenu(null)} onPrivacy={onPrivacy} />
      </div>
    </header>
  );
}

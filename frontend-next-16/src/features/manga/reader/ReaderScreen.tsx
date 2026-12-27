"use client";

// The reader while a volume is open: a full-screen layer over the site. The
// sidebar, the trial banner, the footer and the phone's tab bar all used to
// stay on screen (the page got about 63% of a phone's height, and the
// thumbnails sat under the tab bar); none of them belong in front of a book.
// Pop-up interrupts wait too - only the cookie notice may still appear.

import { useEffect, useRef, useState } from "react";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { useInterruptSlot } from "@/components/InterruptSlot";
import PageView from "./PageView";
import TopBar from "./TopBar";
import Scrubber from "./Scrubber";
import OcrPill from "./OcrPill";
import ReadingPanel from "./ReadingPanel";
import SettingsSheet from "./SettingsSheet";
import SearchOverlay from "./SearchOverlay";
import MiningDialog from "./MiningDialog";
import { PrivacyNote, ShortcutsHelp } from "./Dialogs";
import { currentVisible, useReader } from "./store";
import { handleDrop, persistNow } from "./volume";
import { readVisiblePages } from "./ocr";
import { nextIPlusOne, stepBubble, toggleFullscreen } from "./pageTools";

const HIDE_AFTER_MS = 2500;

function useChromeAutoHide(stageRef: React.RefObject<HTMLDivElement | null>) {
  const touch = useReader((s) => s.viewport.touch);
  const epoch = useReader((s) => s.epoch);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const s = () => useReader.getState();
    let timer: number | undefined;
    const hideLater = (ms = HIDE_AFTER_MS) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const hovered = stage.querySelector("[data-reader-chrome]:hover");
        if (!hovered) s().showChrome(false);
      }, ms);
    };
    s().showChrome(true);
    hideLater(touch ? 3000 : HIDE_AFTER_MS + 1000);
    if (touch) return () => window.clearTimeout(timer);
    const onMove = () => {
      s().showChrome(true);
      hideLater();
    };
    stage.addEventListener("mousemove", onMove);
    return () => {
      window.clearTimeout(timer);
      stage.removeEventListener("mousemove", onMove);
    };
  }, [stageRef, touch, epoch]);
}

function useReaderKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=\"true\"]")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const s = useReader.getState();
      if (e.key === "Escape") {
        if (s.mining) s.set({ mining: null });
        else if (s.settingsOpen) s.set({ settingsOpen: false });
        else if (s.shortcutsOpen) s.set({ shortcutsOpen: false });
        else if (s.searchOpen) s.set({ searchOpen: false });
        else if (s.sheetFull) s.set({ sheetFull: false });
        else if (s.panel.open) s.closePanel();
        return;
      }
      // Dialogs swallow every other key: no page flips behind a card being made.
      if (s.mining || s.settingsOpen || s.shortcutsOpen || s.searchOpen) return;
      const stage = document.querySelector<HTMLElement>("[data-page-stage]");
      const scrollsV = stage ? stage.scrollHeight > stage.clientHeight + 4 : false;
      switch (e.key) {
        case "ArrowRight":
          e.preventDefault();
          s.turn(s.settings.rtl ? -1 : 1);
          break;
        case "ArrowLeft":
          e.preventDefault();
          s.turn(s.settings.rtl ? 1 : -1);
          break;
        case "ArrowDown":
          if (scrollsV) return; // a tall page scrolls first
          e.preventDefault();
          s.turn(1);
          break;
        case "ArrowUp":
          if (scrollsV) return;
          e.preventDefault();
          s.turn(-1);
          break;
        case "PageDown":
          e.preventDefault();
          s.turn(1);
          break;
        case "PageUp":
          e.preventDefault();
          s.turn(-1);
          break;
        case " ":
          e.preventDefault();
          stepBubble(e.shiftKey ? -1 : 1);
          break;
        case "n":
        case "N":
          nextIPlusOne();
          break;
        case "/":
          e.preventDefault();
          s.set({ searchOpen: true });
          break;
        case "f":
        case "F":
          toggleFullscreen();
          break;
        case "+":
        case "=":
          s.set({ zoom: Math.min(4, +(s.zoom * 1.15).toFixed(3)) });
          break;
        case "-":
        case "_":
          s.set({ zoom: Math.max(0.5, +(s.zoom / 1.15).toFixed(3)) });
          break;
        case "0":
          s.set({ zoom: 1 });
          break;
        case "?":
          s.set({ shortcutsOpen: true });
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** Save position, text and totals shortly after they change. */
function usePersistence() {
  const ocr = useReader((s) => s.ocr);
  const current = useReader((s) => s.current);
  const volume = useReader((s) => s.volume);
  const chars = useReader((s) => s.volumeChars);
  const pagesRead = useReader((s) => s.volumePagesRead);
  useEffect(() => {
    if (!volume) return;
    const t = window.setTimeout(() => { void persistNow(); }, 800);
    return () => window.clearTimeout(t);
  }, [ocr, current, volume, chars, pagesRead]);
  useEffect(() => {
    const onHide = () => { void persistNow(); };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);
}

/** Pages without text are read as they come up, when the reader asked for that. */
function useAutoRead() {
  const autoOcr = useReader((s) => s.settings.autoOcr);
  const missing = useReader((s) => currentVisible(s).filter((i) => s.ocr[i] === undefined).length);
  const busy = useReader((s) => Boolean(s.singleOcr) || s.job?.phase === "uploading" || s.job?.phase === "processing");
  const notice = useReader((s) => s.ocrNotice);
  const visibleKey = useReader((s) => currentVisible(s).join(","));
  useEffect(() => {
    if (!autoOcr || !missing || busy || notice === "limit") return;
    const t = window.setTimeout(() => { void readVisiblePages(); }, 600);
    return () => window.clearTimeout(t);
  }, [autoOcr, missing, busy, notice, visibleKey]);
}

export default function ReaderScreen() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [offline, setOffline] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [dragging, setDragging] = useState(false);

  useInterruptSlot("manga-reader", 1.5, true);
  useChromeAutoHide(stageRef);
  useReaderKeys();
  usePersistence();
  useAutoRead();

  // A reading surface does not scroll the page behind it, and an overscroll is
  // never a "back" gesture while a book is open.
  useEffect(() => {
    const html = document.documentElement;
    const before = { overflow: html.style.overflow, overscroll: html.style.overscrollBehavior };
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    return () => {
      html.style.overflow = before.overflow;
      html.style.overscrollBehavior = before.overscroll;
    };
  }, []);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[60] flex select-none overflow-hidden bg-gray-200 text-gray-900 dark:bg-[#2e3440] dark:text-[#eceff4]"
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
      <div ref={stageRef} className="relative min-w-0 flex-1">
        <PageView />
        <TopBar onPrivacy={() => setPrivacy(true)} />
        {offline && (
          <div className="pointer-events-none absolute inset-x-0 top-14 z-20 flex justify-center px-3">
            <p className="flex items-center gap-2 rounded-full bg-yellow-50 px-3 py-1 text-xs text-yellow-800 shadow dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]">
              <InformationCircleIcon className="h-4 w-4" />
              Offline - pages, text and word lists still work; readings and translations return with the connection.
            </p>
          </div>
        )}
        <OcrPill />
        <Scrubber />
        <SearchOverlay />
      </div>
      <ReadingPanel />
      <SettingsSheet />
      <MiningDialog />
      <ShortcutsHelp />
      <PrivacyNote open={privacy} onClose={() => setPrivacy(false)} />
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-[95] flex items-center justify-center bg-indigo-600/20 backdrop-blur-sm dark:bg-[#5e81ac]/30">
          <p className="rounded-2xl border-2 border-dashed border-indigo-400 bg-white px-6 py-4 text-sm font-medium text-gray-900 shadow-2xl dark:border-[#88c0d0] dark:bg-[#3b4252] dark:text-[#eceff4]">
            Drop to open - folders become separate volumes
          </p>
        </div>
      )}
    </div>
  );
}

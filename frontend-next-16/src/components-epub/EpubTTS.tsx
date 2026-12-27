"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  SpeakerWaveIcon,
  StopIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import { useEpubStore, chapterPos } from "@/features/epub/store";
import { splitSentences } from "@/features/epub/extractChapterText";

interface Props {
  text: string;
  /** Reported once per narrated sentence - feeds the reading-time tracker. */
  onActivity?: () => void;
}

/** Split page text into speakable chunks: paragraphs, then sentences. */
function toChunks(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap(splitSentences)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Read the current page aloud with the browser's Japanese voices.
 * Narrates sentence by sentence (so Stop is instant and progress is visible),
 * with a voice picker, speed control, and optional auto page-turn so a whole
 * chapter can be listened to hands-free.
 */
export default function EpubTTS({ text, onActivity }: Props) {
  const settings = useEpubStore((s) => s.settings);
  const setSetting = useEpubStore((s) => s.setSetting);
  const pages = useEpubStore((s) => s.pages);
  const page = useEpubStore((s) => s.page);
  const setPage = useEpubStore((s) => s.setPage);
  const currentBook = useEpubStore((s) => s.currentBook);
  const chapterIndex = useEpubStore((s) => s.chapterIndex);
  const selectChapter = useEpubStore((s) => s.selectChapter);

  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  const [speaking, setSpeaking] = useState(false);
  const [chunkIdx, setChunkIdx] = useState(0);
  const [chunkTotal, setChunkTotal] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  // Generation guard: cancel() fires onend/onerror on some browsers; stale
  // callbacks must not chain into the next sentence.
  const genRef = useRef(0);
  // Keep narrating when the text prop changes because *we* turned the page.
  const continueRef = useRef(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Japanese voices load asynchronously in most browsers.
  useEffect(() => {
    if (!supported) return;
    const load = () =>
      setVoices(
        window.speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith("ja"))
      );
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, [supported]);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [menuOpen]);

  const stop = useCallback(() => {
    if (!supported) return;
    genRef.current += 1;
    continueRef.current = false;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, [supported]);

  /** Advance the reading position after the page's audio finished.
   *  Returns true if there was somewhere to go (text prop will change). */
  const advance = useCallback((): boolean => {
    const paged = settings.layout === "paged";
    if (!paged || !currentBook) return false;
    if (page < pages.length - 1) {
      setPage(page + 1);
      return true;
    }
    const pos = chapterPos(currentBook, chapterIndex);
    if (pos >= 0 && pos < currentBook.chapters.length - 1) {
      selectChapter(currentBook.chapters[pos + 1].index);
      return true;
    }
    return false;
  }, [settings.layout, currentBook, page, pages.length, chapterIndex, setPage, selectChapter]);

  const start = useCallback(() => {
    if (!supported || !text) return;
    genRef.current += 1;
    const gen = genRef.current;
    window.speechSynthesis.cancel();

    const chunks = toChunks(text);
    if (!chunks.length) return;
    setChunkTotal(chunks.length);
    setSpeaking(true);

    const { ttsRate, ttsVoice, ttsAutoAdvance } = useEpubStore.getState().settings;
    const voice =
      voices.find((v) => v.voiceURI === ttsVoice) ||
      voices[0] ||
      window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith("ja"));

    const speakAt = (i: number) => {
      if (gen !== genRef.current) return;
      if (i >= chunks.length) {
        if (ttsAutoAdvance && advance()) {
          continueRef.current = true; // resume when the new page's text arrives
        } else {
          setSpeaking(false);
        }
        return;
      }
      setChunkIdx(i);
      onActivity?.();
      const u = new SpeechSynthesisUtterance(chunks[i]);
      u.lang = "ja-JP";
      u.rate = ttsRate;
      if (voice) u.voice = voice;
      u.onend = () => speakAt(i + 1);
      u.onerror = () => {
        if (gen === genRef.current) setSpeaking(false);
      };
      window.speechSynthesis.speak(u);
    };
    speakAt(0);
  }, [supported, text, voices, advance, onActivity]);

  // Text changed: either we turned the page ourselves (keep narrating) or the
  // user navigated (stop). Empty text is a transient chapter-load state -
  // don't consume the continue flag on it or cross-chapter narration breaks.
  useEffect(() => {
    if (!text) return;
    if (continueRef.current) {
      continueRef.current = false;
      start();
      return;
    }
    stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  // Full cleanup on unmount only.
  useEffect(() => () => stop(), [stop]);

  if (!supported) return null;

  return (
    <div className="relative flex items-center" ref={menuRef}>
      <button
        onClick={speaking ? stop : start}
        aria-label={speaking ? "Stop reading aloud" : "Read aloud"}
        title={speaking ? "Stop reading aloud" : "Read aloud"}
        className={`p-2 rounded-lg transition-colors ${
          speaking
            ? "text-[#bf616a] bg-[#bf616a]/10"
            : "text-gray-500 dark:text-[#d8dee9] hover:bg-white dark:hover:bg-[#434c5e] hover:text-gray-700 dark:hover:text-[#eceff4]"
        }`}
      >
        {speaking ? <StopIcon className="h-4 w-4" /> : <SpeakerWaveIcon className="h-4 w-4" />}
      </button>
      <button
        onClick={() => setMenuOpen((o) => !o)}
        aria-label="Narration settings"
        title="Narration settings"
        className="-ml-1 p-1 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#eceff4] transition-colors"
      >
        <ChevronDownIcon className="h-3 w-3" />
      </button>

      {menuOpen && (
        <div className="absolute right-0 top-full mt-2 w-64 z-50 rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow-xl p-3 space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-[#d8dee9] mb-1">
              Voice
            </label>
            <select
              value={settings.ttsVoice}
              onChange={(e) => setSetting("ttsVoice", e.target.value)}
              aria-label="Narration voice"
              className="w-full px-2 py-1.5 rounded-md border text-xs bg-white dark:bg-[#2e3440] border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] focus:outline-none focus:ring-1 focus:ring-[#88c0d0]"
            >
              <option value="">Auto (first Japanese voice)</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name}
                </option>
              ))}
            </select>
            {voices.length === 0 && (
              <p className="mt-1 text-[11px] text-gray-400 dark:text-[#81a1c1]">
                No Japanese voice installed in this browser.
              </p>
            )}
          </div>
          <div>
            <label className="flex items-center justify-between text-xs font-medium text-gray-600 dark:text-[#d8dee9] mb-1">
              Speed
              <span className="tabular-nums text-gray-400 dark:text-[#81a1c1]">
                {settings.ttsRate.toFixed(2)}×
              </span>
            </label>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.05}
              value={settings.ttsRate}
              onChange={(e) => setSetting("ttsRate", Number(e.target.value))}
              aria-label="Narration speed"
              className="w-full accent-[#5e81ac] dark:accent-[#88c0d0]"
            />
          </div>
          <label className="flex items-center justify-between text-xs font-medium text-gray-600 dark:text-[#d8dee9]">
            Auto page turn
            <input
              type="checkbox"
              checked={settings.ttsAutoAdvance}
              onChange={(e) => setSetting("ttsAutoAdvance", e.target.checked)}
              className="h-4 w-4 accent-[#5e81ac] dark:accent-[#88c0d0]"
            />
          </label>
          {speaking && chunkTotal > 0 && (
            <p className="text-[11px] text-gray-400 dark:text-[#81a1c1] tabular-nums">
              Sentence {Math.min(chunkIdx + 1, chunkTotal)} / {chunkTotal}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

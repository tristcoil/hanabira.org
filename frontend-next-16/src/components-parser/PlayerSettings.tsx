"use client";

import React from "react";
import { Popover, Transition } from "@headlessui/react";
import {
  AdjustmentsHorizontalIcon,
  ArrowsPointingOutIcon,
  ArrowUpTrayIcon,
  ChartBarIcon,
  CheckIcon,
  CommandLineIcon,
  EyeIcon,
  LanguageIcon,
  SparklesIcon,
  WrenchScrewdriverIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { SheetRow, SheetSection, SheetSegmented, SheetToggle } from "@/components-parser/phone/BottomSheet";
import type { JpColorScheme } from "@/features/parser/types";
import { LANG_NAME, type StudyLang } from "@/lib/studyLang";
import { jpColorSchemeLabels, knownWordSchemes } from "@/features/parser/jp-color-schemes";

export type PhoneWordsMode = "off" | "mecab" | "ichiran" | "ai";
/** Readings over the words: all of them, only words you don't know yet, none. */
export type ReadingsMode = "all" | "new" | "off";
export type PhoneEnMode = "shown" | "peek" | "hidden";

/** An AI job row (Translate / Segment All). */
export type SheetJob = { label: string; busy: boolean; onClick: () => void };

export interface PlayerSettingsProps {
  targetLanguage: StudyLang;

  wordsMode: PhoneWordsMode;
  onWordsMode: (m: PhoneWordsMode) => void;
  readings: ReadingsMode;
  onReadings: (m: ReadingsMode) => void;
  /** Word colors: "focus" = new words, a known-word style, or "none". */
  colorScheme: JpColorScheme;
  onColorScheme: (s: JpColorScheme) => void;
  enMode: PhoneEnMode;
  onEnMode: (m: PhoneEnMode) => void;
  /** Listening mode: the target line blurred or hidden until a pause or tap. */
  targetMode: PhoneEnMode;
  onTargetMode: (m: PhoneEnMode) => void;
  fontScale: number;
  onFontScale: (v: number) => void;
  /** Subtitle timing offset (s, + = later), per video. */
  subOffset: number;
  onSubOffset: (v: number) => void;

  playbackRate: number;
  onPlaybackRate: (r: number) => void;
  autoPause: boolean;
  onToggleAutoPause: () => void;
  /** The transcript scrolls along with playback. Off: it stays where the
      learner leaves it (the "Current line" pill still jumps back). */
  followPlayback: boolean;
  onToggleFollowPlayback: () => void;
  pauseOnWordTap: boolean;
  onTogglePauseOnWordTap: () => void;
  /** Shadowing: play every line this many times (1 = off). */
  repeatLine: number;
  onRepeatLine: (n: number) => void;
  ab: {
    start: number | null;
    end: number | null;
    active: boolean;
    count: number;
    onSetA: () => void;
    onSetB: () => void;
    onToggle: () => void;
    onClear: () => void;
  };
  /** Null while already full screen. */
  onFullscreen: (() => void) | null;

  tracks: { id: string; label: string }[];
  activeTrackId: string | null;
  onSelectTrack: (id: string) => void;
  enTracks: { id: string; label: string }[];
  activeEnTrackId: string | null;
  onSelectEnTrack: (id: string) => void;
  translate: SheetJob | null;
  segment: SheetJob | null;
  ytCaptions: boolean;
  onToggleYtCaptions: () => void;
  onImportSrt: () => void;

  onOpenTools: () => void;
  onOpenProgress: () => void;
  zenMode: boolean;
  onToggleZen: () => void;
  /** YouTube's own control bar inside the video. */
  nativeControls: boolean;
  onToggleNativeControls: () => void;
  /** Desktop only: video size, how the word card opens, the shortcut list. */
  videoSize?: "small" | "medium" | "large";
  onVideoSize?: (s: "small" | "medium" | "large") => void;
  wordCardDisplay?: "modal" | "sidebar";
  onWordCardDisplay?: (d: "modal" | "sidebar") => void;
  onShortcuts?: () => void;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

function JobRow({ job, icon }: { job: SheetJob; icon: React.ReactNode }) {
  return <SheetRow icon={job.busy ? <Spinner /> : icon} label={job.label} onClick={job.onClick} disabled={job.busy} />;
}

function TrackRows({ tracks, activeId, onSelect }: { tracks: { id: string; label: string }[]; activeId: string | null; onSelect: (id: string) => void }) {
  return (
    <>
      {tracks.map((t) => (
        <SheetRow
          key={t.id}
          icon={activeId === t.id ? <CheckIcon className="w-5 h-5 text-indigo-600 dark:text-[#88c0d0]" /> : <span />}
          label={t.label}
          pressed={activeId === t.id}
          onClick={() => onSelect(t.id)}
        />
      ))}
    </>
  );
}

/**
 * Everything that isn't the line, the play button or the transcript - words
 * engine, readings, English, size, timing, speed, pauses, shadowing, A-B,
 * subtitle sources, AI jobs, captions, tools. One panel for phone (bottom
 * sheet) and desktop (popover), so both screens offer the same settings in
 * the same order.
 */
export function PlayerSettingsPanel(p: PlayerSettingsProps) {
  const sizeLabel = p.fontScale <= 0.8 ? "S" : p.fontScale <= 1.2 ? "M" : p.fontScale <= 1.4 ? "L" : "XL";
  const stepSize = (d: number) => p.onFontScale(Math.round(Math.min(1.6, Math.max(0.6, p.fontScale + d)) * 10) / 10);
  const offsetLabel = p.subOffset === 0 ? "0.0 s" : `${p.subOffset > 0 ? "+" : "−"}${Math.abs(p.subOffset).toFixed(2).replace(/0$/, "")} s`;
  const targetName = LANG_NAME[p.targetLanguage];
  const readingsLabel = "Furigana";
  const engineHint =
    p.wordsMode === "off"
      ? "Plain line with readings - words are not tappable"
      : p.wordsMode === "mecab"
        ? "Instant word splitting"
        : p.wordsMode === "ichiran"
          ? "Dictionary-accurate words and readings"
          : "Contextual words with glosses - run Segment All once";
  const stepBtn = "min-h-[36px] min-w-[40px] rounded-md text-sm text-gray-600 dark:text-[#d8dee9] hover:bg-white dark:hover:bg-[#434c5e] disabled:opacity-40";

  return (
    <>
      <SheetSection label="Subtitles">
        <p className="mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">Tap words</p>
        <SheetSegmented<PhoneWordsMode>
          ariaLabel="Word engine"
          value={p.wordsMode}
          onChange={p.onWordsMode}
          options={[
            { value: "off", label: "Off", title: "Plain reading line" },
            { value: "mecab", label: "Quick", title: "MeCab engine" },
            ...(p.targetLanguage === "ja" ? [{ value: "ichiran" as const, label: "Precise", title: "ichiran engine" }] : []),
            ...([{ value: "ai" as const, label: "AI", title: "LLM segmentation" }]),
          ]}
        />
        <p className="mt-1 text-[11px] text-gray-400 dark:text-[#81a1c1]">{engineHint}</p>

        <p className="mt-2 mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">{readingsLabel}</p>
        <SheetSegmented<ReadingsMode>
          ariaLabel={readingsLabel}
          value={p.readings}
          onChange={p.onReadings}
          options={[
            { value: "all", label: "All words" },
            { value: "new", label: "New words", title: "Only over words you don't know yet" },
            { value: "off", label: "Off" },
          ]}
        />

        <p className="mt-2 mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">Word colors</p>
        <SheetSegmented<"focus" | "known" | "none">
          ariaLabel="Word colors"
          value={p.colorScheme === "focus" || p.colorScheme === "none" ? p.colorScheme : "known"}
          onChange={(v) => p.onColorScheme(v === "known" ? "underline" : v)}
          options={[
            { value: "focus", label: "New words", title: "Underline what you don't know yet" },
            { value: "known", label: "Known words", title: "Mark what you already know" },
            { value: "none", label: "Off" },
          ]}
        />
        {p.colorScheme === "focus" ? (
          <p className="mt-1 text-[11px] text-gray-400 dark:text-[#81a1c1]">
            <span className="border-b-2 border-indigo-400 dark:border-[#88c0d0]">new</span> · <span className="border-b-2 border-amber-400 dark:border-[#ebcb8b] bg-amber-50 dark:bg-[#ebcb8b]/15">in your deck</span> · known words stay plain
          </p>
        ) : p.colorScheme !== "none" && (
          <div className="mt-1.5 flex flex-wrap gap-1" role="radiogroup" aria-label="Known-word style">
            {knownWordSchemes.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={p.colorScheme === s}
                onClick={() => p.onColorScheme(s)}
                className={`px-2 py-1 rounded-md text-[11px] border transition-colors ${
                  p.colorScheme === s
                    ? "border-indigo-300 dark:border-[#5e81ac] bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]"
                    : "border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-200 dark:hover:border-[#5e81ac]"
                }`}
              >
                {jpColorSchemeLabels[s]}
              </button>
            ))}
          </div>
        )}

        <p className="mt-2 mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">{targetName} line</p>
        <SheetSegmented<PhoneEnMode>
          ariaLabel={`${targetName} line`}
          value={p.targetMode}
          onChange={p.onTargetMode}
          options={[
            { value: "shown", label: "Shown" },
            { value: "peek", label: "Blurred", title: "Listen first - the line clears when you pause or tap it" },
            { value: "hidden", label: "Hidden", title: "Listen first - the line appears when you pause or tap" },
          ]}
        />
        {p.targetMode !== "shown" && (
          <p className="mt-1 text-[11px] text-gray-400 dark:text-[#81a1c1]">Listen first - pause or tap the line to check it</p>
        )}

        <p className="mt-2 mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">English line</p>
        <SheetSegmented<PhoneEnMode>
          ariaLabel="English line"
          value={p.enMode}
          onChange={p.onEnMode}
          options={[
            { value: "shown", label: "Shown" },
            { value: "peek", label: "Blurred", title: "Tap the line to reveal it" },
            { value: "hidden", label: "Hidden" },
          ]}
        />

        <div className="mt-2 flex items-center justify-between min-h-[44px]">
          <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Text size</span>
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-[#2e3440]">
            <button type="button" onClick={() => stepSize(-0.2)} disabled={p.fontScale <= 0.6} className={stepBtn} aria-label="Smaller subtitles">A−</button>
            <span className="min-w-[32px] text-center text-xs font-medium text-gray-700 dark:text-[#eceff4] tabular-nums">{sizeLabel}</span>
            <button type="button" onClick={() => stepSize(0.2)} disabled={p.fontScale >= 1.6} className={`${stepBtn} text-base`} aria-label="Larger subtitles">A+</button>
          </div>
        </div>

        <div className="flex items-center justify-between min-h-[44px]">
          <span className="min-w-0">
            <span className="block text-sm text-gray-700 dark:text-[#d8dee9]">Subtitle timing</span>
            <span className="block text-xs text-gray-400 dark:text-[#81a1c1]">For subtitles that run early or late</span>
          </span>
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-[#2e3440]">
            <button type="button" onClick={() => p.onSubOffset(p.subOffset - 0.25)} disabled={p.subOffset <= -10} className={stepBtn} aria-label="Show subtitles 0.25 seconds earlier">−</button>
            <button
              type="button"
              onClick={() => p.onSubOffset(0)}
              className="min-w-[56px] text-center text-xs font-medium text-gray-700 dark:text-[#eceff4] tabular-nums"
              title="Reset timing"
              aria-label={`Subtitle timing ${offsetLabel}, reset`}
            >
              {offsetLabel}
            </button>
            <button type="button" onClick={() => p.onSubOffset(p.subOffset + 0.25)} disabled={p.subOffset >= 10} className={stepBtn} aria-label="Show subtitles 0.25 seconds later">+</button>
          </div>
        </div>
      </SheetSection>

      <SheetSection label="Playback">
        <p className="mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">Speed</p>
        <SheetSegmented<number>
          ariaLabel="Playback speed"
          value={p.playbackRate}
          onChange={p.onPlaybackRate}
          options={SPEEDS.map((r) => ({ value: r, label: `${r}×` }))}
        />
        <SheetToggle label="Auto-pause" hint="Stop at the end of every line" checked={p.autoPause} onChange={p.onToggleAutoPause} />
        <SheetToggle label="Scroll transcript with video" hint="Off: the transcript stays where you leave it" checked={p.followPlayback} onChange={p.onToggleFollowPlayback} />
        <SheetToggle label="Pause when I tap a word" hint="Resumes when the word card closes" checked={p.pauseOnWordTap} onChange={p.onTogglePauseOnWordTap} />

        <p className="mt-2 mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">Repeat each line (shadowing)</p>
        <SheetSegmented<number>
          ariaLabel="Repeat each line"
          value={p.repeatLine}
          onChange={p.onRepeatLine}
          options={[
            { value: 1, label: "Off" },
            { value: 2, label: "2×" },
            { value: 3, label: "3×" },
          ]}
        />

        <div className="mt-1 flex items-center gap-1.5 min-h-[44px]">
          <span className="flex-1 text-sm text-gray-700 dark:text-[#d8dee9]">
            A-B loop
            {p.ab.active && <span className="ml-1.5 text-xs text-purple-700 dark:text-[#b48ead]">{p.ab.count}×</span>}
          </span>
          <button type="button" onClick={p.ab.onSetA} className={`min-h-[36px] px-3 rounded-md text-xs font-semibold ${p.ab.start !== null ? "bg-gray-700 text-white dark:bg-[#d8dee9] dark:text-[#2e3440]" : "bg-gray-100 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9]"}`}>
            A{p.ab.start !== null && <span className="ml-1 font-normal opacity-70">{p.ab.start.toFixed(0)}s</span>}
          </button>
          <button type="button" onClick={p.ab.onSetB} disabled={p.ab.start === null} className={`min-h-[36px] px-3 rounded-md text-xs font-semibold disabled:opacity-40 ${p.ab.end !== null ? "bg-gray-700 text-white dark:bg-[#d8dee9] dark:text-[#2e3440]" : "bg-gray-100 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9]"}`}>
            B{p.ab.end !== null && <span className="ml-1 font-normal opacity-70">{p.ab.end.toFixed(0)}s</span>}
          </button>
          <button type="button" onClick={p.ab.onToggle} disabled={p.ab.start === null || p.ab.end === null} className={`min-h-[36px] px-3 rounded-md text-xs font-medium disabled:opacity-40 ${p.ab.active ? "bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]" : "bg-gray-100 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9]"}`}>
            {p.ab.active ? "Stop" : "Go"}
          </button>
          {(p.ab.start !== null || p.ab.end !== null) && (
            <button type="button" onClick={p.ab.onClear} className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-gray-400 dark:text-[#81a1c1]" aria-label="Clear A-B points">
              <XMarkIcon className="w-4 h-4" />
            </button>
          )}
        </div>

        {p.onFullscreen && (
          <SheetRow icon={<ArrowsPointingOutIcon className="w-5 h-5" />} label="Full screen with subtitles" onClick={p.onFullscreen} />
        )}
      </SheetSection>

      <SheetSection label="Subtitle source">
        {p.tracks.length > 0 && <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">{targetName}</p>}
        <TrackRows tracks={p.tracks} activeId={p.activeTrackId} onSelect={p.onSelectTrack} />
        {p.enTracks.length > 0 && <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">English</p>}
        <TrackRows tracks={p.enTracks} activeId={p.activeEnTrackId} onSelect={p.onSelectEnTrack} />
        {p.translate && <JobRow job={p.translate} icon={<SparklesIcon className="w-5 h-5" />} />}
        {p.segment && <JobRow job={p.segment} icon={<LanguageIcon className="w-5 h-5" />} />}
        <SheetRow icon={<ArrowUpTrayIcon className="w-5 h-5" />} label="Import or download .srt" onClick={p.onImportSrt} />
        <SheetToggle label="YouTube captions" hint="YouTube's own CC inside the video" checked={p.ytCaptions} onChange={p.onToggleYtCaptions} />
      </SheetSection>

      <SheetSection label="More">
        {p.videoSize && p.onVideoSize && (
          <div className="mb-1">
            <p className="mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">Video size</p>
            <SheetSegmented<"small" | "medium" | "large">
              ariaLabel="Video size"
              value={p.videoSize}
              onChange={p.onVideoSize}
              options={[
                { value: "small", label: "Small" },
                { value: "medium", label: "Medium", title: "Fits the screen with the line and controls" },
                { value: "large", label: "Large" },
              ]}
            />
          </div>
        )}
        {p.wordCardDisplay && p.onWordCardDisplay && (
          <div className="mb-1">
            <p className="mb-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">Word card</p>
            <SheetSegmented<"sidebar" | "modal">
              ariaLabel="Word card display"
              value={p.wordCardDisplay}
              onChange={p.onWordCardDisplay}
              options={[
                { value: "sidebar", label: "Side panel" },
                { value: "modal", label: "Pop-up" },
              ]}
            />
          </div>
        )}
        <SheetToggle label="YouTube's own controls" hint="Its control bar inside the video" checked={p.nativeControls} onChange={p.onToggleNativeControls} />
        <SheetRow icon={<WrenchScrewdriverIcon className="w-5 h-5" />} label="Tools & insights" onClick={p.onOpenTools} />
        <SheetRow icon={<ChartBarIcon className="w-5 h-5" />} label="Learning progress" onClick={p.onOpenProgress} />
        <SheetRow icon={<EyeIcon className="w-5 h-5" />} label={p.zenMode ? "Exit zen mode" : "Zen mode"} onClick={p.onToggleZen} />
        {p.onShortcuts && <SheetRow icon={<CommandLineIcon className="w-5 h-5" />} label="Keyboard shortcuts" onClick={p.onShortcuts} />}
      </SheetSection>
    </>
  );
}

/** Settings button state: speed badge, AI-job ping, or a dot for other non-defaults. */
export function SettingsBadge({ playbackRate, busy, active }: { playbackRate: number; busy: boolean; active: boolean }) {
  if (playbackRate !== 1) {
    return (
      <span className="absolute -top-0.5 -right-1 px-1 h-4 rounded-full text-[9px] font-semibold leading-4 tabular-nums bg-indigo-50 dark:bg-[#5e81ac]/60 text-indigo-700 dark:text-[#eceff4]">
        {playbackRate}×
      </span>
    );
  }
  if (busy) {
    return (
      <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full rounded-full bg-amber-400 dark:bg-[#ebcb8b] opacity-75 animate-ping" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500 dark:bg-[#ebcb8b]" />
      </span>
    );
  }
  if (active) return <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-indigo-500 dark:bg-[#88c0d0]" />;
  return null;
}

/** Desktop: the same panel in a popover that opens upward from the control row. */
export function PlayerSettingsPopover({ badge, ...p }: PlayerSettingsProps & { badge: React.ReactNode }) {
  return (
    <Popover className="relative">
      <Popover.Button
        className="relative min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-gray-500 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]"
        aria-label="Playback and subtitle settings"
        title="Settings"
      >
        <AdjustmentsHorizontalIcon className="w-5 h-5" />
        {badge}
      </Popover.Button>
      <Transition
        enter="transition duration-100 ease-out"
        enterFrom="transform scale-95 opacity-0"
        enterTo="transform scale-100 opacity-100"
        leave="transition duration-75 ease-out"
        leaveFrom="transform scale-100 opacity-100"
        leaveTo="transform scale-95 opacity-0"
      >
        <Popover.Panel className="absolute right-0 bottom-full mb-2 z-50 w-[360px] max-h-[70vh] overflow-y-auto overscroll-contain origin-bottom-right rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow-xl px-4 pb-4 pt-1">
          {({ close }) => {
            // Actions that open something else close the popover first.
            const then = (fn?: (() => void) | null) => (fn ? () => { close(); fn(); } : fn ?? null);
            return (
              <PlayerSettingsPanel
                {...p}
                onFullscreen={then(p.onFullscreen)}
                onImportSrt={then(p.onImportSrt)!}
                onOpenTools={then(p.onOpenTools)!}
                onOpenProgress={then(p.onOpenProgress)!}
                onToggleZen={then(p.onToggleZen)!}
                onShortcuts={p.onShortcuts ? then(p.onShortcuts)! : undefined}
              />
            );
          }}
        </Popover.Panel>
      </Transition>
    </Popover>
  );
}

"use client";

import { useEffect, useState } from "react";
import PhoneVideoHeader from "@/components-parser/phone/PhoneVideoHeader";
import { TranscriptSkeleton } from "@/components-parser/phone/PhoneTranscript";
import SubtitleLoadingNote from "@/components-parser/SubtitleLoadingNote";
import {
  DEFAULT_CAPTION_ROWS,
  DEFAULT_SUBTITLE_SCALE,
  deskCaptionRem,
  desktopVideoMaxWidth,
  phoneStageRem,
  savedDesktopVideoMaxWidth,
  savedPhoneStageRem,
} from "@/features/parser/phoneStage";

const playDisc = (
  <div className="flex items-center justify-center w-16 h-16 rounded-full bg-white/90 text-[#2e3440] shadow-lg opacity-60">
    <svg className="w-7 h-7 ml-1" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  </div>
);

// The seek bar's row before there is a player: same box as PlayerSeekBar.
const seekRow = (
  <div className="flex items-center gap-2 px-1" aria-hidden="true">
    <span className="w-12 text-[10px]">&nbsp;</span>
    <div className="flex-1 h-5 flex items-center">
      <div className="w-full h-1 rounded-full bg-gray-200 dark:bg-nord3" />
    </div>
    <span className="w-12 text-[10px]">&nbsp;</span>
  </div>
);

/**
 * The immersion player's shape before the player exists: while the page's
 * script loads, the session is checked and membership is confirmed. Every
 * block sits exactly where the real one will (video, seek bar, caption
 * stage, line tools, title row, transcript, control bar), so the page is
 * laid out once, on the first frame, and loading only fills it in.
 *
 * Phones get the watch layout; wider screens the desktop one. Server-rendered
 * (it is the page's `loading` fallback), so the first paint already has it -
 * the page used to start with the "About" section at the top of the screen
 * and push it away as each stage of loading arrived.
 */
export default function PlayerSkeleton() {
  // Default caption settings on the server; the learner's own after mount.
  const [stageRem, setStageRem] = useState(() => phoneStageRem(DEFAULT_SUBTITLE_SCALE, 2, true));
  const [deskVideoMax, setDeskVideoMax] = useState(() => desktopVideoMaxWidth("medium", deskCaptionRem(DEFAULT_SUBTITLE_SCALE, DEFAULT_CAPTION_ROWS.jp, DEFAULT_CAPTION_ROWS.en, true)));
  useEffect(() => {
    setStageRem(savedPhoneStageRem());
    setDeskVideoMax(savedDesktopVideoMaxWidth());
  }, []);

  return (
    <div aria-busy="true" aria-label="Loading the player">
      {/* Phone */}
      <div className="md:hidden pb-[calc(5rem+env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-30 bg-gray-50 dark:bg-nord0 border-b border-gray-200/70 dark:border-[#4c566a]/50">
          <div className="relative w-full aspect-video flex items-center justify-center rounded-lg bg-gray-200 dark:bg-[#3b4252]">
            {playDisc}
          </div>
          <div className="px-2">{seekRow}</div>
          <div className="px-2 pt-1">
            <div className="flex flex-col justify-center overflow-hidden" style={{ height: `${stageRem.toFixed(2)}rem` }}>
              <SubtitleLoadingNote />
            </div>
            <div className="h-9" />
          </div>
        </div>
        <PhoneVideoHeader />
        <TranscriptSkeleton />
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200/80 dark:border-[#4c566a]/70 bg-white/85 dark:bg-[#3b4252]/90 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
          <div className="max-w-md mx-auto px-3 py-1.5">
            <div className="h-12 flex items-center justify-center">
              <div className="h-12 w-12 rounded-full bg-gray-200 dark:bg-[#434c5e]" />
            </div>
          </div>
        </div>
      </div>

      {/* Tablet and desktop */}
      <div className="hidden md:block max-w-[96rem] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col lg:flex-row gap-4">
          <div className="flex-1 min-w-0">
            <PhoneVideoHeader menu={<div className="-mr-1.5 min-h-[40px] min-w-[40px]" />} />
            <div className="flex justify-center px-2 sm:px-0 mt-2 lg:mt-4 max-lg:pt-1.5">
              <div
                className="relative w-full aspect-video flex items-center justify-center rounded-lg bg-gray-200 dark:bg-[#3b4252]"
                style={{ maxWidth: deskVideoMax }}
              >
                {playDisc}
              </div>
            </div>
            <div className="flex justify-center px-2 sm:px-0 mt-1.5">
              <div className="w-full" style={{ maxWidth: deskVideoMax }}>{seekRow}</div>
            </div>
            <div className="pt-2">
              <SubtitleLoadingNote />
            </div>
          </div>
          <div className="hidden lg:block lg:w-96 xl:w-[26rem] flex-shrink-0 h-[calc(100vh-5rem)] rounded-xl bg-white dark:bg-[#3b4252] ring-1 ring-gray-200/70 dark:ring-[#4c566a]/60" />
        </div>
      </div>
    </div>
  );
}

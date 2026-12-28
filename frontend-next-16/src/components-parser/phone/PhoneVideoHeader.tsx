"use client";

import React from "react";
import { EllipsisVerticalIcon } from "@heroicons/react/24/outline";

interface PhoneVideoHeaderProps {
  title?: string;
  channel?: string;
  duration?: string;
  /** Knowledge chips (coverage %, due words) - rendered on the meta line. */
  meta?: React.ReactNode;
  onOpenMenu?: () => void;
  /** Desktop passes its popover menu here instead of the sheet trigger. */
  menu?: React.ReactNode;
}

/**
 * One-row video identity (phone and desktop). Replaces the tab row, flag
 * switcher, help icons, URL form, the URL title card (which repeated the
 * thumbnail the player already shows) and the desktop Save/Share card and
 * footer - all of those live in the menu behind ⋮.
 */
export default function PhoneVideoHeader({ title, channel, duration, meta, onOpenMenu, menu }: PhoneVideoHeaderProps) {
  const sub = [channel, duration].filter(Boolean).join(" · ");
  return (
    // relative: the coverage chips' word list opens as a popover under the row
    <div className="relative flex items-start gap-1 px-3 pt-2 pb-1.5">
      <div className="flex-1 min-w-0">
        {/* Title and meta line each keep one fixed height, loaded or not: the
            title arrives after the player, the chips after the subtitles, and
            neither may move the video or the transcript when it does. */}
        {title ? (
          <h1 className="h-5 text-sm font-semibold leading-5 text-gray-900 dark:text-[#eceff4] truncate">{title}</h1>
        ) : (
          <div className="h-5 flex items-center" aria-hidden="true">
            <div className="h-3.5 w-3/4 rounded bg-gray-200 dark:bg-[#434c5e] animate-pulse" />
          </div>
        )}
        <div className="mt-0.5 h-6 flex items-center gap-x-1.5 min-w-0 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sub ? (
            <p className="flex-shrink-0 text-xs text-[#6b7280] dark:text-[#81a1c1]">{sub}</p>
          ) : (
            <div className="h-3 w-24 flex-shrink-0 rounded bg-gray-200 dark:bg-[#434c5e] animate-pulse" aria-hidden="true" />
          )}
          {meta}
        </div>
      </div>
      {menu ?? (
        <button
          type="button"
          onClick={onOpenMenu}
          className="-mr-1.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
          aria-label="Video menu"
          title="Video menu"
        >
          <EllipsisVerticalIcon className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}

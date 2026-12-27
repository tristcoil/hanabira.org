"use client";

/**
 * The Today card's lead: the one action that matters most today, 76px, with
 * the screen's only filled button (secondary when a class Start leads or the
 * day is done). Also the reviews slot's honest failure: "Couldn't load your
 * reviews" with Retry, never "no decks".
 */

import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import type { TodayItem } from "@/features/today/orderToday";
import { primaryBtn, secondaryBtn } from "../shared/ui";
import { ItemTitle, TODAY_ICONS } from "./TodayRow";

const ROW = "flex min-h-[76px] items-center gap-3 px-4 py-3 sm:px-6";

export interface LeadRowProps {
  item: TodayItem;
  /** The screen's one filled button; false when a class Start leads or the day is done. */
  filled?: boolean;
  /** Replaces the kind's icon (the welcome card's lead). */
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  /** "reviewsError" rows: refetch the due counts. */
  onRetry?: () => void;
  retrying?: boolean;
}

/** The subtitle with its door ("4 tricky") as a muted link of its own: this
 *  row is not itself a link, so the link nests nowhere. TodayRow, whose
 *  whole row is a link, keeps the same words as plain text. */
function Subtitle({ item }: { item: TodayItem }) {
  const { subtitle = "", subtitleLink: link } = item;
  if (!link) return <>{subtitle}</>;
  const head = subtitle.endsWith(link.text) ? subtitle.slice(0, -link.text.length) : `${subtitle} · `;
  return (
    <>
      {head}
      <Link
        href={link.href}
        className="underline decoration-dotted underline-offset-2 transition-colors hover:text-indigo-600 dark:hover:text-[#88c0d0]"
      >
        {link.text}
      </Link>
    </>
  );
}

export default function LeadRow({ item, filled = true, icon, onRetry, retrying = false }: LeadRowProps) {
  if (item.kind === "reviewsError") {
    return (
      <div className={ROW}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-yellow-50 dark:bg-[#ebcb8b]/30" aria-hidden="true">
          <ExclamationTriangleIcon className="h-5 w-5 text-yellow-600 dark:text-[#ebcb8b]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4]">{item.title}</span>
          <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">Your cards are safe - try again in a moment.</span>
        </span>
        <button type="button" onClick={onRetry} disabled={retrying} className={`${secondaryBtn} shrink-0`}>
          {retrying ? "Retrying…" : "Retry"}
        </button>
      </div>
    );
  }

  const Icon = icon ?? TODAY_ICONS[item.kind];
  return (
    <div className={ROW}>
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
          filled ? "bg-indigo-50 dark:bg-[#5e81ac]/30" : "bg-gray-50 dark:bg-[#2e3440]"
        }`}
        aria-hidden="true"
      >
        <Icon className={`h-5 w-5 ${filled ? "text-indigo-600 dark:text-[#88c0d0]" : "text-gray-500 dark:text-[#81a1c1]"}`} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block line-clamp-2 text-base font-medium text-gray-900 dark:text-[#eceff4]">
          <ItemTitle item={item} />
        </span>
        {item.subtitle && (
          <span className="mt-0.5 block line-clamp-2 text-xs text-gray-500 dark:text-[#81a1c1]">
            <Subtitle item={item} />
          </span>
        )}
      </span>
      {item.action && (
        <Link href={item.href} className={`${filled ? primaryBtn : secondaryBtn} shrink-0`}>
          {item.action}
        </Link>
      )}
    </div>
  );
}

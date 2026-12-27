"use client";

/**
 * A Today-card row that opens in place (the media words, the forum replies):
 * shaped like shared/Row (icon tile, title, one-line subtitle, 60px) but its
 * whole header is one <button aria-expanded> with a chevron that turns, and
 * its body renders under it only while open. Sits directly in the card's
 * divide-y list, like Row.
 */

import { useId, type ComponentType, type ReactNode, type SVGProps } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { iconTile } from "../shared/ui";

export interface InPlaceRowProps {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  title: ReactNode;
  subtitle?: ReactNode;
  open: boolean;
  onToggle: () => void;
  /** The body, rendered under the header while open. */
  children: ReactNode;
}

export default function InPlaceRow({ icon: Icon, title, subtitle, open, onToggle, children }: InPlaceRowProps) {
  const panelId = `${useId()}-body`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
        className="group flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]"
      >
        <span className={iconTile} aria-hidden="true">
          <Icon className="h-5 w-5 text-gray-500 dark:text-[#81a1c1]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-gray-900 dark:text-[#eceff4]">{title}</span>
          {subtitle ? <span className="block truncate text-xs text-gray-500 dark:text-[#81a1c1]">{subtitle}</span> : null}
        </span>
        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-gray-400 transition-transform group-hover:text-indigo-500 dark:text-[#81a1c1] dark:group-hover:text-[#88c0d0] ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div id={panelId} className="px-4 pb-4 sm:pl-16">
          {children}
        </div>
      )}
    </div>
  );
}

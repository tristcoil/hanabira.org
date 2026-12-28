"use client";

/**
 * The dashboard tabs. Each tab is a URL, so these are buttons in a
 * labelled nav with aria-current, not an ARIA tablist (the classroom
 * harnesses click getByRole('button', { name: /^Account/ })). All of them fit
 * at 360px: below 600px only the active tab keeps its label, below 360px none
 * do, and from sm to md (where the language chip joins the row) again only the
 * active one (screen readers keep every label). The
 * active tab is a tint, never a filled pill: the one filled indigo on a
 * screen is its lead action.
 */

import type { ComponentType, SVGProps } from "react";
import {
  ArrowTrendingUpIcon,
  BookOpenIcon,
  ChartBarIcon,
  SunIcon,
  UserCircleIcon,
} from "@heroicons/react/24/outline";
import {
  ArrowTrendingUpIcon as ArrowTrendingUpSolid,
  BookOpenIcon as BookOpenSolid,
  ChartBarIcon as ChartBarSolid,
  SunIcon as SunSolid,
  UserCircleIcon as UserCircleSolid,
} from "@heroicons/react/24/solid";
import { selected } from "../shared/ui";
import { DASHBOARD_TABS, type DashboardTab } from "./tabs";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const TAB_META: Record<DashboardTab, { label: string; Icon: Icon; ActiveIcon: Icon }> = {
  today: { label: "Today", Icon: SunIcon, ActiveIcon: SunSolid },
  progress: { label: "Progress", Icon: ArrowTrendingUpIcon, ActiveIcon: ArrowTrendingUpSolid },
  words: { label: "Words", Icon: BookOpenIcon, ActiveIcon: BookOpenSolid },
  plan: { label: "Usage", Icon: ChartBarIcon, ActiveIcon: ChartBarSolid },
  account: { label: "Account", Icon: UserCircleIcon, ActiveIcon: UserCircleSolid },
};

interface Props {
  active: DashboardTab;
  onSelect: (tab: DashboardTab) => void;
}

export default function TabBar({ active, onSelect }: Props) {
  return (
    <nav
      aria-label="Dashboard sections"
      className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white p-1 shadow-sm dark:border-[#4c566a] dark:bg-[#3b4252]"
    >
      {DASHBOARD_TABS.map((tab) => {
        const { label, Icon, ActiveIcon } = TAB_META[tab];
        const isActive = tab === active;
        const Glyph = isActive ? ActiveIcon : Icon;
        return (
          <button
            key={tab}
            type="button"
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelect(tab)}
            className={`inline-flex h-10 flex-auto items-center justify-center gap-1 rounded-md px-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] sm:flex-none xl:gap-2 xl:px-3 xl:text-sm ${
              isActive ? selected : "text-gray-600 hover:bg-gray-100 dark:text-[#d8dee9] dark:hover:bg-[#434c5e]"
            }`}
          >
            <Glyph className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={isActive ? "max-[359px]:sr-only" : "max-[599px]:sr-only sm:max-md:sr-only"}>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

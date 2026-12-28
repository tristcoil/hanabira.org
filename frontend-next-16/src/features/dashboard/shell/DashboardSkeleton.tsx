/**
 * Static loading placeholders at the final layout's heights. No pulse.
 */

import { card, skeleton } from "../shared/ui";

/** Four tab placeholders inside the tab bar's card. */
export function TabBarSkeleton() {
  return (
    <div className="flex gap-1 rounded-lg border border-gray-200 bg-white p-1 shadow-sm dark:border-[#4c566a] dark:bg-[#3b4252]" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex h-10 flex-auto items-center justify-center sm:w-28 sm:flex-none">
          <div className={`${skeleton} h-3 w-12`} />
        </div>
      ))}
    </div>
  );
}

/** A card with a header and three 60px rows: the shape of every tab's first section. */
export function PanelSkeleton() {
  return (
    <div role="status" className={card}>
      <span className="sr-only">Loading your dashboard</span>
      <div aria-hidden="true">
        <div className="flex min-h-14 items-center border-b border-gray-200 px-4 dark:border-[#4c566a] sm:px-6">
          <div className={`${skeleton} h-4 w-24`} />
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
            <div className={`${skeleton} h-9 w-9 rounded-lg`} />
            <div className="flex-1 space-y-2">
              <div className={`${skeleton} h-3 w-2/3`} />
              <div className={`${skeleton} h-2.5 w-1/3`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The whole page while the URL is read (Suspense fallback): tabs, first section. */
export default function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:space-y-6 sm:px-6 lg:px-8">
        <TabBarSkeleton />
        <PanelSkeleton />
      </div>
    </div>
  );
}

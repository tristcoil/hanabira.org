"use client";

/**
 * /user-dashboard: one sr-only h1, the tab row and ONLY the active
 * panel. Panels mount once the account and its API token are known; their
 * data lives in session caches keyed by user.sub, so switching back costs
 * no request. Signed out: an inline sign-in card. Token failure: a session
 * card, never a page of confident zeros.
 * A ?lang= (ja, or the inventory API's jp) switches the study language once.
 */

import { type ComponentType } from "react";
import { useUser } from "@/lib/localUser";
import { DashboardSessionProvider } from "../shared/session";
import TodayTab from "../today/TodayTab";
import ProgressTab from "../progress/ProgressTab";
import WordsTab from "../words/WordsTab";
import PlanTab from "../plan/PlanTab";
import AccountTab from "../account/AccountTab";
import { DashboardModalsProvider } from "./DashboardModals";
import { PanelSkeleton } from "./DashboardSkeleton";
import SectionBoundary from "./SectionBoundary";
import SessionExpiredCard from "./SessionExpiredCard";
import TabBar from "./TabBar";
import type { DashboardTab } from "./tabs";
import type { PanelProps } from "./types";
import { useAchievementUnlocks } from "./useAchievementUnlocks";
import { useDashboardTab } from "./useDashboardTab";
import { useHashTarget } from "./useHashTarget";
import { useSessionToken } from "./useSessionToken";

const PANELS: Record<DashboardTab, ComponentType<PanelProps>> = {
  today: TodayTab,
  progress: ProgressTab,
  words: WordsTab,
  plan: PlanTab,
  account: AccountTab,
};

/** The mounted panel, plus what runs once a session exists whichever tab is open. */
function ActivePanel({ tab, anchor, anchorNonce }: { tab: DashboardTab; anchor: string | null; anchorNonce: number }) {
  useAchievementUnlocks();
  // after the panel's own effects (children run first), so its folds are registered
  useHashTarget(anchor, anchorNonce, tab);
  const Panel = PANELS[tab];
  return (
    <SectionBoundary key={tab} name={`${tab} tab`}>
      <Panel anchor={anchor} />
    </SectionBoundary>
  );
}

export default function DashboardShell() {
  const { user } = useUser();
  const { tab, anchor, anchorNonce, selectTab } = useDashboardTab();
  const sub = user?.sub ?? "";
  const { state, retry } = useSessionToken(sub);

  let body;
  body = (
    <>
      <TabBar active={tab} onSelect={selectTab} />
      {state.status === "ready" ? (
        <DashboardSessionProvider value={state.session}>
          <DashboardModalsProvider>
            <ActivePanel tab={tab} anchor={anchor} anchorNonce={anchorNonce} />
          </DashboardModalsProvider>
        </DashboardSessionProvider>
      ) : state.status === "loading" ? (
        <PanelSkeleton />
      ) : (
        <SessionExpiredCard onRetry={retry} />
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:space-y-6 sm:px-6 lg:px-8">
        <h1 className="sr-only">Dashboard</h1>
        {body}
      </div>
    </div>
  );
}

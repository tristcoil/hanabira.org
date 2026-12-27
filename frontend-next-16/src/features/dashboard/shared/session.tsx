"use client";

import { createContext, useContext } from "react";

/**
 * The signed-in account the dashboard shell resolved. Panels mount only once
 * it exists, so inside a panel `sub` and `idToken` are never empty.
 */
export interface DashboardSession {
  /** User id (sub): the key for every per-account cache and stored choice. */
  sub: string;
  /** JWT for makeAuthenticatedRequest (f-api, llm-api). */
  idToken: string;
}

const DashboardSessionContext = createContext<DashboardSession | null>(null);

export const DashboardSessionProvider = DashboardSessionContext.Provider;

/** The session inside a dashboard panel. Throws outside the shell (a wiring bug, caught by SectionBoundary). */
export function useDashboardSession(): DashboardSession {
  const session = useContext(DashboardSessionContext);
  if (!session) throw new Error("useDashboardSession is only available inside the dashboard shell");
  return session;
}

/** The session, or null outside the dashboard shell (components that are also used on other pages). */
export function useOptionalDashboardSession(): DashboardSession | null {
  return useContext(DashboardSessionContext);
}

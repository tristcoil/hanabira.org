"use client";

/**
 * The API token for the signed-in account. It must carry that account's sub:
 * another tab can sign out and in as someone else while a token is still
 * cached, and fetchTokenForPrincipal never hands over a token for anyone
 * else. At the token's exp a fresh one is fetched; none means the session
 * expired, and the shell's card says so instead of every section failing
 * on its own.
 */

import { useEffect, useState } from "react";
import { fetchTokenForPrincipal, invalidateTokenCache } from "@/utils/api";
import { setCacheOwner } from "../shared/cachedRequest";
import type { DashboardSession } from "../shared/session";

export type SessionState =
  | { status: "loading" }
  | { status: "ready"; session: DashboardSession }
  | { status: "expired" | "unreachable" };

// setTimeout's ceiling (about 24.8 days): a longer delay would fire at once
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Milliseconds until the JWT's exp; null when it has none or it has already passed. */
export function msUntilExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const left = typeof payload?.exp === "number" ? payload.exp * 1000 - Date.now() : NaN;
    return left > 0 ? left : null;
  } catch {
    return null;
  }
}

/** A 401/403, or a token for another account: only signing in again helps. Anything else is a network problem. */
function failure(error: unknown): "expired" | "unreachable" {
  const message = error instanceof Error ? error.message : String(error);
  return /status: (401|403)\b|Could not verify/.test(message) ? "expired" : "unreachable";
}

export function useSessionToken(sub: string): { state: SessionState; retry: () => void } {
  const [state, setState] = useState<SessionState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!sub) return;
    let alive = true;
    setState({ status: "loading" });
    fetchTokenForPrincipal(sub)
      .then((idToken) => {
        if (!alive) return;
        setCacheOwner(sub);
        setState({ status: "ready", session: { sub, idToken } });
      })
      .catch((error: unknown) => {
        if (alive) setState({ status: failure(error) });
      });
    return () => {
      alive = false;
    };
  }, [sub, attempt]);

  const ready = state.status === "ready" ? state.session : null;
  useEffect(() => {
    if (!ready) return;
    const left = msUntilExpiry(ready.idToken);
    // no exp, or already past it (a skewed clock, a test token): no timer, so no refetch loop
    if (left === null) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      invalidateTokenCache();
      fetchTokenForPrincipal(ready.sub)
        .then((idToken) => {
          // a renewed token keeps the panels mounted
          if (alive && idToken !== ready.idToken) setState({ status: "ready", session: { sub: ready.sub, idToken } });
        })
        .catch((error: unknown) => {
          if (alive) setState({ status: failure(error) });
        });
    }, Math.min(left, MAX_TIMER_MS));
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [ready]);

  // A session for another account never reaches the panels, not even for the render before the effect runs.
  const current: SessionState = ready && ready.sub !== sub ? { status: "loading" } : state;
  return { state: current, retry: () => setAttempt((n) => n + 1) };
}

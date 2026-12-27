"use client";

/**
 * The active tab comes from the URL on every navigation (useSearchParams),
 * so Back/Forward, refresh, shared links and same-page links such as the
 * Sidebar's ?tab=billing all work. A legacy or non-canonical URL is replaced
 * once with its canonical form (other params and the hash kept). Tab clicks
 * push ?tab=<id> (goToDashboard); Today is the bare URL.
 *
 * The hash is tracked here as well (useSearchParams does not carry it):
 * read on every navigation, on hashchange, and on clicks of same-page hash
 * links, which Next performs with pushState and no event of its own.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DASHBOARD_PATH, dashboardHref, decodeHash, resolveDashboardUrl, resolveTabParam, type DashboardTab } from "./tabs";

/**
 * Opens a dashboard URL (a tab click, a toast's "See it"). On the dashboard
 * it is a native history push: Next syncs it into useSearchParams without
 * the server round trip router.push makes, so the tab switches at once and
 * nothing scrolls. From any other page (a toast outlives the dashboard, the
 * ToastProvider sits in the root layout) a push would pin the new URL to
 * that page's tree, so it navigates instead: through `router` when given,
 * else with a full page load.
 */
export function goToDashboard(href: string, router?: { push: (href: string) => void }): void {
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) {
    if (router) router.push(href);
    else window.location.assign(url.href);
    return;
  }
  window.history.pushState(null, "", href);
  // pushState fires no hashchange: tell the hook, so a hash on the same tab is revealed too
  navigationListeners.forEach((listener) => listener());
}

const navigationListeners = new Set<() => void>();

export interface DashboardTabState {
  tab: DashboardTab;
  /** The hash target without "#", or null. */
  anchor: string | null;
  /** Changes on every navigation to a hash, so the same target can be revealed again. */
  anchorNonce: number;
  selectTab: (tab: DashboardTab) => void;
  /** The current URL (path, query, hash): where signing in returns to. */
  returnTo: string;
}

export function useDashboardTab(): DashboardTabState {
  const searchParams = useSearchParams();
  const pathname = usePathname() || DASHBOARD_PATH;
  const router = useRouter();
  const search = searchParams?.toString() ?? "";
  // Resolved during render, so the right panel mounts on the first paint.
  const { tab, anchor: implied } = resolveTabParam(searchParams?.get("tab"));
  const [hash, setHash] = useState({ value: "", nonce: 0 });
  const replacedWith = useRef<string | null>(null);
  const tabRef = useRef(tab);
  tabRef.current = tab;

  useEffect(() => {
    const location = resolveDashboardUrl(search, window.location.hash, pathname);
    const value = location.anchor ?? "";
    setHash((prev) => (prev.value === value ? prev : { value, nonce: prev.nonce + 1 }));
    if (!location.changed) {
      replacedWith.current = null;
    } else if (replacedWith.current !== location.url) {
      // once per legacy URL: the effect can run again before the replace lands
      replacedWith.current = location.url;
      router.replace(location.url, { scroll: false });
    }
  }, [search, pathname, router]);

  useEffect(() => {
    const onHashChange = () => setHash((prev) => ({ value: decodeHash(window.location.hash), nonce: prev.nonce + 1 }));
    // Same-page hash links (a Next <Link> to #usage-history while on Plan): reveal even when the hash is unchanged.
    // No defaultPrevented check: <Link> prevents the default to navigate client-side.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || !url.hash) return;
      // a link to another tab is handled by the navigation itself
      if (resolveTabParam(url.searchParams.get("tab")).tab !== tabRef.current) return;
      const value = decodeHash(url.hash);
      setHash((prev) => ({ value, nonce: prev.nonce + 1 }));
    };
    window.addEventListener("hashchange", onHashChange);
    navigationListeners.add(onHashChange);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      navigationListeners.delete(onHashChange);
      document.removeEventListener("click", onClick);
    };
  }, []);

  const selectTab = useCallback(
    (next: DashboardTab) => {
      if (next === tabRef.current && !window.location.hash) return;
      goToDashboard(dashboardHref(next, null, window.location.search, pathname));
    },
    [pathname],
  );

  const anchor = hash.value || implied || null;
  const returnTo = `${pathname}${search ? `?${search}` : ""}${anchor ? `#${anchor}` : ""}`;
  return { tab, anchor, anchorNonce: hash.nonce, selectTab, returnTo };
}

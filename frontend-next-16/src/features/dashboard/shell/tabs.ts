/**
 * The dashboard's URL contract: which panel a `?tab=` value opens, the
 * canonical URL it settles on and the hash a legacy value implies. Every
 * value ever linked (emails, old payment links, the Sidebar)
 * keeps working. Pure; pinned by tabs.test.ts and applied by useDashboardTab.
 */
import type { StudyLang } from "@/lib/studyLang";

export type DashboardTab = "today" | "progress" | "words" | "plan" | "account";

export const DASHBOARD_TABS: readonly DashboardTab[] = ["today", "progress", "words", "plan", "account"];

export const DASHBOARD_PATH = "/user-dashboard";

/** The `?tab=` value each tab writes. Today is the bare URL. */
export const TAB_PARAM: Record<DashboardTab, string | null> = {
  today: null,
  progress: "progress",
  words: "words",
  plan: "plan",
  account: "account",
};

interface TabAlias {
  tab: DashboardTab;
  /** The hash the value implies when the URL carries none. */
  anchor?: string;
}

const ALIASES: Record<string, TabAlias> = {
  today: { tab: "today" },
  overview: { tab: "today" },
  progress: { tab: "progress" },
  insights: { tab: "progress" },
  // the retired 3D worlds tab
  worlds: { tab: "today" },
  words: { tab: "words" },
  // the retired /my-knowledge page
  knowledge: { tab: "words" },
  plan: { tab: "plan" },
  membership: { tab: "plan" },
  // retired payment tabs land on the usage they sat next to
  billing: { tab: "plan", anchor: "usage" },
  patreon: { tab: "plan" },
  usage: { tab: "plan", anchor: "usage" },
  account: { tab: "account" },
};

/** The tab a `?tab=` value opens. Missing and unknown values open Today. */
export function resolveTabParam(value: string | null | undefined): TabAlias {
  const key = (value ?? "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ALIASES, key) ? ALIASES[key] : { tab: "today" };
}

/** "#vacation" -> "vacation"; "" or "#" -> "". */
export function decodeHash(hash: string | null | undefined): string {
  const raw = (hash ?? "").replace(/^#/, "");
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function toParams(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
}

function buildUrl(pathname: string, params: URLSearchParams, hash: string | null): string {
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash ? `#${hash}` : ""}`;
}

function withTab(params: URLSearchParams, tab: DashboardTab): URLSearchParams {
  const value = TAB_PARAM[tab];
  // set() keeps the param's position among the others and drops duplicates
  if (value === null) params.delete("tab");
  else params.set("tab", value);
  return params;
}

export interface DashboardLocation {
  tab: DashboardTab;
  /** The hash target without "#": the URL's own hash, else the one a legacy value implies. */
  anchor: string | null;
  /** The canonical URL: path, every other query param unchanged, hash. */
  url: string;
  /** The current URL is not canonical and should be replaced (once). */
  changed: boolean;
}

/** Resolves a dashboard URL (its search and hash) to a tab and its canonical form. */
export function resolveDashboardUrl(search: string, hash: string, pathname: string = DASHBOARD_PATH): DashboardLocation {
  const params = toParams(search);
  const values = params.getAll("tab");
  const raw = values.length ? values[0] : null;
  const { tab, anchor: implied } = resolveTabParam(raw);
  const ownHash = (hash ?? "").replace(/^#/, "");
  const anchor = decodeHash(ownHash) || implied || null;
  const changed = raw !== TAB_PARAM[tab] || values.length > 1 || (!ownHash && Boolean(implied));
  return { tab, anchor, url: buildUrl(pathname, withTab(params, tab), ownHash || implied || null), changed };
}

/**
 * The URL that opens `tab`: `?tab=<id>` (Today drops it), the other params of
 * `search` kept, and an optional hash target. For links and tab clicks.
 */
export function dashboardHref(
  tab: DashboardTab,
  anchor?: string | null,
  search: string = "",
  pathname: string = DASHBOARD_PATH,
): string {
  return buildUrl(pathname, withTab(toParams(search), tab), anchor || null);
}

/**
 * Deep link to one word's dossier in the Words tab:
 * `/user-dashboard?tab=words&word=<w>` (+ `&lang=<StudyLang>` when given).
 */
export function wordDossierHref(word: string, lang?: StudyLang): string {
  const params = new URLSearchParams({ tab: "words", word });
  if (lang) params.set("lang", lang);
  return `${DASHBOARD_PATH}?${params.toString()}`;
}

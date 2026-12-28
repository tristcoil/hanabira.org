"use client";

/**
 * Session cache for the dashboard's GET requests (the useSrsDue pattern).
 * Only the active tab is mounted, so returning to a tab or re-opening a
 * ledger row must cost no request: responses live at module level for the
 * whole page session. Entries belong to one account (user.sub) and are
 * dropped when another account asks; identical requests in flight are
 * shared; failures and malformed bodies are never cached.
 *
 * After a write, call invalidateCached(endpoint): every mounted useCached()
 * of that endpoint refetches.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { makeAuthenticatedRequest } from "@/utils/api";
import { subscribeKnowledgeChanged } from "@/features/familiarity/statusWrites";
import { useOptionalDashboardSession, type DashboardSession } from "./session";

/** Shape guard: the typed value, or null when the body is not what the caller expects. */
export type ResponseParser<T> = (raw: unknown) => T | null;

export interface CachedRequestOptions<T> {
  parse?: ResponseParser<T>;
  /** Serve a cached response only while it is younger than this. Default: the whole session. */
  maxAgeMs?: number;
  /** Refetch even when a cached response exists; the new one replaces it. */
  force?: boolean;
}

export type Fetcher = (endpoint: string, token: string) => Promise<unknown>;

interface Entry {
  raw: unknown;
  hasValue: boolean;
  at: number;
  inflight: Promise<unknown> | null;
}

const unexpected = (endpoint: string) => new Error(`Unexpected response from ${endpoint}`);

function parsed<T>(raw: unknown, endpoint: string, parse?: ResponseParser<T>): T {
  if (!parse) return raw as T;
  const value = parse(raw);
  if (value === null || value === undefined) throw unexpected(endpoint);
  return value;
}

/** A cache bound to one fetcher. The app uses the default instance below; tests make their own. */
export function createRequestCache(fetcher: Fetcher) {
  let owner: string | null = null;
  let generation = 0;
  let epoch = 0;
  const entries = new Map<string, Entry>();
  const invalidated = new Map<string, number>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  /** A different account: forget everything the previous one loaded. */
  function setOwner(sub: string): void {
    if (owner === sub) return;
    owner = sub;
    generation += 1;
    entries.clear();
    invalidated.clear();
    notify();
  }

  function fresh(entry: Entry | undefined, maxAgeMs?: number): entry is Entry {
    if (!entry?.hasValue) return false;
    return maxAgeMs === undefined || Date.now() - entry.at <= maxAgeMs;
  }

  /** The raw response body (validated by `parse` when given), from the cache or the network. */
  function requestRaw<T = unknown>(
    sub: string,
    token: string,
    endpoint: string,
    options: CachedRequestOptions<T> = {},
  ): Promise<unknown> {
    if (!sub || !token) return Promise.reject(new Error("Not signed in"));
    setOwner(sub);
    const entry = entries.get(endpoint);
    if (!options.force && fresh(entry, options.maxAgeMs)) return Promise.resolve(entry.raw);
    if (entry?.inflight) return entry.inflight;

    const gen = generation;
    const target: Entry = entry ?? { raw: undefined, hasValue: false, at: 0, inflight: null };
    const promise = fetcher(endpoint, token).then((raw) => {
      // validate before caching: a malformed 200 must never reach the next reader
      if (options.parse) parsed(raw, endpoint, options.parse);
      if (gen === generation && entries.get(endpoint) === target) {
        target.raw = raw;
        target.hasValue = true;
        target.at = Date.now();
      }
      return raw;
    });
    target.inflight = promise;
    entries.set(endpoint, target);
    const settle = () => {
      if (target.inflight === promise) target.inflight = null;
      if (gen === generation) notify();
    };
    promise.then(settle, settle);
    return promise;
  }

  function request<T = unknown>(
    sub: string,
    token: string,
    endpoint: string,
    options: CachedRequestOptions<T> = {},
  ): Promise<T> {
    return requestRaw(sub, token, endpoint, options).then((raw) => parsed(raw, endpoint, options.parse));
  }

  /** The cached response for this account, if any (and young enough). Never fetches. */
  function peek(sub: string, endpoint: string, maxAgeMs?: number): { raw: unknown } | undefined {
    if (!sub || sub !== owner) return undefined;
    const entry = entries.get(endpoint);
    return fresh(entry, maxAgeMs) ? { raw: entry.raw } : undefined;
  }

  /** Drops matching responses (all when no match is given); mounted useCached() consumers refetch. */
  function invalidate(match?: string | ((endpoint: string) => boolean)): void {
    epoch += 1;
    for (const endpoint of Array.from(entries.keys())) {
      const hit = match === undefined || (typeof match === "string" ? endpoint === match : match(endpoint));
      if (!hit) continue;
      entries.delete(endpoint);
      invalidated.set(endpoint, epoch);
    }
    if (typeof match === "string") invalidated.set(match, epoch);
    notify();
  }

  /** Bumps each time `endpoint` is invalidated; a consumer refetches when it changes. */
  function version(endpoint: string): number {
    return invalidated.get(endpoint) ?? 0;
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function clear(): void {
    owner = null;
    generation += 1;
    entries.clear();
    invalidated.clear();
    notify();
  }

  return { request, requestRaw, peek, invalidate, version, subscribe, setOwner, clear };
}

export type RequestCache = ReturnType<typeof createRequestCache>;

const shared = createRequestCache((endpoint, token) => makeAuthenticatedRequest("GET", endpoint, token));

/** Endpoints whose answer changes with every knowledge write (a word marked
 *  known, an SRS rating, a mined card, a declared status). */
const KNOWLEDGE_PREFIXES = [
  "/f-api/v1/known-words",
  "/f-api/v1/comprehension-debt",
  "/f-api/v1/knowledge-graph",
  "/f-api/v1/grammar-graph",
  "/f-api/v1/memory-depth",
  "/f-api/v1/known-timeline",
  "/f-api/v1/known-kanji",
  "/f-api/v1/knowledge-snapshots",
  "/f-api/v1/word-inventory",
];

export const isKnowledgeEndpoint = (endpoint: string): boolean =>
  KNOWLEDGE_PREFIXES.some((prefix) => endpoint.startsWith(prefix));

// The coherence door: any knowledge write, in this tab or another, drops
// the knowledge responses so mounted useCached() consumers refetch.
if (typeof window !== "undefined") subscribeKnowledgeChanged(() => shared.invalidate(isKnowledgeEndpoint));

/** GET through the session cache. Rejects when signed out, on a failed request, or when `parse` rejects the body. */
export const cachedRequest = shared.request;
/** Drops cached responses (one endpoint, a predicate, or all); mounted useCached() consumers refetch. */
export const invalidateCached = shared.invalidate;
/** Forget the previous account's responses; the shell calls this when a session starts. */
export const setCacheOwner = shared.setOwner;


export interface CachedState<T> {
  data: T | null;
  error: Error | null;
  /** A request is running and nothing is on screen yet. */
  loading: boolean;
  /** Refetch (a Retry button). Other consumers of the endpoint update too. */
  reload: () => Promise<void>;
}

export interface UseCachedOptions<T> {
  parse?: ResponseParser<T>;
  maxAgeMs?: number;
  /** false = do not fetch yet, e.g. until a row opens. Default true. */
  enabled?: boolean;
  /** Defaults to the dashboard shell's session; pass one to use the hook elsewhere. */
  session?: DashboardSession | null;
}

interface HookState<T> {
  key: string;
  raw: unknown;
  data: T | null;
  error: Error | null;
  loading: boolean;
}

const toError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

/** Hook form of cachedRequest, bound to `cache` (the shared one in the app, a test's own in tests). */
export function useCachedFrom<T = unknown>(
  cache: RequestCache,
  endpoint: string | null,
  options: UseCachedOptions<T> = {},
): CachedState<T> {
  const context = useOptionalDashboardSession();
  const session = options.session === undefined ? context : options.session;
  const sub = session?.sub ?? "";
  const token = session?.idToken ?? "";
  const { maxAgeMs } = options;
  const enabled = options.enabled !== false && Boolean(endpoint && sub && token);
  const parseRef = useRef(options.parse);
  parseRef.current = options.parse;
  const key = `${sub}\n${endpoint ?? ""}`;

  // What is already cached renders on the first paint: no skeleton flash on a revisit.
  const fromCache = (): HookState<T> => {
    const hit = endpoint ? cache.peek(sub, endpoint, maxAgeMs) : undefined;
    let data: T | null = null;
    let error: Error | null = null;
    if (hit && endpoint) {
      try {
        data = parsed(hit.raw, endpoint, parseRef.current);
      } catch (e) {
        error = toError(e);
      }
    }
    return { key, raw: hit?.raw, data, error, loading: enabled && !hit };
  };
  const [state, setState] = useState<HookState<T>>(fromCache);
  const current = state.key === key ? state : fromCache();

  const reloadRef = useRef<() => Promise<void>>(() => Promise.resolve());

  useEffect(() => {
    if (!enabled || !endpoint) return;
    let alive = true;
    let seenVersion = cache.version(endpoint);

    const show = (raw: unknown) => {
      setState((prev) => {
        if (prev.key === key && prev.raw === raw && !prev.loading) return prev;
        try {
          return { key, raw, data: parsed(raw, endpoint, parseRef.current), error: null, loading: false };
        } catch (e) {
          return { key, raw, data: null, error: toError(e), loading: false };
        }
      });
    };

    // Only the newest load may write: a response requested before an
    // invalidation can land after the refetch and must not overwrite it.
    let latest = 0;
    const load = (force: boolean): Promise<void> => {
      const id = ++latest;
      const hit = force ? undefined : cache.peek(sub, endpoint, maxAgeMs);
      if (hit) {
        show(hit.raw);
        return Promise.resolve();
      }
      setState((prev) => ({
        key,
        raw: prev.key === key ? prev.raw : undefined,
        data: prev.key === key ? prev.data : null,
        error: null,
        loading: prev.key !== key || prev.data === null,
      }));
      return cache
        .requestRaw(sub, token, endpoint, { parse: parseRef.current, maxAgeMs, force })
        .then((raw) => {
          if (alive && id === latest) show(raw);
        })
        .catch((error: unknown) => {
          if (!alive || id !== latest) return;
          setState((prev) => ({
            key,
            raw: prev.key === key ? prev.raw : undefined,
            data: prev.key === key ? prev.data : null,
            error: toError(error),
            loading: false,
          }));
        });
    };

    reloadRef.current = () => load(true);
    void load(false);

    const unsubscribe = cache.subscribe(() => {
      if (!alive) return;
      const version = cache.version(endpoint);
      if (version !== seenVersion) {
        // invalidated after a write elsewhere
        seenVersion = version;
        void load(false);
        return;
      }
      // another consumer's reload stored a newer response
      const hit = cache.peek(sub, endpoint, maxAgeMs);
      if (hit) show(hit.raw);
    });
    return () => {
      alive = false;
      unsubscribe();
      reloadRef.current = () => Promise.resolve();
    };
  }, [cache, enabled, endpoint, sub, token, maxAgeMs, key]);

  const reload = useCallback(() => reloadRef.current(), []);
  return { data: current.data, error: current.error, loading: current.loading, reload };
}

/**
 * The dashboard's data hook: cached per account for the session, deduped,
 * validated by `parse`. `endpoint` null (or `enabled: false`) waits.
 */
export function useCached<T = unknown>(endpoint: string | null, options: UseCachedOptions<T> = {}): CachedState<T> {
  return useCachedFrom<T>(shared, endpoint, options);
}

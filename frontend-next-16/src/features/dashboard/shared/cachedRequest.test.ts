import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { createRequestCache, type CachedState, type RequestCache } from "./cachedRequest";

interface Pending {
  endpoint: string;
  token: string;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

/** A fetcher whose responses the test hands out one by one. */
function manualFetcher() {
  const calls: Pending[] = [];
  const fetcher = (endpoint: string, token: string) =>
    new Promise<unknown>((resolve, reject) => calls.push({ endpoint, token, resolve, reject }));
  return { calls, fetcher };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("identical requests in flight share one fetch; later ones are served from the cache", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  const a = cache.request("user|anna", "t1", "/f-api/v1/achievements");
  const b = cache.request("user|anna", "t1", "/f-api/v1/achievements");
  assert.equal(calls.length, 1);
  calls[0].resolve({ achievements: [] });
  assert.deepEqual(await a, { achievements: [] });
  assert.equal(await b, await a);
  assert.deepEqual(await cache.request("user|anna", "t1", "/f-api/v1/achievements"), { achievements: [] });
  assert.equal(calls.length, 1);
  assert.deepEqual(cache.peek("user|anna", "/f-api/v1/achievements"), { raw: { achievements: [] } });
});

test("another account never sees the previous account's responses", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  const anna = cache.request("user|anna", "t1", "/f-api/v1/user-data");
  calls[0].resolve({ streakFreezes: 2 });
  await anna;
  assert.ok(cache.peek("user|anna", "/f-api/v1/user-data"));
  assert.equal(cache.peek("user|ben", "/f-api/v1/user-data"), undefined);
  const ben = cache.request("user|ben", "t2", "/f-api/v1/user-data");
  assert.equal(calls.length, 2, "ben is fetched, not served anna's copy");
  assert.equal(calls[1].token, "t2");
  assert.equal(cache.peek("user|anna", "/f-api/v1/user-data"), undefined, "anna's copy is gone");
  calls[1].resolve({ streakFreezes: 0 });
  assert.deepEqual(await ben, { streakFreezes: 0 });
});

test("a response that lands after the account changed is not cached", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  const late = cache.request("user|anna", "t1", "/f-api/v1/user-data");
  cache.setOwner("user|ben");
  calls[0].resolve({ streakFreezes: 2 });
  await late; // anna's own caller still gets her answer
  assert.equal(cache.peek("user|ben", "/f-api/v1/user-data"), undefined);
  assert.equal(cache.peek("user|anna", "/f-api/v1/user-data"), undefined);
});

test("failures are never cached: the next request retries", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  const first = cache.request("user|anna", "t1", "/f-api/v1/community-stats");
  calls[0].reject(new Error("Request failed with status 503"));
  await assert.rejects(first, /503/);
  assert.equal(cache.peek("user|anna", "/f-api/v1/community-stats"), undefined);
  const second = cache.request("user|anna", "t1", "/f-api/v1/community-stats");
  assert.equal(calls.length, 2);
  calls[1].resolve({ median: 3 });
  assert.deepEqual(await second, { median: 3 });
});

test("parse rejects a malformed 200 before it reaches the cache", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  const parse = (raw: unknown) =>
    raw && typeof raw === "object" && Array.isArray((raw as { achievements?: unknown }).achievements)
      ? (raw as { achievements: unknown[] })
      : null;
  const bad = cache.request("user|anna", "t1", "/f-api/v1/achievements", { parse });
  calls[0].resolve({ error: "Failed to fetch achievements" });
  await assert.rejects(bad, /Unexpected response/);
  assert.equal(cache.peek("user|anna", "/f-api/v1/achievements"), undefined);
  const good = cache.request("user|anna", "t1", "/f-api/v1/achievements", { parse });
  calls[1].resolve({ achievements: [{ id: "comeback_king" }] });
  assert.deepEqual(await good, { achievements: [{ id: "comeback_king" }] });
});

test("force and maxAgeMs refetch; the newer response replaces the older", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  const first = cache.request("user|anna", "t1", "/x");
  calls[0].resolve(1);
  await first;
  const forced = cache.request("user|anna", "t1", "/x", { force: true });
  assert.equal(calls.length, 2);
  calls[1].resolve(2);
  assert.equal(await forced, 2);
  assert.equal(await cache.request("user|anna", "t1", "/x"), 2);
  const stale = cache.request("user|anna", "t1", "/x", { maxAgeMs: -1 });
  assert.equal(calls.length, 3);
  calls[2].reject(new Error("offline"));
  await assert.rejects(stale);
  assert.equal(await cache.request("user|anna", "t1", "/x"), 2, "a failed refresh keeps the last good response");
});

test("invalidate drops matching responses, bumps their version and notifies", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  let notified = 0;
  const unsubscribe = cache.subscribe(() => notified++);
  const p1 = cache.request("user|anna", "t1", "/f-api/v1/user-data");
  const p2 = cache.request("user|anna", "t1", "/f-api/v1/vacation-mode");
  calls[0].resolve({ a: 1 });
  calls[1].resolve([]);
  await Promise.all([p1, p2]);
  await tick();
  const before = notified;
  assert.equal(cache.version("/f-api/v1/user-data"), 0);
  cache.invalidate("/f-api/v1/user-data");
  assert.ok(notified > before);
  assert.equal(cache.version("/f-api/v1/user-data"), 1);
  assert.equal(cache.peek("user|anna", "/f-api/v1/user-data"), undefined);
  assert.ok(cache.peek("user|anna", "/f-api/v1/vacation-mode"), "other endpoints stay");
  cache.invalidate((endpoint) => endpoint.startsWith("/f-api/v1/vacation"));
  assert.equal(cache.peek("user|anna", "/f-api/v1/vacation-mode"), undefined);
  unsubscribe();
});

test("a response that lands after an invalidation is not cached (it predates the write)", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  const old = cache.request("user|anna", "t1", "/f-api/v1/user-data");
  cache.invalidate("/f-api/v1/user-data");
  calls[0].resolve({ streakFreezes: 3 });
  await old;
  assert.equal(cache.peek("user|anna", "/f-api/v1/user-data"), undefined);
});

test("signed out: nothing is fetched", async () => {
  const { calls, fetcher } = manualFetcher();
  const cache = createRequestCache(fetcher);
  await assert.rejects(cache.request("", "t1", "/x"), /Not signed in/);
  await assert.rejects(cache.request("user|anna", "", "/x"), /Not signed in/);
  assert.equal(calls.length, 0);
});

// ---------------------------------------------------------------- useCached

// One DOM for the file: react-dom reads the globals once, when it is first imported.
let dom: ReturnType<typeof loadDom> | null = null;
async function loadDom() {
  const jsdom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://dashboard.test/user-dashboard" });
  const g = globalThis as Record<string, unknown>;
  g.window = jsdom.window;
  g.document = jsdom.window.document;
  g.navigator = jsdom.window.navigator;
  g.HTMLElement = jsdom.window.HTMLElement;
  g.Node = jsdom.window.Node;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useCachedFrom } = await import("./cachedRequest");
  return { React, createRoot, useCachedFrom, document: jsdom.window.document };
}
const setupDom = () => (dom ??= loadDom());

test("useCached: loads once, shares the cache across mounts, refetches after an invalidation", async () => {
  const { React, createRoot, useCachedFrom, document } = await setupDom();
  const { calls, fetcher } = manualFetcher();
  const cache: RequestCache = createRequestCache(fetcher);
  const session = { sub: "user|anna", idToken: "t1" };
  const parse = (raw: unknown) => (typeof raw === "object" && raw !== null && "n" in raw ? (raw as { n: number }) : null);
  const seen: CachedState<{ n: number }>[] = [];

  function Probe({ id }: { id: string }) {
    const state = useCachedFrom(cache, "/f-api/v1/thing", { parse, session });
    seen.push(state);
    return React.createElement("span", { id }, state.loading ? "loading" : state.error ? `error:${state.error.message}` : String(state.data?.n));
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await React.act(async () => root.render(React.createElement(Probe, { id: "a" })));
  assert.equal(document.getElementById("a")!.textContent, "loading");
  assert.equal(calls.length, 1);

  await React.act(async () => calls[0].resolve({ n: 1 }));
  assert.equal(document.getElementById("a")!.textContent, "1");

  // a second consumer (e.g. the tab mounted again) paints from the cache at once, with no request
  await React.act(async () =>
    root.render(React.createElement(React.Fragment, null, React.createElement(Probe, { id: "a" }), React.createElement(Probe, { id: "b" }))),
  );
  assert.equal(document.getElementById("b")!.textContent, "1");
  assert.equal(calls.length, 1);

  // a write elsewhere invalidates: both refetch through one request and update
  await React.act(async () => cache.invalidate("/f-api/v1/thing"));
  assert.equal(calls.length, 2);
  await React.act(async () => calls[1].resolve({ n: 2 }));
  assert.equal(document.getElementById("a")!.textContent, "2");
  assert.equal(document.getElementById("b")!.textContent, "2");

  // reload failing keeps the data on screen and reports the error
  const last = seen[seen.length - 1];
  await React.act(async () => {
    void last.reload();
  });
  assert.equal(calls.length, 3);
  await React.act(async () => calls[2].reject(new Error("offline")));
  assert.ok(seen[seen.length - 1].error);
  assert.equal(seen[seen.length - 1].data?.n, 2);

  await React.act(async () => root.unmount());
});

test("useCached: a response requested before an invalidation never overwrites the refetch", async () => {
  const { React, createRoot, useCachedFrom, document } = await setupDom();
  const { calls, fetcher } = manualFetcher();
  const cache: RequestCache = createRequestCache(fetcher);
  const session = { sub: "user|anna", idToken: "t1" };

  function Probe() {
    const state = useCachedFrom<{ n: number }>(cache, "/f-api/v1/user-data", { session });
    return React.createElement("span", { id: "race" }, state.data ? String(state.data.n) : "none");
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await React.act(async () => root.render(React.createElement(Probe)));
  assert.equal(calls.length, 1);
  await React.act(async () => cache.invalidate("/f-api/v1/user-data")); // a write lands while the first read is out
  assert.equal(calls.length, 2);
  await React.act(async () => calls[1].resolve({ n: 2 })); // the fresh read answers first
  await React.act(async () => calls[0].resolve({ n: 1 })); // the stale read answers last
  assert.equal(document.getElementById("race")!.textContent, "2");
  assert.deepEqual(cache.peek("user|anna", "/f-api/v1/user-data"), { raw: { n: 2 } });
  await React.act(async () => root.unmount());
});

test("useCached: a malformed body is an error, not data; disabled waits", async () => {
  const { React, createRoot, useCachedFrom, document } = await setupDom();
  const { calls, fetcher } = manualFetcher();
  const cache: RequestCache = createRequestCache(fetcher);
  const session = { sub: "user|anna", idToken: "t1" };
  const parse = (raw: unknown) => (Array.isArray(raw) ? (raw as string[]) : null);

  function Probe({ enabled }: { enabled: boolean }) {
    const state = useCachedFrom(cache, "/f-api/v1/list", { parse, session, enabled });
    return React.createElement("span", { id: "p" }, state.loading ? "loading" : state.error ? "error" : state.data ? state.data.join(",") : "idle");
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await React.act(async () => root.render(React.createElement(Probe, { enabled: false })));
  assert.equal(document.getElementById("p")!.textContent, "idle");
  assert.equal(calls.length, 0);

  await React.act(async () => root.render(React.createElement(Probe, { enabled: true })));
  assert.equal(calls.length, 1);
  await React.act(async () => calls[0].resolve({ error: "Failed" }));
  assert.equal(document.getElementById("p")!.textContent, "error");
  assert.equal(cache.peek("user|anna", "/f-api/v1/list"), undefined);
  await React.act(async () => root.unmount());
});

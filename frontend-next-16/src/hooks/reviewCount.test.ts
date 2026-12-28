// Run with: npx tsx --tsconfig tsconfig.json --test src/hooks/reviewCount.test.ts
//
// Every surface (top bar, phone nav, SRS page, daily push) shows reviewDebt(),
// and returning to the app refreshes stale counts - the always-mounted badges
// used to keep the count from when the app was opened.

import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import axios from "axios";
import { act, createElement } from "react";
import { renderToString } from "react-dom/server";
import { JSDOM } from "jsdom";
import { REVIEW_HREF, refreshIfStale, refreshSrsDue, reviewDebt, type SrsDueData } from "@/hooks/useSrsDue";
import { studyNavFor } from "@/hooks/useStudyNav";
import { orderToday, type TodayFacts } from "@/features/today/orderToday";

const BASE: SrsDueData = {
  total: 300,
  due: 40,
  newCards: 0,
  byDeck: {},
  byDifficulty: { unknown: 0, hard: 0, medium: 0, easy: 0 },
};

describe("one review number", () => {
  test("is the flashcards due", () => {
    assert.deepEqual(reviewDebt(BASE), { cards: 40, total: 40 });
    assert.deepEqual(reviewDebt(null), { cards: 0, total: 0 });
  });

  test("the phone nav badge equals the top-bar number", () => {
    const nav = studyNavFor("ja", { cardsDue: 40 });
    assert.equal(nav.badge, reviewDebt(BASE).total);
    assert.equal(nav.reviewHref, REVIEW_HREF);
  });
});

describe("the Today card", () => {
  const facts = (due: number): TodayFacts => ({
    reviews: { due, total: 300, newCards: 0, next24h: 0, byDeck: {} },
    reviewsError: false,
    path: null,
    resume: null,
    reviewHref: "/japanese/flashcards",
  });

  test("says all caught up when nothing is due", () => {
    assert.equal(orderToday(facts(0))[0]?.kind, "caughtUp");
  });

  test("leads with the reviews when some are due", () => {
    assert.equal(orderToday(facts(25))[0]?.kind, "reviews");
  });
});

describe("returning to the app refreshes stale counts", () => {
  const b64url = (s: string) => Buffer.from(s).toString("base64url");
  const ID_TOKEN = `${b64url('{"alg":"RS256","typ":"JWT"}')}.${b64url('{"sub":"u"}')}.sig`;
  const saved = { fetch: globalThis.fetch, adapter: axios.defaults.adapter, now: Date.now, localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage") };
  let body: SrsDueData = BASE;
  let requests = 0;
  let now = 1_800_000_000_000;

  before(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });
    globalThis.fetch = (async () => new Response(JSON.stringify({ idToken: ID_TOKEN, accessToken: "" }), { status: 200 })) as typeof fetch;
    axios.defaults.adapter = async (config) => {
      requests += 1;
      return { data: body, status: 200, statusText: "OK", headers: {}, config, request: {} };
    };
    Date.now = () => now;
  });

  after(() => {
    globalThis.fetch = saved.fetch;
    axios.defaults.adapter = saved.adapter;
    Date.now = saved.now;
    if (saved.localStorage) Object.defineProperty(globalThis, "localStorage", saved.localStorage);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  test("a quick tab switch does not refetch; coming back later does", async () => {
    await refreshSrsDue();
    const afterOpen = requests;

    now += 30_000;
    await refreshIfStale();
    assert.equal(requests, afterOpen, "refetched counts only 30 s old");

    // Hours later more cards have come due; the badge must show them.
    body = { ...BASE, due: 70 };
    now += 3 * 60 * 60 * 1000;
    await refreshIfStale();
    assert.equal(requests, afterOpen + 1);

    const { useSrsDue } = await import("@/hooks/useSrsDue");
    function Probe() {
      return createElement("i", null, String(reviewDebt(useSrsDue().data).total));
    }
    // The server knows no counts. The browser's first render must match its HTML
    // although a count is already loaded, or React throws the page away (#418).
    const html = renderToString(createElement(Probe));
    assert.equal(html, "<i>0</i>");

    const { window } = new JSDOM(`<!doctype html><div id="root">${html}</div>`);
    const g = globalThis as Record<string, unknown>;
    const names = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"];
    const had = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
    Object.assign(g, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
    try {
      const { hydrateRoot } = await import("react-dom/client");
      const host = window.document.getElementById("root")!;
      const mismatches: unknown[] = [];
      const root = await act(async () =>
        hydrateRoot(host, createElement(Probe), { onRecoverableError: (e) => mismatches.push(e) }),
      );
      assert.deepEqual(mismatches, []);
      assert.equal(host.textContent, "70", "the count must appear right after hydration");
      await act(async () => root.unmount());
    } finally {
      names.forEach((n, i) => (had[i] ? Object.defineProperty(globalThis, n, had[i]) : delete g[n]));
      window.close();
    }
  });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { dashboardHref, decodeHash, resolveDashboardUrl, resolveTabParam, type DashboardTab } from "./tabs";

// The alias table of the spec, row by row: incoming ?tab= -> tab, URL afterwards, hash target.
const ALIAS_TABLE: [string | null, DashboardTab, string, string | null][] = [
  [null, "today", "/user-dashboard", null],
  ["today", "today", "/user-dashboard", null],
  ["overview", "today", "/user-dashboard", null],
  ["something-else", "today", "/user-dashboard", null],
  ["progress", "progress", "/user-dashboard?tab=progress", null],
  ["insights", "progress", "/user-dashboard?tab=progress", null],
  ["worlds", "today", "/user-dashboard", null],
  ["words", "words", "/user-dashboard?tab=words", null],
  ["knowledge", "words", "/user-dashboard?tab=words", null],
  ["plan", "plan", "/user-dashboard?tab=plan", null],
  ["membership", "plan", "/user-dashboard?tab=plan", null],
  ["billing", "plan", "/user-dashboard?tab=plan#usage", "usage"],
  ["patreon", "plan", "/user-dashboard?tab=plan", null],
  ["usage", "plan", "/user-dashboard?tab=plan#usage", "usage"],
  ["account", "account", "/user-dashboard?tab=account", null],
];

test("every ?tab= value lands on its tab with its canonical URL and hash", () => {
  for (const [value, tab, url, anchor] of ALIAS_TABLE) {
    const search = value === null ? "" : `?tab=${value}`;
    const got = resolveDashboardUrl(search, "");
    assert.equal(got.tab, tab, `${value}: tab`);
    assert.equal(got.url, url, `${value}: url`);
    assert.equal(got.anchor, anchor, `${value}: anchor`);
  }
});

test("only non-canonical URLs are replaced", () => {
  const canonical = ["", "?tab=progress", "?tab=words", "?tab=plan", "?tab=account"];
  for (const search of canonical) assert.equal(resolveDashboardUrl(search, "").changed, false, search);
  const legacy = ["?tab=today", "?tab=overview", "?tab=insights", "?tab=membership", "?tab=billing", "?tab=patreon", "?tab=usage", "?tab=worlds", "?tab=nope", "?tab="];
  for (const search of legacy) assert.equal(resolveDashboardUrl(search, "").changed, true, search);
  // a canonical URL with a hash stays as it is
  assert.equal(resolveDashboardUrl("?tab=plan", "#billing").changed, false);
});

test("other query params survive, in place", () => {
  const legacy = resolveDashboardUrl("?tab=billing&session_id=x", "");
  assert.equal(legacy.url, "/user-dashboard?tab=plan&session_id=x#usage");
  assert.equal(legacy.anchor, "usage");
  assert.equal(resolveDashboardUrl("?checkout=cancelled&tab=membership", "").url, "/user-dashboard?checkout=cancelled&tab=plan");
  assert.equal(resolveDashboardUrl("?utm_source=mail&tab=insights&x=1", "").url, "/user-dashboard?utm_source=mail&tab=progress&x=1");
});

test("Today removes the param and keeps the rest", () => {
  assert.equal(resolveDashboardUrl("?tab=today&foo=1", "").url, "/user-dashboard?foo=1");
  assert.equal(resolveDashboardUrl("?foo=1&tab=overview", "").url, "/user-dashboard?foo=1");
  assert.equal(resolveDashboardUrl("?foo=1", "").changed, false);
});

test("a hash passes through, and an explicit hash beats the one a legacy value implies", () => {
  const vacation = resolveDashboardUrl("?tab=account", "#vacation");
  assert.deepEqual(vacation, { tab: "account", anchor: "vacation", url: "/user-dashboard?tab=account#vacation", changed: false });
  assert.equal(resolveDashboardUrl("?tab=progress", "#tool-decks").anchor, "tool-decks");
  const explicit = resolveDashboardUrl("?tab=billing", "#usage");
  assert.equal(explicit.url, "/user-dashboard?tab=plan#usage");
  assert.equal(explicit.anchor, "usage");
  assert.equal(explicit.changed, true);
  // Today keeps a hash too
  assert.equal(resolveDashboardUrl("?tab=overview", "#discover").url, "/user-dashboard#discover");
});

test("values are matched loosely; duplicates collapse to one", () => {
  assert.equal(resolveTabParam("Account").tab, "account");
  assert.equal(resolveTabParam(" PLAN ").tab, "plan");
  assert.equal(resolveTabParam("constructor").tab, "today");
  assert.equal(resolveTabParam("__proto__").tab, "today");
  const dup = resolveDashboardUrl("?tab=plan&tab=account", "");
  assert.equal(dup.tab, "plan");
  assert.equal(dup.url, "/user-dashboard?tab=plan");
  assert.equal(dup.changed, true);
  const upper = resolveDashboardUrl("?tab=Account", "");
  assert.equal(upper.url, "/user-dashboard?tab=account");
  assert.equal(upper.changed, true);
});

test("tab clicks and links write ?tab=<id>, Today drops it", () => {
  assert.equal(dashboardHref("today"), "/user-dashboard");
  assert.equal(dashboardHref("progress"), "/user-dashboard?tab=progress");
  assert.equal(dashboardHref("progress", "habit"), "/user-dashboard?tab=progress#habit");
  assert.equal(dashboardHref("account", "vacation"), "/user-dashboard?tab=account#vacation");
  assert.equal(dashboardHref("plan", "usage"), "/user-dashboard?tab=plan#usage");
  assert.equal(dashboardHref("today", null, "?tab=plan&utm=x"), "/user-dashboard?utm=x");
  assert.equal(dashboardHref("account", null, "?utm=x&tab=plan"), "/user-dashboard?utm=x&tab=account");
  // every href resolves back to its own tab without a replace
  for (const tab of ["today", "progress", "words", "plan", "account"] as const) {
    const href = dashboardHref(tab);
    const [, query = ""] = href.split("?");
    const back = resolveDashboardUrl(query, "");
    assert.equal(back.tab, tab);
    assert.equal(back.changed, false);
  }
});

test("hashes decode safely", () => {
  assert.equal(decodeHash("#vacation"), "vacation");
  assert.equal(decodeHash("#"), "");
  assert.equal(decodeHash(""), "");
  assert.equal(decodeHash(null), "");
  assert.equal(decodeHash("#tool-decks"), "tool-decks");
  assert.equal(decodeHash("#a%20b"), "a b");
  assert.equal(decodeHash("#%E0%A4%A"), "%E0%A4%A");
});

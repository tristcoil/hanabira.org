// Run with --experimental-test-module-mocks (npm run test:dashboard passes it).
import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { JSDOM, VirtualConsole } from "jsdom";

// jsdom does not load other pages: a full navigation surfaces as a "Not implemented: navigation" error, recorded here.
const navigations: string[] = [];
const virtualConsole = new VirtualConsole();
virtualConsole.sendTo(console, { omitJSDOMErrors: true });
virtualConsole.on("jsdomError", (error: Error) => {
  if (/Not implemented: navigation/.test(error.message)) navigations.push(error.message);
  else console.error(error);
});
const jsdom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://dashboard.test/user-dashboard", virtualConsole });
const g = globalThis as Record<string, unknown>;
for (const key of ["window", "document", "navigator", "HTMLElement", "HTMLAnchorElement", "Element", "Node"]) {
  g[key] = key === "window" ? jsdom.window : (jsdom.window as unknown as Record<string, unknown>)[key];
}
g.IS_REACT_ACT_ENVIRONMENT = true;

// next/navigation reads the live jsdom URL; the router records what the hook asks for.
const replaced: string[] = [];
mock.module("next/navigation", {
  namedExports: {
    useSearchParams: () => new URLSearchParams(jsdom.window.location.search),
    usePathname: () => jsdom.window.location.pathname,
    useRouter: () => router,
  },
});
const router = {
  replace: (url: string) => {
    replaced.push(url);
    jsdom.window.history.replaceState(null, "", url);
  },
};

after(() => jsdom.window.close());

async function mount(url: string) {
  jsdom.window.history.replaceState(null, "", url);
  replaced.length = 0;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useDashboardTab, goToDashboard } = await import("./useDashboardTab");
  const seen: ReturnType<typeof useDashboardTab>[] = [];
  function Probe() {
    const state = useDashboardTab();
    seen.push(state);
    return null;
  }
  const host = jsdom.window.document.createElement("div");
  jsdom.window.document.body.appendChild(host);
  const root = createRoot(host);
  // the mocked hooks read the URL on render, so every URL change is followed by a re-render
  const render = () => React.act(async () => root.render(React.createElement(Probe)));
  await render();
  await render();
  return { React, root, seen, render, last: () => seen[seen.length - 1], goToDashboard };
}

test("a legacy link opens its tab at once and is replaced once by the canonical URL", async () => {
  const { root, React, last, render } = await mount("/user-dashboard?tab=billing&session_id=x");
  assert.equal(last().tab, "plan");
  assert.deepEqual(replaced, ["/user-dashboard?tab=plan&session_id=x#usage"]);
  await render();
  assert.equal(last().anchor, "usage");
  assert.equal(last().returnTo, "/user-dashboard?tab=plan&session_id=x#usage");
  assert.equal(replaced.length, 1, "no second replace once the URL is canonical");
  await React.act(async () => root.unmount());
});

test("a canonical URL is left alone and its hash becomes the anchor", async () => {
  const { root, React, last } = await mount("/user-dashboard?tab=account#vacation");
  assert.equal(last().tab, "account");
  assert.equal(last().anchor, "vacation");
  assert.deepEqual(replaced, []);
  await React.act(async () => root.unmount());
});

test("tab clicks push ?tab=<id> (Today drops it), keep other params, and drop the hash", async () => {
  const { root, React, last, render } = await mount("/user-dashboard?utm=mail#discover");
  assert.equal(last().tab, "today");
  const pushes: string[] = [];
  const original = jsdom.window.history.pushState.bind(jsdom.window.history);
  jsdom.window.history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
    pushes.push(String(url));
    original(data, unused, url);
  };
  await React.act(async () => last().selectTab("account"));
  await render();
  assert.deepEqual(pushes, ["/user-dashboard?utm=mail&tab=account"]);
  assert.equal(last().tab, "account");
  assert.equal(last().anchor, null);
  await React.act(async () => last().selectTab("account"));
  assert.equal(pushes.length, 1, "the active tab is not pushed again");
  await React.act(async () => last().selectTab("today"));
  await render();
  assert.equal(pushes[1], "/user-dashboard?utm=mail");
  assert.equal(last().tab, "today");
  jsdom.window.history.pushState = original;
  await React.act(async () => root.unmount());
});

test("the same hash asked for again (a link or goToDashboard) bumps the nonce so it is revealed again", async () => {
  const { root, React, last, render, goToDashboard } = await mount("/user-dashboard?tab=plan#usage-history");
  const first = last().anchorNonce;
  const link = jsdom.window.document.createElement("a");
  link.href = "/user-dashboard?tab=plan#usage-history";
  link.addEventListener("click", (e) => e.preventDefault()); // as next/link does
  jsdom.window.document.body.appendChild(link);
  await React.act(async () => link.click());
  assert.equal(last().anchor, "usage-history");
  assert.ok(last().anchorNonce > first);
  const second = last().anchorNonce;
  await React.act(async () => goToDashboard("/user-dashboard?tab=plan#usage"));
  await render();
  assert.equal(last().anchor, "usage");
  assert.ok(last().anchorNonce > second);
  // a link to another tab is left to the navigation itself
  const other = jsdom.window.document.createElement("a");
  other.href = "/user-dashboard?tab=account#vacation";
  other.addEventListener("click", (e) => e.preventDefault());
  jsdom.window.document.body.appendChild(other);
  const before = last().anchorNonce;
  await React.act(async () => other.click());
  assert.equal(last().anchorNonce, before);
  await React.act(async () => root.unmount());
});

test("goToDashboard from another page navigates: it never pushes the dashboard URL onto that page's entry", async () => {
  // a toast's "See it" (the ToastProvider is in the root layout) clicked after the learner left the dashboard
  const { goToDashboard } = await import("./useDashboardTab");
  jsdom.window.history.replaceState(null, "", "/reading?level=n4");
  const pushes: string[] = [];
  const original = jsdom.window.history.pushState.bind(jsdom.window.history);
  jsdom.window.history.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
    pushes.push(String(url));
    original(data, unused, url);
  };
  try {
    const routed: string[] = [];
    goToDashboard("/user-dashboard?tab=progress#achievements", { push: (href) => routed.push(href) });
    assert.deepEqual(routed, ["/user-dashboard?tab=progress#achievements"], "through the app router when one is given");

    navigations.length = 0;
    goToDashboard("/user-dashboard?tab=progress#achievements");
    assert.equal(navigations.length, 1, "else a full page load");

    assert.deepEqual(pushes, [], "history.pushState is never used from another page");
    assert.equal(jsdom.window.location.pathname, "/reading");
  } finally {
    jsdom.window.history.pushState = original;
  }
});

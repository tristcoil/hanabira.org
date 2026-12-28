import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";

// One DOM for the file: react-dom reads the globals once, when it is first imported.
let dom: ReturnType<typeof loadDom> | null = null;
async function loadDom() {
  const jsdom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "https://dashboard.test/user-dashboard?tab=plan",
    pretendToBeVisual: true,
  });
  const g = globalThis as Record<string, unknown>;
  const w = jsdom.window as unknown as Record<string, unknown>;
  for (const key of ["window", "document", "navigator", "HTMLElement", "Node", "MutationObserver", "requestAnimationFrame", "cancelAnimationFrame", "localStorage"]) {
    g[key] = key === "window" ? jsdom.window : w[key];
  }
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const scrolled: string[] = [];
  (jsdom.window.HTMLElement.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = function (this: HTMLElement) {
    scrolled.push(this.id);
  };
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { default: Disclosure, openDisclosure } = await import("../shared/Disclosure");
  const { DashboardSessionProvider } = await import("../shared/session");
  const { revealHashTarget } = await import("./useHashTarget");
  return { React, createRoot, Disclosure, DashboardSessionProvider, openDisclosure, revealHashTarget, document: jsdom.window.document, window: jsdom.window, scrolled };
}
const setupDom = () => (dom ??= loadDom());
after(async () => (await dom)?.window.close());

const frames = (n = 3) => new Promise((resolve) => setTimeout(resolve, 20 * n));

/** Polls until `check` passes (up to `ms`): jsdom's animation frames run on real time, slow on a loaded machine. */
async function waitFor(check: () => boolean, ms = 3000) {
  const start = Date.now();
  while (!check() && Date.now() - start < ms) await new Promise((resolve) => setTimeout(resolve, 10));
}

test("a fold that mounts after the link arrived opens, and the form inside gets focus", async () => {
  const { React, createRoot, Disclosure, revealHashTarget, document, scrolled } = await setupDom();
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);

  // ?tab=plan#usage-history: the reveal starts before the Plan tab has rendered its folds
  const stop = revealHashTarget("usage-history");
  await React.act(async () =>
    root.render(
      React.createElement(Disclosure, {
        id: "usage-history",
        anchors: ["redeem"],
        title: "Already a patron or have a code?",
        remember: false,
        children: React.createElement("input", { id: "usage-days", "data-hash-focus": "" }),
      }),
    ),
  );
  await React.act(async () => {
    await waitFor(() => document.activeElement?.id === "usage-days" && scrolled.includes("usage-history"));
  });
  assert.equal(document.querySelector("#usage-history button")!.getAttribute("aria-expanded"), "true");
  assert.ok(scrolled.includes("usage-history"));
  assert.equal(document.activeElement?.id, "usage-days");
  stop();
  await React.act(async () => root.unmount());
});

test("an anchor inside a mounted fold opens it; a toggle closes it again", async () => {
  const { React, createRoot, Disclosure, openDisclosure, document } = await setupDom();
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await React.act(async () =>
    root.render(
      React.createElement(Disclosure, {
        id: "already-paid",
        anchors: ["redeem"],
        title: "Codes",
        remember: false,
        children: React.createElement("p", { id: "redeem" }, "code form"),
      }),
    ),
  );
  const button = document.querySelector("#already-paid button") as HTMLButtonElement;
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(document.getElementById("redeem"), null, "the body is not mounted while closed");
  await React.act(async () => {
    assert.equal(openDisclosure("redeem"), true);
  });
  assert.equal(button.getAttribute("aria-expanded"), "true");
  assert.ok(document.getElementById("redeem"));
  await React.act(async () => button.click());
  assert.equal(button.getAttribute("aria-expanded"), "false");
  await React.act(async () => root.unmount());
});

test("the learner scrolling first stops the reveal: no jump, no surprise fold", async () => {
  const { React, createRoot, Disclosure, revealHashTarget, document, window, scrolled } = await setupDom();
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const before = scrolled.length;
  revealHashTarget("trouble");
  window.dispatchEvent(new window.Event("wheel"));
  await React.act(async () =>
    root.render(React.createElement(Disclosure, { id: "trouble", title: "Having trouble?", remember: false, children: "body" })),
  );
  await React.act(async () => {
    await frames();
  });
  assert.equal(scrolled.length, before);
  assert.equal(document.querySelector("#trouble button")!.getAttribute("aria-expanded"), "false");
  await React.act(async () => root.unmount());
});

test("a fold remembers the learner's choice per account; a link-opened fold is not remembered", async () => {
  const { React, createRoot, Disclosure, DashboardSessionProvider, openDisclosure, document, window } = await setupDom();
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const render = (sub: string) =>
    React.act(async () =>
      root.render(
        React.createElement(
          DashboardSessionProvider,
          { value: { sub, idToken: "t" } },
          React.createElement(Disclosure, { id: "journal", title: "Learning journal", children: "answers" }),
        ),
      ),
    );
  const expanded = () => document.querySelector("#journal button")!.getAttribute("aria-expanded");

  await render("user|anna");
  assert.equal(expanded(), "false");
  await React.act(async () => (document.querySelector("#journal button") as HTMLButtonElement).click());
  assert.equal(expanded(), "true");
  assert.deepEqual(JSON.parse(window.localStorage.getItem("hanabira-dashboard-open")!), { owner: "user|anna", value: { journal: true } });

  // the next learner on this browser starts from the default
  await React.act(async () => root.unmount());
  const root2 = createRoot(host);
  await React.act(async () =>
    root2.render(
      React.createElement(
        DashboardSessionProvider,
        { value: { sub: "user|ben", idToken: "t" } },
        React.createElement(Disclosure, { id: "journal", title: "Learning journal", children: "answers" }),
      ),
    ),
  );
  assert.equal(expanded(), "false");

  // opened through a link: shown now, but nothing is written for ben
  await React.act(async () => {
    openDisclosure("journal");
  });
  assert.equal(expanded(), "true");
  assert.equal(JSON.parse(window.localStorage.getItem("hanabira-dashboard-open")!).owner, "user|anna");
  await React.act(async () => root2.unmount());
});

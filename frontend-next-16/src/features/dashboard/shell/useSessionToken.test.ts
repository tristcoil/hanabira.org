import assert from "node:assert/strict";
import { after, test } from "node:test";
import { JSDOM } from "jsdom";

const jsdom = new JSDOM("<!doctype html><html><body></body></html>", { url: "https://dashboard.test/user-dashboard" });
const g = globalThis as Record<string, unknown>;
for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node"]) {
  g[key] = key === "window" ? jsdom.window : (jsdom.window as unknown as Record<string, unknown>)[key];
}
g.IS_REACT_ACT_ENVIRONMENT = true;

// /api/token as the server answers it: the account whose session cookie this browser holds right now.
const server = { account: "user|anna" as string | null, exp: 9999999999, offline: false, calls: 0 };
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const jwtFor = (sub: string, exp: number) => `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ sub, exp })}.sig`;
const subjectOf = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub as string;

g.fetch = async (input: unknown) => {
  assert.equal(String(input), "/api/token");
  server.calls += 1;
  if (server.offline) throw new TypeError("Failed to fetch");
  if (!server.account) return new Response(JSON.stringify({ error: "Not logged in or no token" }), { status: 401 });
  const jwt = jwtFor(server.account, server.exp);
  return new Response(JSON.stringify({ idToken: jwt, accessToken: jwt }), { status: 200 });
};

after(() => jsdom.window.close());

type Seen = { sub: string; state: import("./useSessionToken").SessionState };

async function mount(sub: string) {
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useSessionToken } = await import("./useSessionToken");
  const seen: Seen[] = [];
  let retry = () => {};
  function Probe({ sub: current }: { sub: string }) {
    const result = useSessionToken(current);
    seen.push({ sub: current, state: result.state });
    retry = result.retry;
    return null;
  }
  const root = createRoot(jsdom.window.document.createElement("div"));
  const render = (next: string) => React.act(async () => root.render(React.createElement(Probe, { sub: next })));
  await render(sub);
  const last = () => seen[seen.length - 1].state;
  /** Lets effects, fetches and timers run (inside act) until `check` passes. */
  const settle = async (check: () => boolean, ms = 3000) => {
    const start = Date.now();
    while (!check() && Date.now() - start < ms) {
      await React.act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    }
    assert.ok(check(), `settled; last state ${JSON.stringify(last())}`);
  };
  return { seen, last, render, settle, retry: () => React.act(async () => retry()), unmount: () => React.act(async () => root.unmount()) };
}

async function resetServer(account: string | null, exp = 9999999999) {
  const { invalidateTokenCache } = await import("@/utils/api");
  invalidateTokenCache();
  Object.assign(server, { account, exp, offline: false, calls: 0 });
}

test("another tab switching accounts: the token cached for the first account never reaches the second", async () => {
  await resetServer("user|anna");
  const view = await mount("user|anna");
  await view.settle(() => view.last().status === "ready");
  const first = view.last();
  assert.ok(first.status === "ready" && first.session.sub === "user|anna" && subjectOf(first.session.idToken) === "user|anna");

  // Another tab signs anna out and ben in; anna's token is still in the 5-minute token cache.
  server.account = "user|ben";
  await view.render("user|ben"); // useUser re-read /auth/profile on focus
  await view.settle(() => {
    const state = view.last();
    return state.status === "ready" && state.session.sub === "user|ben";
  });
  for (const { sub, state } of view.seen) {
    if (state.status !== "ready") continue;
    assert.equal(state.session.sub, sub, "a session is only ever for the account on screen");
    assert.equal(subjectOf(state.session.idToken), sub, "and carries that account's token");
  }
  await view.unmount();
});

test("a profile that disagrees with the session cookie asks to sign in again: Retry cannot fix it", async () => {
  await resetServer("user|anna");
  const view = await mount("user|ben");
  await view.settle(() => view.last().status === "expired");
  await view.unmount();
});

test("a refused token is an expired session; a network failure says so and Retry recovers", async () => {
  await resetServer(null);
  const signedOut = await mount("user|anna");
  await signedOut.settle(() => signedOut.last().status === "expired");
  await signedOut.unmount();

  await resetServer("user|anna");
  server.offline = true;
  const view = await mount("user|anna");
  await view.settle(() => view.last().status === "unreachable");
  server.offline = false;
  await view.retry();
  await view.settle(() => view.last().status === "ready");
  await view.unmount();
});

test("at the token's exp a renewed token keeps the panels mounted; no token left means the session expired", async () => {
  await resetServer("user|anna", Date.now() / 1000 + 0.3);
  const view = await mount("user|anna");
  await view.settle(() => view.last().status === "ready");
  const first = view.last();
  assert.ok(first.status === "ready");

  server.exp = 9999999999; // the server renewed the session
  await view.settle(() => {
    const state = view.last();
    return state.status === "ready" && state.session.idToken !== first.session.idToken;
  });
  const sinceReady = view.seen.slice(view.seen.findIndex((s) => s.state === first));
  assert.ok(sinceReady.every((s) => s.state.status === "ready"), "no loading state: the panels stay mounted");
  await view.unmount();

  await resetServer("user|anna", Date.now() / 1000 + 0.3);
  const expiring = await mount("user|anna");
  await expiring.settle(() => expiring.last().status === "ready");
  server.account = null; // /api/token answers 401 once the ID token is stale
  await expiring.settle(() => expiring.last().status === "expired");
  await expiring.unmount();
});

test("a token already past its exp starts no timer, so nothing refetches in a loop", async () => {
  await resetServer("user|anna", 1000);
  const view = await mount("user|anna");
  await view.settle(() => view.last().status === "ready");
  const calls = server.calls;
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(server.calls, calls);
  await view.unmount();
});

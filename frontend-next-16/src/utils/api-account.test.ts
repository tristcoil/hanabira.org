import assert from "node:assert/strict";
import { test } from "node:test";
import axios from "axios";
import { fetchTokenForPrincipal, invalidateTokenCache, makeAuthenticatedRequest } from "./api";

test("identical authenticated requests deduplicate within one credential, never across accounts", async () => {
  const original = axios.defaults.adapter;
  const pending: (() => void)[] = [];
  const owners: string[] = [];
  axios.defaults.adapter = config => new Promise(resolve => {
    const owner = String(config.headers.Authorization);
    owners.push(owner);
    pending.push(() => resolve({ data: { owner }, status: 200, statusText: "OK", headers: {}, config }));
  });
  try {
    const a = makeAuthenticatedRequest("GET", "/f-api/v1/quiz-progress?quizId=test", "account-a");
    const same = makeAuthenticatedRequest("GET", "/f-api/v1/quiz-progress?quizId=test", "account-a");
    const b = makeAuthenticatedRequest("GET", "/f-api/v1/quiz-progress?quizId=test", "account-b");
    assert.deepEqual(owners, ["Bearer account-a", "Bearer account-b"]);
    pending.forEach(resolve => resolve());
    assert.deepEqual(await a, await same);
    assert.equal((await b).owner, "Bearer account-b");
  } finally {
    axios.defaults.adapter = original;
  }
});

test("a cached credential for A is refreshed before requesting B's progress", async () => {
  const original = globalThis.fetch;
  const token = (sub: string) => `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.test`;
  let owner = "A", calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response(JSON.stringify({ idToken: token(owner), accessToken: "" }), { status: 200 });
  };
  invalidateTokenCache();
  try {
    assert.equal(await fetchTokenForPrincipal("A"), token("A"));
    owner = "B";
    assert.equal(await fetchTokenForPrincipal("B"), token("B"));
    assert.equal(calls, 2);
    await assert.rejects(fetchTokenForPrincipal("C"));
  } finally {
    invalidateTokenCache();
    globalThis.fetch = original;
  }
});

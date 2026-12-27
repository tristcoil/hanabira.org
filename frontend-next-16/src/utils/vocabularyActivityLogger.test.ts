/**
 * Flush-loop invariants for the vocabulary activity logger.
 *
 * These are the failure modes that stop a learner's counters updating while
 * they are still studying - the whole pipeline is fire-and-forget, so nothing
 * downstream can notice that it went quiet.
 *
 * Run: npm run test:activity-logger
 */
import test, { afterEach, before, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";

// --- test doubles for the module's two browser dependencies ----------------

let requests: { activities: unknown[] }[] = [];
let respond: (body: unknown) => Promise<unknown> = async () => ({ success: true });

mock.module("@/utils/api", {
  namedExports: {
    makeAuthenticatedRequest: async (
      _m: string,
      _e: string,
      _t: string,
      data: { activities: unknown[] }
    ) => {
      requests.push(data);
      return respond(data);
    },
    getTokens: async (set: (t: unknown) => void) =>
      set({ idToken: token, accessToken: "" }),
    pickBestToken: () => token,
  },
});

// Mutable so a test can simulate the token going away mid-session (the
// session expiry, a refresh in flight, offline).
let token = "id-token";

const store = new Map<string, string>();
const localStorageStub = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
(globalThis as Record<string, unknown>).window = globalThis;
(globalThis as Record<string, unknown>).localStorage = localStorageStub;
(globalThis as Record<string, unknown>).addEventListener = () => {};

let Logger: new () => {
  logCardFlip(w: string, l: string, s?: string | object): void;
  flush(opts?: { force?: boolean }): Promise<boolean>;
  getQueueSize(): number;
  destroy(): void;
};

// Every logger starts a 30s flush interval; leaving them running keeps the
// test process alive forever.
const live: InstanceType<typeof Logger>[] = [];
const newLogger = () => {
  const l = new Logger();
  live.push(l);
  return l;
};

before(async () => {
  Logger = (await import("./vocabularyActivityLogger")).default as typeof Logger;
});

const flips = (logger: InstanceType<typeof Logger>, n: number) => {
  for (let i = 0; i < n; i++) logger.logCardFlip(`w${i}`, "JLPT_N5", "quick_vocab");
};

const rateLimited = async () => {
  const err = new Error("Request failed with status 429") as Error & { statusCode: number };
  err.statusCode = 429;
  throw err;
};

describe("flush", () => {
  beforeEach(() => {
    store.clear();
    requests = [];
    token = "id-token";
    respond = async () => ({ success: true });
  });

  afterEach(() => {
    while (live.length) live.pop()!.destroy();
  });

  test("a returning tab whose session expired keeps the whole backlog", async () => {
    // Must stay the FIRST test in the file: the module caches its bearer for
    // ten minutes per process, and this is the case where there is none - a
    // tab opened against an expired session, on a browser that has
    // flushed successfully before (lastFlush > 0). Those flips used to be
    // trimmed to the newest 50 and silently lost.
    store.set(
      "vocabularyActivityQueue",
      JSON.stringify({ activities: [], lastFlush: 1 })
    );
    token = "";
    const logger = newLogger();
    flips(logger, 60); // past the queue-full threshold, so a flush is attempted
    assert.equal(await logger.flush(), false);
    assert.equal(requests.length, 0, "nothing can be sent without a token");
    assert.equal(logger.getQueueSize(), 60, "the backlog survives intact");
  });

  test("sends what was queued and clears it", async () => {
    const logger = newLogger();
    flips(logger, 3);
    assert.equal(await logger.flush(), true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].activities.length, 3);
    assert.equal(logger.getQueueSize(), 0);
  });

  test("keeps the batch when the server refuses it - nothing is lost", async () => {
    const logger = newLogger();
    flips(logger, 3);
    respond = rateLimited;
    assert.equal(await logger.flush(), false);
    assert.equal(logger.getQueueSize(), 3);
  });

  test("backs off after a 429 instead of re-posting on every flip", async () => {
    // The queue-full trigger fires on each added activity, so without a
    // back-off one rate-limited session sends a doomed request per card -
    // which is what kept the endpoint rate-limited.
    const logger = newLogger();
    respond = rateLimited;
    flips(logger, 60); // past the queue-full threshold
    await logger.flush();
    const afterFirstFailure = requests.length;
    flips(logger, 60);
    assert.equal(requests.length, afterFirstFailure, "no further attempts while backing off");
    assert.equal(await logger.flush(), false);
    assert.equal(requests.length, afterFirstFailure);
  });

  test("a request that never settles does not silence the logger", async () => {
    // No timeout meant `flushing` stayed true forever and every later flush
    // returned early - the tab kept queueing and never sent again.
    const logger = newLogger();
    flips(logger, 2);
    respond = () => new Promise(() => {}); // never resolves
    const t0 = Date.now();
    // Real time: the point is that the flush settles on its own timeout
    // rather than hanging until the tab is closed.
    assert.equal(await logger.flush(), false, "flush gave up rather than hanging");
    assert.ok(Date.now() - t0 < 60000);
    assert.equal(logger.getQueueSize(), 2, "batch retained for the next attempt");
  });

  test("a second tab's tick does not double the request rate", async () => {
    // The 30s timer is per-tab; the cadence has to be a property of the queue
    // or three open tabs make three times the requests for the same flips.
    const logger = newLogger();
    flips(logger, 3);
    assert.equal(await logger.flush(), true);
    flips(logger, 3);
    assert.equal(await logger.flush(), false, "held by the shared cadence gap");
    assert.equal(requests.length, 1);
    assert.equal(logger.getQueueSize(), 3, "still queued, nothing dropped");
  });

  test("the unload flush ignores the cadence gap - there is no next tick", async () => {
    const logger = newLogger();
    flips(logger, 3);
    await logger.flush();
    flips(logger, 2);
    assert.equal(await logger.flush({ force: true }), true);
    assert.equal(requests.length, 2);
    assert.equal(logger.getQueueSize(), 0);
  });

  test("an intensive session stays far inside the server's hourly allowance", async () => {
    // 2000 flips in an hour - a real intensive quick_vocab session. The point
    // is that the REQUEST rate is set by the flush cadence, not the flip rate,
    // so this must cost ~120 posts and not ~2000.
    const clock = { now: Date.now() };
    const realNow = Date.now;
    Date.now = () => clock.now;
    try {
      const logger = newLogger();
      const FLIPS = 2000;
      const gapMs = 3_600_000 / FLIPS; // one flip every 1.8s
      let nextTick = 30_000;
      for (let i = 0; i < FLIPS; i++) {
        clock.now += gapMs;
        logger.logCardFlip(`w${i}`, "JLPT_N5", "quick_vocab");
        if (i * gapMs >= nextTick) {
          await logger.flush(); // what the 30s interval does
          nextTick += 30_000;
        }
      }
      await logger.flush({ force: true });

      // Measured: exactly 120 requests, largest batch 18 events.
      assert.ok(
        requests.length <= 130,
        `expected ~120 requests for an hour of flipping, got ${requests.length}`
      );
      const sent = requests.reduce((n, r) => n + r.activities.length, 0);
      assert.equal(sent + logger.getQueueSize(), FLIPS, "every flip accounted for");
      assert.equal(logger.getQueueSize(), 0, "and all of them delivered");
    } finally {
      Date.now = realNow;
    }
  });

  test("a large backlog goes out in bounded chunks", async () => {
    // A backlog like this builds up while the server is unreachable. Sending
    // it as one payload risks a request too big to ever be accepted.
    store.set(
      "vocabularyActivityQueue",
      JSON.stringify({
        activities: Array.from({ length: 450 }, (_, i) => ({
          type: "card_flip",
          word: `w${i}`,
          jlptLevel: "JLPT_N5",
          timestamp: new Date().toISOString(),
        })),
        lastFlush: 0,
      })
    );
    const logger = newLogger();
    assert.equal(await logger.flush(), true);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].activities.length, 200);
    assert.equal(logger.getQueueSize(), 250, "the rest goes with the next flush");
  });
});

describe("event tags (lang, subject, source)", () => {
  beforeEach(() => {
    store.clear();
    requests = [];
    token = "id-token";
    respond = async () => ({ success: true });
  });

  afterEach(() => {
    while (live.length) live.pop()!.destroy();
  });

  type Tagged = InstanceType<typeof Logger> & {
    logQuizCorrect(w: string, l?: string, m?: "production", o?: object): void;
    logQuizWrong(w: string, l?: string, m?: "production", c?: string, o?: object): void;
    logLookup(w: string, l?: string | object, o?: object): void;
    logMarkedKnown(w: string, l: string, o?: object): void;
    logGrammarPractice(t: string, ok: boolean, o?: object): void;
  };

  const sent = async (logger: Tagged) => {
    assert.equal(await logger.flush({ force: true }), true);
    return requests[0].activities.map((a) => {
      const { timestamp: _t, ...rest } = a as Record<string, unknown>;
      return rest;
    });
  };

  test("every log method carries the tags it is given, and nothing when it is not", async () => {
    const logger = newLogger() as Tagged;
    logger.logCardFlip("水", "JLPT_N5", "quick_vocab");
    logger.logCardFlip("学校", "", { lang: "ja", source: "quick_vocab" });
    logger.logQuizCorrect("日", "", "production", { lang: "ja", subject: "kanji", source: "game:kotodama" });
    logger.logQuizWrong("学生", "", undefined, "学校", { lang: "ja" });
    logger.logLookup("食べる", { lang: "ja" });
    logger.logLookup("見る", "JLPT_N5");
    logger.logMarkedKnown("林檎", "", { lang: "ja", subject: "word", source: "lesson" });
    assert.deepEqual(await sent(logger), [
      { type: "card_flip", word: "水", jlptLevel: "JLPT_N5", source: "quick_vocab" },
      { type: "card_flip", word: "学校", jlptLevel: "", lang: "ja", source: "quick_vocab" },
      { type: "quiz_correct", word: "日", jlptLevel: "", mode: "production", lang: "ja", subject: "kanji", source: "game:kotodama" },
      { type: "quiz_wrong", word: "学生", jlptLevel: "", confusedWith: "学校", lang: "ja" },
      { type: "lookup", word: "食べる", jlptLevel: "", lang: "ja" },
      { type: "lookup", word: "見る", jlptLevel: "JLPT_N5" },
      { type: "marked_known", word: "林檎", jlptLevel: "", lang: "ja", source: "lesson" },
    ]);
  });

  test("grammar practice is its own event, keyed by the grammar point title", async () => {
    const logger = newLogger() as Tagged;
    logger.logGrammarPractice("～たら", true, { lang: "ja" });
    logger.logGrammarPractice("", false);
    assert.deepEqual(await sent(logger), [
      { type: "grammar_quiz", word: "～たら", jlptLevel: "", correct: true, lang: "ja" },
    ]);
  });
});

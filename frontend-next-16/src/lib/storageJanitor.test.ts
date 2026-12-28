/**
 * Storage janitor + the flip blob's compact mirror.
 *
 * Run: npm run test:storage
 */
import test, { beforeEach, describe } from "node:test";
import assert from "node:assert/strict";

// A localStorage with a real quota, counted like browsers do (UTF-16 units).
const mem = new Map<string, string>();
let quota = Infinity;
const used = () => [...mem].reduce((n, [k, v]) => n + k.length + v.length, 0);
const ls = {
  get length() {
    return mem.size;
  },
  key: (i: number) => [...mem.keys()][i] ?? null,
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => {
    const next = used() - (mem.has(k) ? k.length + mem.get(k)!.length : 0) + k.length + v.length;
    if (next > quota) {
      const e = new Error("quota") as Error & { name: string };
      e.name = "QuotaExceededError";
      throw e;
    }
    mem.set(k, String(v));
  },
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
};
const g = globalThis as Record<string, unknown>;
g.localStorage = ls;
g.window = { localStorage: ls, addEventListener: () => {}, removeEventListener: () => {} };
g.document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" };

const YT = (id: string) => `https://www.youtube.com/watch?v=${id}`;

describe("pruneVideoCaches", () => {
  beforeEach(() => {
    mem.clear();
    quota = Infinity;
  });

  test("evicts the oldest videos past the size cap and keeps the newest", async () => {
    const { pruneVideoCaches, touchVideoCache } = await import("./storageJanitor");
    for (const id of ["a", "b", "c"]) {
      mem.set(`${YT(id)}_ja`, "x".repeat(1000));
      mem.set(`${YT(id)}_segments`, "x".repeat(1000));
    }
    const realNow = Date.now;
    try {
      let t = 1000;
      Date.now = () => t;
      touchVideoCache(YT("a")); // oldest
      t = 2000;
      touchVideoCache(YT("c"));
      t = 3000;
      touchVideoCache(YT("b")); // newest
    } finally {
      Date.now = realNow;
    }
    // Room for two videos (~2.1K chars each)
    const removed = pruneVideoCaches(4500, 30);
    assert.equal(removed, 2);
    assert.equal(mem.has(`${YT("a")}_ja`), false, "oldest evicted");
    assert.equal(mem.has(`${YT("b")}_ja`), true);
    assert.equal(mem.has(`${YT("c")}_segments`), true);
  });

  test("never touches uploads, whisper transcripts or per-video preferences", async () => {
    const { pruneVideoCaches } = await import("./storageJanitor");
    const keepers = [
      `${YT("old")}_ja_uploaded`,
      `${YT("old")}_whisper`,
      `${YT("old")}_track_ja`,
      `${YT("old")}_subOffset`,
      "transcript-notes-old",
      "vocabularyData",
    ];
    for (const k of keepers) mem.set(k, "x".repeat(5000));
    mem.set(`${YT("old")}_ja`, "x".repeat(5000));
    mem.set(`${YT("old")}_en_ai`, "x");
    mem.set(`${YT("old")}_segments_missing`, "3");
    mem.set(`${YT("new")}_ja`, "x");
    pruneVideoCaches(0, 1); // keep only the single newest video
    for (const k of keepers) assert.equal(mem.has(k), true, `${k} kept`);
    // Untracked videos tie at "oldest"; exactly one of the two survives whole.
    const oldGone = !mem.has(`${YT("old")}_ja`) && !mem.has(`${YT("old")}_en_ai`) && !mem.has(`${YT("old")}_segments_missing`);
    const newGone = !mem.has(`${YT("new")}_ja`);
    assert.ok(oldGone !== newGone, "one video evicted with all its cache keys, the other kept");
  });

  test("a video id containing underscores groups correctly", async () => {
    const { pruneVideoCaches, touchVideoCache } = await import("./storageJanitor");
    mem.set(`${YT("ab_en_xyz")}_en_ai`, "x");
    mem.set(`${YT("ab_en_xyz")}_ja`, "x");
    mem.set(`${YT("zz")}_ja`, "x");
    touchVideoCache(YT("ab_en_xyz"));
    pruneVideoCaches(0, 1);
    assert.equal(mem.has(`${YT("ab_en_xyz")}_en_ai`), true);
    assert.equal(mem.has(`${YT("ab_en_xyz")}_ja`), true);
    assert.equal(mem.has(`${YT("zz")}_ja`), false);
  });
});

describe("adoptLegacySubtitleUploads (self-hosted v0.3.8 upgrade)", () => {
  const subs = (text: string) => JSON.stringify([{ text, duration: 1, offset: 0, lang: "ja" }]);
  beforeEach(() => {
    mem.clear();
    quota = Infinity;
  });

  test("moves v0.3.8 subtitle entries to the uploaded key, once", async () => {
    const { adoptLegacySubtitleUploads, pruneVideoCaches } = await import("./storageJanitor");
    mem.set(`${YT("a")}_ja`, subs("自分の字幕"));
    mem.set(`${YT("a")}_en`, subs("my subs"));
    mem.set(`${YT("b")}_ja`, subs("other"));
    mem.set(`${YT("b")}_ja_uploaded`, subs("newer upload")); // never overwritten
    mem.set(`${YT("c")}_ja`, "not json");
    mem.set("vocabularyData", "{}");
    assert.equal(adoptLegacySubtitleUploads(), 2);
    assert.equal(mem.get(`${YT("a")}_ja_uploaded`), subs("自分の字幕"));
    assert.equal(mem.get(`${YT("a")}_en_uploaded`), subs("my subs"));
    assert.equal(mem.has(`${YT("a")}_ja`), false);
    assert.equal(mem.get(`${YT("b")}_ja_uploaded`), subs("newer upload"));
    assert.equal(mem.get(`${YT("b")}_ja`), subs("other"));
    assert.equal(mem.get(`${YT("c")}_ja`), "not json");
    // Later caches are ordinary caches again.
    mem.set(`${YT("d")}_ja`, subs("fetched"));
    assert.equal(adoptLegacySubtitleUploads(), 0);
    assert.equal(mem.has(`${YT("d")}_ja_uploaded`), false);
    // And the moved uploads survive the harshest prune.
    pruneVideoCaches(0, 0);
    assert.equal(mem.has(`${YT("a")}_ja_uploaded`), true);
  });

  test("an origin this build already used is left alone", async () => {
    const { adoptLegacySubtitleUploads, touchVideoCache } = await import("./storageJanitor");
    mem.set(`${YT("a")}_ja`, subs("fetched"));
    mem.set("hanabiraVideoCacheLru", JSON.stringify({ [YT("a")]: 1 }));
    assert.equal(adoptLegacySubtitleUploads(), 0);
    touchVideoCache(YT("a"));
    assert.equal(mem.has(`${YT("a")}_ja`), true);
    assert.equal(mem.has(`${YT("a")}_ja_uploaded`), false);
  });

  test("the first prune of a v0.3.8 origin keeps its uploads", async () => {
    const { pruneVideoCaches } = await import("./storageJanitor");
    mem.set(`${YT("a")}_ja`, subs("only copy"));
    pruneVideoCaches(0, 0);
    assert.equal(mem.get(`${YT("a")}_ja_uploaded`), subs("only copy"));
  });
});

describe("setItemWithEviction", () => {
  beforeEach(() => {
    mem.clear();
    quota = Infinity;
  });

  test("a full origin frees cached videos and the write lands", async () => {
    const { setItemWithEviction } = await import("./storageJanitor");
    mem.set(`${YT("a")}_segments`, "x".repeat(4000));
    mem.set(`${YT("b")}_segments`, "x".repeat(4000));
    quota = used() + 100;
    assert.equal(setItemWithEviction("vocabularyData", "y".repeat(3000)), true);
    assert.equal(mem.get("vocabularyData")!.length, 3000);
  });

  test("returns false instead of throwing when nothing can be freed", async () => {
    const { setItemWithEviction } = await import("./storageJanitor");
    quota = 10;
    assert.equal(setItemWithEviction("vocabularyData", "y".repeat(3000)), false);
  });
});

describe("compact mirror", () => {
  beforeEach(() => {
    mem.clear();
    quota = Infinity;
  });

  test("round-trips known/flip state and keeps 'never set' distinct from false", async () => {
    const { toLite, readLocalCopy, liteKey } = await import("@/app/japanese/quick_vocab/localCopy");
    const lite = toLite({
      会う: { flipCount: 12, isKnown: true },
      青い: { flipCount: 2, isKnown: false },
      赤い: { flipCount: 5 },
    });
    mem.set(liteKey("vocabularyData"), JSON.stringify(lite));
    const back = readLocalCopy("vocabularyData")!;
    assert.deepEqual(back["会う"], { flipCount: 12, isKnown: true });
    assert.deepEqual(back["青い"], { flipCount: 2, isKnown: false });
    assert.deepEqual(back["赤い"], { flipCount: 5 });
  });

  test("the full blob wins over a stale mirror", async () => {
    const { readLocalCopy, liteKey } = await import("@/app/japanese/quick_vocab/localCopy");
    mem.set("vocabularyData", JSON.stringify({ 会う: { flipCount: 40, isKnown: true, streak: 9 } }));
    mem.set(liteKey("vocabularyData"), JSON.stringify({ 会う: [1, 0] }));
    assert.deepEqual(readLocalCopy("vocabularyData")!["会う"], { flipCount: 40, isKnown: true, streak: 9 });
  });
});

describe("vocab store without IndexedDB (historical behaviour)", () => {
  test("flips persist to the original key in the original format; a full origin never throws", async () => {
    mem.clear();
    quota = Infinity;
    mem.set("vocabularyData", JSON.stringify({ 会う: { flipCount: 7, isKnown: true, jlptLevel: "JLPT_N5", sTag: "100" } }));
    const { jpVocabStore } = await import("@/app/japanese/quick_vocab/vocabStore");
    assert.equal(jpVocabStore.getCard("会う")?.flipCount, 7, "existing progress loads");
    jpVocabStore.updateCard("会う", { flipCount: 8 });
    jpVocabStore.flush();
    const blob = JSON.parse(mem.get("vocabularyData")!);
    assert.equal(blob["会う"].flipCount, 8);
    assert.equal(blob["会う"].isKnown, true);
    assert.equal(blob["会う"].jlptLevel, "JLPT_N5");

    // Origin full of cached videos: the flush evicts them and lands.
    mem.set(`${YT("a")}_segments`, "x".repeat(20000));
    quota = used() + 10;
    jpVocabStore.updateCard("新しい", { flipCount: 1 });
    assert.doesNotThrow(() => jpVocabStore.flush());
    assert.equal(JSON.parse(mem.get("vocabularyData")!)["新しい"].flipCount, 1);
    assert.equal(mem.has(`${YT("a")}_segments`), false);

    // Nothing left to evict: still no throw, memory keeps the flip.
    quota = used();
    jpVocabStore.updateCard("新しい", { flipCount: 2 });
    assert.doesNotThrow(() => jpVocabStore.flush());
    assert.equal(jpVocabStore.getCard("新しい")?.flipCount, 2);
  });
});

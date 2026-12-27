import assert from "node:assert/strict";
import { test } from "node:test";
import { collectLocalData, EXPORT_GROUPS, JOURNAL_EXPORT_NAME } from "./exportContents";
import { journalDraftKey } from "./journalSync";

class MemoryStorage {
  data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(key: string) {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  set(key: string, value: unknown) {
    this.data.set(key, typeof value === "string" ? value : JSON.stringify(value));
    return this;
  }
}

const ANNA = "user|anna";
const BEN = "user|ben";

test("the browser half carries path progress, the last video, counters and the journal draft", () => {
  const storage = new MemoryStorage()
    .set("hanabira-path-progress", { "0.1": "2026-10-01T10:00:00.000Z" })
    .set("continueWatching", { url: "https://youtu.be/x", title: "Kyoto" })
    .set("reviewsDone:2026-10-23", "37")
    .set("transcript-notes-abc", [["1", "note"]])
    .set("globalTotalClicks", "1200")
    .set(journalDraftKey(ANNA), { owner: ANNA, value: { fields: { personalVision: "read novels" }, editedAt: 1, synced: true, base: 1 } })
    .set("vocabularyData", { big: "blob synced to the account already" })
    .set("jlptStats", { dead: true });
  const out = collectLocalData(storage, ANNA);
  assert.deepEqual(Object.keys(out).sort(), [
    "continueWatching",
    "globalTotalClicks",
    "hanabira-path-progress",
    JOURNAL_EXPORT_NAME,
    "reviewsDone:2026-10-23",
    "transcript-notes-abc",
  ].sort());
  assert.equal(out["reviewsDone:2026-10-23"], 37);
  assert.deepEqual(out[JOURNAL_EXPORT_NAME], { fields: { personalVision: "read novels" }, editedAt: 1, synced: true, base: 1 });
});

test("on a shared browser, nothing another account wrote reaches this account's file", () => {
  const storage = new MemoryStorage()
    .set(journalDraftKey(BEN), { owner: BEN, value: { fields: { personalVision: "Ben's private goals" }, editedAt: 1, synced: false, base: null } })
    .set("continueWatching", { owner: BEN, value: { title: "Ben's video" } })
    .set("motivationForm", { coreMotivations: "someone signed out" });
  const out = collectLocalData(storage, ANNA);
  assert.deepEqual(out, {});
});

test("this account's stamped values are exported unwrapped; plain strings stay strings", () => {
  const storage = new MemoryStorage().set("continueWatching", { owner: ANNA, value: { title: "Mine" } }).set("pageTimeDate", "2026-10-23");
  assert.deepEqual(collectLocalData(storage, ANNA), { continueWatching: { title: "Mine" }, pageTimeDate: "2026-10-23" });
});

test("no storage, no browser half", () => {
  assert.deepEqual(collectLocalData(null, ANNA), {});
});

test("every group says what it holds", () => {
  assert.ok(EXPORT_GROUPS.length >= 8);
  for (const group of EXPORT_GROUPS) {
    assert.ok(group.title.length > 0 && group.detail.length > 0);
    assert.doesNotMatch(group.detail, /\u2014/); // no em dashes in copy
  }
});

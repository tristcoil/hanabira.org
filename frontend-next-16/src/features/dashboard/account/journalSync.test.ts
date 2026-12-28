import assert from "node:assert/strict";
import { test } from "node:test";
import {
  answeredCount,
  chooseJournalCopy,
  journalDraftKey,
  parseDraft,
  parseServerJournal,
  parseServerTime,
  type JournalDraft,
} from "./journalSync";

const T = Date.parse("2026-10-22T12:00:00Z");
const draft = (patch: Partial<JournalDraft>): JournalDraft => ({ fields: { a: "mine" }, editedAt: T, synced: false, base: null, ...patch });

test("flask's naive ISO times are UTC", () => {
  assert.equal(parseServerTime("2026-10-22T12:00:00.123000"), Date.parse("2026-10-22T12:00:00.123Z"));
  assert.equal(parseServerTime("2026-10-22T12:00:00+00:00"), T);
  assert.equal(parseServerTime(null), null);
  assert.equal(parseServerTime("soon"), null);
});

test("the account copy keeps string answers only", () => {
  assert.deepEqual(parseServerJournal({ fields: { a: "x", b: 3, c: null }, updated_at: null }), { fields: { a: "x" }, updatedAt: null });
  assert.deepEqual(parseServerJournal({ fields: {}, updated_at: "2026-10-22T12:00:00" }), { fields: {}, updatedAt: T });
  assert.equal(parseServerJournal([]), null);
  assert.equal(parseServerJournal({ fields: ["x"] }), null);
});

test("each account has its own draft key", () => {
  assert.notEqual(journalDraftKey("user|anna"), journalDraftKey("user|ben"));
  assert.equal(parseDraft({ fields: { a: "x" } }), null);
  assert.deepEqual(parseDraft({ fields: { a: "x" }, editedAt: T, synced: true, base: T }), { fields: { a: "x" }, editedAt: T, synced: true, base: T });
});

test("answers written offline survive an older account copy (the reported bug)", () => {
  // edited yesterday offline ("could not save"), the account copy is from last week
  const local = draft({ editedAt: T, base: T - 7 * 86_400_000 });
  const server = { fields: { a: "last week" }, updatedAt: T - 7 * 86_400_000 };
  assert.equal(chooseJournalCopy(local, server, false), "local");
});

test("a saved draft defers to the account, which may hold another device's newer answers", () => {
  assert.equal(chooseJournalCopy(draft({ synced: true }), { fields: { a: "phone" }, updatedAt: T + 1000 }, false), "server");
  assert.equal(chooseJournalCopy(null, { fields: { a: "phone" }, updatedAt: T }, false), "server");
});

test("unsaved answers win while nobody saved since their base, whatever the clocks say", () => {
  // this browser's clock runs behind: editedAt is earlier than the account's own save
  const local = draft({ editedAt: T - 60_000, base: T });
  assert.equal(chooseJournalCopy(local, { fields: {}, updatedAt: T }, false), "local");
});

test("another device saved after these unsaved answers were written: the newer copy wins", () => {
  const local = draft({ editedAt: T, base: T - 86_400_000 });
  assert.equal(chooseJournalCopy(local, { fields: { a: "later" }, updatedAt: T + 60_000 }, false), "server");
  assert.equal(chooseJournalCopy(local, { fields: { a: "earlier" }, updatedAt: T - 60_000 }, false), "local");
});

test("an account with no journal yet receives the unsaved answers", () => {
  assert.equal(chooseJournalCopy(draft({}), { fields: {}, updatedAt: null }, false), "local");
});

test("what the learner typed while the account copy loaded is never replaced", () => {
  assert.equal(chooseJournalCopy(draft({ synced: false }), { fields: { a: "newer" }, updatedAt: T + 86_400_000 }, true), "local");
});

test("answered counts only the journal's own questions", () => {
  assert.equal(answeredCount({ a: "x", b: "  ", c: "y", extra: "z" }, ["a", "b", "c"]), 2);
});

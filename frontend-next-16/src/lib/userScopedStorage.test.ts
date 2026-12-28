import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { isOwnedBy, isStamped, readOwned, readRaw, writeOwned } from "./userScopedStorage";

class MemoryStorage {
  data = new Map<string, string>();
  failWrites = false;
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error("QuotaExceededError");
    this.data.set(key, String(value));
  }
}

const store = new MemoryStorage();
(globalThis as { localStorage?: unknown }).localStorage = store;

beforeEach(() => {
  store.clear();
  store.failWrites = false;
});

test("a value written for one account reads back only for that account", () => {
  assert.equal(writeOwned("draft", "user|anna", { a: 1 }), true);
  assert.deepEqual(JSON.parse(store.getItem("draft")!), { owner: "user|anna", value: { a: 1 } });
  assert.deepEqual(readOwned("draft", "user|anna"), { a: 1 });
  assert.equal(readOwned("draft", "user|ben"), null);
});

test("ownership is true, false, or unknown for values written before stamping", () => {
  writeOwned("k", "user|anna", 3);
  const stamped = readRaw("k");
  assert.equal(isOwnedBy(stamped, "user|anna"), true);
  assert.equal(isOwnedBy(stamped, "user|ben"), false);

  store.setItem("legacy", JSON.stringify({ url: "https://youtu.be/x", position: 12 }));
  const legacy = readRaw("legacy");
  assert.equal(isOwnedBy(legacy, "user|anna"), null);
  // readOwned never hands out a value whose owner is unknown: the caller decides via isOwnedBy
  assert.equal(readOwned("legacy", "user|anna"), null);
  assert.deepEqual(legacy, { url: "https://youtu.be/x", position: 12 });
});

test("only an object with a non-empty owner and a value counts as stamped", () => {
  assert.equal(isStamped({ owner: "a", value: 0 }), true);
  assert.equal(isStamped({ owner: "a", value: null }), true);
  assert.equal(isStamped({ owner: "", value: 1 }), false);
  assert.equal(isStamped({ owner: "a" }), false);
  assert.equal(isStamped([{ owner: "a", value: 1 }]), false);
  assert.equal(isStamped("user|anna"), false);
  assert.equal(isStamped(null), false);
  assert.equal(isStamped(42), false);
});

test("no signed-in account: nothing is written and nothing is read", () => {
  assert.equal(writeOwned("k", "", 1), false);
  assert.equal(store.getItem("k"), null);
  writeOwned("k", "user|anna", 1);
  assert.equal(readOwned("k", ""), null);
  assert.equal(isOwnedBy(readRaw("k"), ""), false);
});

test("corrupt JSON, missing keys and refused writes fail soft", () => {
  store.setItem("bad", "{not json");
  assert.equal(readRaw("bad"), null);
  assert.equal(readOwned("bad", "user|anna"), null);
  assert.equal(readRaw("missing"), null);
  store.failWrites = true;
  assert.equal(writeOwned("k", "user|anna", 1), false);
});

test("a later account overwrites the stamp; the earlier account then reads nothing", () => {
  writeOwned("ui", "user|anna", { open: true });
  writeOwned("ui", "user|ben", { open: false });
  assert.equal(readOwned("ui", "user|anna"), null);
  assert.deepEqual(readOwned("ui", "user|ben"), { open: false });
});

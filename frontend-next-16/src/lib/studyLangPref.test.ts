// Run with: tools/tsxtest.sh src/lib/studyLangPref.test.ts  (node:test via tsx)
// The Community Edition is Japanese-only: the study language is always
// Japanese, an explicit set is stored and announced, and pages map to "ja".

import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { PATH_LANG_KEY } from "@/content/curriculum/registry";
import { getStudyLang, pageLang, setStudyLang, STUDY_LANG_EVENT, STUDY_LANG_KEY } from "./studyLangPref";

/** In-memory localStorage that records every write. */
class MemoryStorage {
  private map = new Map<string, string>();
  writes: [string, string][] = [];
  getItem(k: string) {
    return this.map.has(k) ? (this.map.get(k) as string) : null;
  }
  setItem(k: string, v: string) {
    this.writes.push([k, String(v)]);
    this.map.set(k, String(v));
  }
}

const g = globalThis as unknown as { window?: unknown };

function installWindow() {
  const store = new MemoryStorage();
  const win = new EventTarget() as EventTarget & { localStorage: unknown };
  Object.defineProperty(win, "localStorage", { value: store });
  g.window = win;
  return { store, win };
}

afterEach(() => {
  delete g.window;
});

test("the study-language key is the guided path's key", () => {
  assert.equal(STUDY_LANG_KEY, PATH_LANG_KEY);
});

test("SSR: calling without window is safe and reads Japanese", () => {
  assert.equal(getStudyLang(), "ja");
  assert.doesNotThrow(() => setStudyLang("ja", "start"));
});

test("an explicit set stores the key and fires the event", () => {
  const { store, win } = installWindow();
  let fired: unknown = null;
  win.addEventListener(STUDY_LANG_EVENT, (e) => {
    fired = (e as CustomEvent).detail;
  });
  setStudyLang("ja", "start");
  assert.deepEqual(store.writes, [[STUDY_LANG_KEY, "ja"]]);
  assert.deepEqual(fired, { lang: "ja", source: "start" });
  assert.equal(getStudyLang(), "ja");
});

test("pageLang maps study pages to Japanese, other pages to null", () => {
  assert.equal(pageLang("/japanese/grammarlist"), "ja");
  assert.equal(pageLang("/kanji/日"), "ja");
  assert.equal(pageLang("/learn/lesson/1.2"), "ja");
  assert.equal(pageLang("/japanese?x=1#y"), "ja");
  assert.equal(pageLang("/japanesey"), null);
  assert.equal(pageLang("/user-dashboard"), null);
  assert.equal(pageLang("/"), null);
  assert.equal(pageLang(null), null);
});

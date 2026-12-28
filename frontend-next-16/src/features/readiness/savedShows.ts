/**
 * Shows the learner has checked, kept in this browser only (IndexedDB).
 *
 * The files are theirs, so they never go to our server: what is kept here is
 * the measured word lists plus the dialogue lines (for example sentences),
 * so a show can be reopened and re-measured against today's vocabulary -
 * "81% when you first checked it, 87% now" is the number that brings people
 * back. Every call fails soft: private windows and blocked storage simply mean
 * no shelf.
 */
import type { StudyLang } from "@/lib/studyLang";
import type { MeasuredEpisode } from "./season";

export interface SavedShow {
  id: string;
  name: string;
  lang: StudyLang;
  savedAt: number;
  /** Coverage when first checked; null when it was checked signed out. */
  firstPct: number | null;
  episodes: MeasuredEpisode[];
  /** Dialogue lines per episode, same order as `episodes`. */
  lines: string[][];
}

const DB_NAME = "hanabira-readiness";
const STORE = "shows";
/** Oldest shows beyond this are dropped - each one is a few hundred KB. */
const MAX_SHOWS = 30;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      })
  );
}

/** Stable id for a set of files: the same season dropped twice is one show. */
export function showIdFor(fileNames: string[], lang: StudyLang): string {
  let h = 0x811c9dc5;
  for (const ch of `${lang}|${[...fileNames].sort().join("|")}`) {
    h ^= ch.codePointAt(0) as number;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `show:${h.toString(36)}`;
}

export async function listShows(): Promise<SavedShow[]> {
  try {
    const all = await run<SavedShow[]>("readonly", (s) => s.getAll() as IDBRequest<SavedShow[]>);
    return all.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function getShow(id: string): Promise<SavedShow | null> {
  try {
    return (await run<SavedShow | undefined>("readonly", (s) => s.get(id) as IDBRequest<SavedShow | undefined>)) ?? null;
  } catch {
    return null;
  }
}

/** Save (or refresh) a show. A re-check keeps the first measurement. */
export async function saveShow(show: SavedShow): Promise<void> {
  try {
    const existing = await getShow(show.id);
    await run("readwrite", (s) =>
      s.put({ ...show, firstPct: existing?.firstPct ?? show.firstPct })
    );
    const all = await listShows();
    for (const old of all.slice(MAX_SHOWS)) await deleteShow(old.id);
  } catch {
    /* no shelf this time */
  }
}

export async function deleteShow(id: string): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(id));
  } catch {
    /* already gone, or storage blocked */
  }
}

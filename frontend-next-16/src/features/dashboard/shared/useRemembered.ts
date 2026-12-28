"use client";

/**
 * Remembered open/closed choices (folds, ledger rows), per account: one
 * stamped localStorage map, so the next learner on a shared browser starts
 * from the defaults. Falls back to memory when storage is unavailable, and
 * outside the dashboard shell (no session) choices last for the page visit.
 */

import { useCallback, useSyncExternalStore } from "react";
import { readOwned, writeOwned } from "@/lib/userScopedStorage";
import { useOptionalDashboardSession } from "./session";

const STORAGE_KEY = "hanabira-dashboard-open";

const listeners = new Set<() => void>();
const memory = new Map<string, boolean>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function storedMap(sub: string): Record<string, boolean> {
  const map = readOwned<unknown>(STORAGE_KEY, sub);
  if (!map || typeof map !== "object" || Array.isArray(map)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(map)) if (typeof value === "boolean") out[key] = value;
  return out;
}

/** The remembered value for `key`, or `fallback` when the learner never chose. */
export function rememberedValue(sub: string, key: string, fallback: boolean): boolean {
  const stored = sub ? storedMap(sub)[key] : undefined;
  if (stored !== undefined) return stored;
  return memory.get(`${sub}\n${key}`) ?? fallback;
}

export function setRemembered(sub: string, key: string, value: boolean): void {
  memory.set(`${sub}\n${key}`, value);
  if (sub) writeOwned(STORAGE_KEY, sub, { ...storedMap(sub), [key]: value });
  listeners.forEach((listener) => listener());
}

/**
 * A boolean the learner chose once and keeps (a fold left open). The server
 * render and the first client render use `defaultValue`.
 */
export function useRemembered(key: string, defaultValue: boolean): [boolean, (value: boolean) => void] {
  const sub = useOptionalDashboardSession()?.sub ?? "";
  const value = useSyncExternalStore(
    subscribe,
    () => rememberedValue(sub, key, defaultValue),
    () => defaultValue,
  );
  const set = useCallback((next: boolean) => setRemembered(sub, key, next), [sub, key]);
  return [value, set];
}

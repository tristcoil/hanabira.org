"use client";

// How well a learner knows each slice of a wheel, kept in this browser only.
// A slice fills as right answers pile up: four right with good accuracy is a
// full arc. Keys are namespaced by the wheel ("te:ta:む", "counter:hon:3").

import { useCallback, useEffect, useState } from "react";

const KEY = "hb:wheels:mastery:v1";
type Store = Record<string, [number, number]>; // [right, total]

function read(): Store {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Store;
  } catch {
    return {};
  }
}

export function useMastery() {
  const [store, setStore] = useState<Store>({});
  useEffect(() => setStore(read()), []);

  const record = useCallback((key: string, right: boolean) => {
    setStore((s) => {
      const [r, t] = s[key] ?? [0, 0];
      const next: Store = { ...s, [key]: [r + (right ? 1 : 0), t + 1] };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* private mode: keep it in memory */
      }
      return next;
    });
  }, []);

  /** 0-1, or undefined before the learner has ever been tested on it. */
  const progress = useCallback(
    (key: string): number | undefined => {
      const e = store[key];
      if (!e) return undefined;
      const [r, t] = e;
      return Math.min(1, r / 4) * (t ? r / t : 0);
    },
    [store]
  );

  const tested = Object.keys(store).length > 0;
  return { record, progress, tested };
}

export function useBest(key: string) {
  const full = `hb:wheels:best:${key}`;
  const [best, setBest] = useState(0);
  useEffect(() => {
    try {
      setBest(Number(localStorage.getItem(full) ?? 0) || 0);
    } catch {
      /* ignore */
    }
  }, [full]);
  const offer = useCallback(
    (score: number) => {
      setBest((b) => {
        if (score <= b) return b;
        try {
          localStorage.setItem(full, String(score));
        } catch {
          /* ignore */
        }
        return score;
      });
    },
    [full]
  );
  return { best, offer };
}

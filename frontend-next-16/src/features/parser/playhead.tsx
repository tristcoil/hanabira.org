"use client";

import React, { useSyncExternalStore } from "react";

/**
 * The video's playhead, kept outside React state. The player reports progress
 * four times a second; as state, every tick re-rendered the whole immersion
 * player for a number only the seek bar and a few readouts show. Those
 * subscribe here and re-render alone - the player itself renders when the
 * line changes.
 */
export type Playhead = {
  get: () => number;
  set: (t: number) => void;
  subscribe: (cb: () => void) => () => void;
};

export function createPlayhead(): Playhead {
  let t = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => t,
    set: (next) => {
      if (next === t) return;
      t = next;
      listeners.forEach((l) => l());
    },
    subscribe: (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

export function usePlayheadTime(playhead: Playhead): number {
  return useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
}

/** Renders `children(seconds)` and re-renders on every playhead move. */
export function PlayheadView({ playhead, children }: { playhead: Playhead; children: (t: number) => React.ReactNode }) {
  const t = usePlayheadTime(playhead);
  return <>{children(t)}</>;
}

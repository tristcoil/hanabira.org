"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "hanabira_script_progress_v1";

type ProgressMap = Record<string, string[]>;

function readMap(): ProgressMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ProgressMap) : {};
  } catch {
    return {};
  }
}

/**
 * localStorage-backed set of characters the user marked as known, keyed per
 * script ("hiragana", "katakana"). Anonymous-first; account sync is
 * a planned follow-up.
 */
export function useScriptProgress(script: string) {
  const [known, setKnown] = useState<Set<string>>(new Set());

  useEffect(() => {
    setKnown(new Set(readMap()[script] || []));
  }, [script]);

  const toggle = useCallback(
    (char: string) => {
      setKnown((prev) => {
        const next = new Set(prev);
        if (next.has(char)) next.delete(char);
        else next.add(char);
        try {
          const map = readMap();
          map[script] = Array.from(next);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
        } catch {
          // storage unavailable - keep in-memory state only
        }
        return next;
      });
    },
    [script]
  );

  return { known, toggle };
}

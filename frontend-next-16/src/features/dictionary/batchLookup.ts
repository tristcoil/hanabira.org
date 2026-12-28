/**
 * Batched, cached lookups against a d-api batch endpoint.
 *
 * Pages that show many words (a deck, a word list, a reading) ask one word at
 * a time; every ask made in the same tick goes out as ONE request, and answers
 * are cached for the session. Failed requests resolve to null and are not
 * cached, so a later view can try again - these are enhancements, the page
 * still shows the plain word.
 */
import { useEffect, useState } from "react";

interface BatchLookupOptions<Q> {
  endpoint: string;
  /** Request body for a batch of queries, e.g. (qs) => ({ words: qs }). */
  body: (queries: Q[]) => unknown;
  key: (query: Q) => string;
  max?: number;
}

export function createBatchLookup<Q, R>({ endpoint, body, key, max = 200 }: BatchLookupOptions<Q>) {
  const cache = new Map<string, R | null>();
  const pending = new Map<string, { query: Q; waiters: ((r: R | null) => void)[] }>();
  let scheduled = false;

  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(flush, 0);
  };

  async function flush() {
    scheduled = false;
    const batch = [...pending.entries()].slice(0, max);
    for (const [k] of batch) pending.delete(k);
    if (pending.size) schedule(); // more than one batch's worth - rest next tick

    let results: (R | null)[] = [];
    let ok = false;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body(batch.map(([, v]) => v.query))),
      });
      if (res.ok) {
        results = (await res.json())?.results ?? [];
        ok = true;
      }
    } catch {
      // offline or service down - resolve to null, leave uncached
    }
    batch.forEach(([k, v], i) => {
      const value = results[i] ?? null;
      if (ok) cache.set(k, value);
      v.waiters.forEach((w) => w(value));
    });
  }

  function get(query: Q): Promise<R | null> {
    const k = key(query);
    if (cache.has(k)) return Promise.resolve(cache.get(k)!);
    return new Promise((resolve) => {
      const entry = pending.get(k);
      if (entry) entry.waiters.push(resolve);
      else pending.set(k, { query, waiters: [resolve] });
      schedule();
    });
  }

  /** The answer for one query; null while loading, when unknown, or when `query` is null. */
  function useLookup(query: Q | null): R | null {
    const k = query == null ? null : key(query);
    const [value, setValue] = useState<R | null>(() => (k != null ? cache.get(k) ?? null : null));
    useEffect(() => {
      if (query == null || k == null) {
        setValue(null);
        return;
      }
      let cancelled = false;
      setValue(cache.get(k) ?? null);
      get(query).then((r) => {
        if (!cancelled) setValue(r);
      });
      return () => {
        cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `k` identifies the query
    }, [k]);
    return value;
  }

  return { get, useLookup };
}

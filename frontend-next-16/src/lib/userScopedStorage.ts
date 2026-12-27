/**
 * Device-local values that belong to one account.
 *
 * localStorage is shared by everyone who signs in on a browser (a school
 * computer, a family laptop), so a value one learner wrote must never be
 * shown to, or pushed into, the next learner's account. Values written here
 * carry the owner's user id (sub): `{ owner: sub, value }`.
 *
 * Values written before stamping existed carry no owner. They read as
 * "owner unknown" and each caller decides what to do with them (show a
 * harmless legacy entry, or ignore it). Nothing here wipes other keys: some
 * device-local content (the manga library, EPUBs) exists nowhere else.
 */

export interface Stamped<T> {
  owner: string;
  value: T;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    // Access itself throws in sandboxed frames and some private modes.
    return null;
  }
}

/** The stored JSON at `key`, or null when it is missing, unreadable or not JSON. */
export function readRaw(key: string): unknown {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

export function isStamped(raw: unknown): raw is Stamped<unknown> {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return false;
  const owner = (raw as { owner?: unknown }).owner;
  return typeof owner === "string" && owner !== "" && "value" in raw;
}

/**
 * Who owns a stored value: true for `sub`, false for another account, null
 * when the value is unstamped (written before stamping, owner unknown).
 */
export function isOwnedBy(raw: unknown, sub: string): boolean | null {
  if (!isStamped(raw)) return null;
  return Boolean(sub) && raw.owner === sub;
}

/** The value at `key` when `sub` wrote it; null for another owner, an unstamped value or no value. */
export function readOwned<T>(key: string, sub: string): T | null {
  if (!sub) return null;
  const raw = readRaw(key);
  return isOwnedBy(raw, sub) === true ? ((raw as Stamped<T>).value ?? null) : null;
}

/** Stores `value` stamped with `sub`. Returns false when there is no signed-in sub or storage refused it. */
export function writeOwned<T>(key: string, sub: string, value: T): boolean {
  const store = storage();
  if (!store || !sub) return false;
  try {
    store.setItem(key, JSON.stringify({ owner: sub, value } satisfies Stamped<T>));
    return true;
  } catch {
    return false; // quota exceeded or storage disabled
  }
}
